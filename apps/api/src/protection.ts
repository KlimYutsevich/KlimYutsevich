import type { IncomingMessage, ServerResponse } from "node:http";
import { isIP } from "node:net";
import { digest } from "./auth";

// One API process per deployment. Bounded memory and no persistent IP or token logs.
export function limiter(capacity = 20000) {
  const counters = new Map<string, { count: number; until: number }>();
  return (id: string, limit: number, now = Date.now()) => {
    let current = counters.get(id);
    if (!current || current.until <= now) {
      counters.delete(id);
      if (counters.size >= capacity) {
        for (const [key, value] of counters) {
          if (value.until > now) break;
          counters.delete(key);
        }
        if (counters.size >= capacity) return false;
      }
      current = { count: 0, until: now + 60000 };
      counters.set(id, current);
    }
    return ++current.count <= limit;
  };
}

export function security(secret?: string) {
  const allow = limiter();
  function ip(req: IncomingMessage) {
    const proxy = req.headers["x-real-ip"];
    return process.env.FINLAD_TRUST_PROXY === "1" &&
      typeof proxy === "string" &&
      isIP(proxy)
      ? proxy
      : (req.socket.remoteAddress ?? "client");
  }
  function protect(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) {
    const path = (req.url ?? "")
      .split("?")[0]
      .replace(/\/+$/, "")
      .toLowerCase();
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss:; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
    );
    if (path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
    const webhook =
      path === "/api/telegram" &&
      secret &&
      req.headers["x-telegram-bot-api-secret-token"] === secret;
    if (webhook || !path.startsWith("/api/")) return next();
    const client = ip(req);
    const auth = req.headers.authorization;
    const subject = auth ? digest(auth) : client;
    const sensitive = [
      "/api/billing/invoice",
      "/api/billing/renewal",
      "/api/account/delete",
      "/api/shortcut",
      "/api/shortcut/key",
      "/api/family",
    ].includes(path);
    if (
      !allow("ip:" + client, 1200) ||
      !allow("session:" + subject, 180) ||
      (path === "/api/session" && !allow("login:" + client, 60)) ||
      (sensitive && !allow(path + ":" + subject, 15))
    ) {
      res.setHeader("Retry-After", "60");
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end('{"status":429}');
      return;
    }
    next();
  }
  return {
    protect,
    socket: (req: IncomingMessage) => allow("socket:" + ip(req), 180),
  };
}
