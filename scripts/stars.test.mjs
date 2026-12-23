import { test } from "node:test";
import assert from "node:assert/strict";
import { registerStars } from "./stars.mjs";
const me = { username: "finlad_test_bot", is_bot: true };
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
  const name = await registerStars(env, async (url, params) => {
    if (url.endsWith("health")) return Response.json({ ok: true });
    if (url.endsWith("getWebhookInfo"))
      return Response.json({ ok: true, result: { url: "" } });
    if (url.endsWith("getMe")) return Response.json({ ok: true, result: me });
    body = JSON.parse(params.body);
    return Response.json({ ok: true, result: true });
  });
  assert.equal(name, me.username);
  assert.deepEqual(body, {
    url: "https://example.org/api/telegram",
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "pre_checkout_query"],
    drop_pending_updates: false,
  });
});
test("Test environment registers commands in private chats and checks the terms URL first", async () => {
  const calls = [];
  const mock = async (url, params) => {
    if (url.endsWith("health")) return Response.json({ ok: true });
    if (url === env.FINLAD_TERMS_URL) return new Response("terms");
    assert.ok(url.includes("/test/"));
    calls.push([url.split("/").at(-1), JSON.parse(params.body)]);
    return Response.json({
      ok: true,
      result: url.endsWith("getWebhookInfo")
        ? { url: "" }
        : url.endsWith("getMe")
          ? me
          : true,
    });
  };
  await registerStars(
    { ...env, FINLAD_TELEGRAM_TEST: "1", FINLAD_STARS_ENABLED: "1" },
    mock,
  );
  assert.deepEqual(
    calls.map((x) => x[0]),
    ["getWebhookInfo", "getMe", "setMyCommands", "setWebhook"],
  );
  assert.equal(calls[2][1].scope.type, "all_private_chats");
  for (const name of ["balance", "invite", "reminders", "id", "stop"])
    assert.ok(calls[2][1].commands.some((x) => x.command === name));
});
