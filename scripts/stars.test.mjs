import { test } from "node:test";
import assert from "node:assert/strict";
import { registerStars } from "./stars.mjs";
const env = {
  TELEGRAM_BOT_TOKEN: "test",
  TELEGRAM_WEBHOOK_SECRET: "s".repeat(32),
  FINLAD_SUPPORT: "example",
  FINLAD_TERMS_URL: "https://example.org/terms",
  FINLAD_PUBLIC_URL: "https://example.org/",
};
test("Registration checks HTTPS and preserves another bot handler", async () => {
  const log = [];
  const mock = async (url, params) => {
    log.push([url, params]);
    if (url.endsWith("health")) return Response.json({ ok: true });
    if (url.endsWith("getWebhookInfo"))
      return Response.json({
        ok: true,
        result: { url: "https://other.example/" },
      });
    throw Error("Unexpected request");
  };
  await assert.rejects(registerStars(env, mock), /occupied/);
  assert.equal(log.length, 2);
  assert.equal(log[0][1].body, undefined);
  await assert.rejects(
    registerStars({ ...env, FINLAD_PUBLIC_URL: "http://example.org" }, mock),
    /configuration/,
  );
});
test("Webhook uses the exact application route and retains pending payments", async () => {
  let body;
  await registerStars(env, async (url, params) => {
    if (url.endsWith("health")) return Response.json({ ok: true });
    if (url.endsWith("getWebhookInfo"))
      return Response.json({ ok: true, result: { url: "" } });
    body = JSON.parse(params.body);
    return Response.json({ ok: true, result: true });
  });
  assert.deepEqual(body, {
    url: "https://example.org/api/telegram",
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "pre_checkout_query"],
    drop_pending_updates: false,
  });
});
