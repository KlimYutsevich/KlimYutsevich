import { test } from "node:test";
import assert from "node:assert/strict";
import { check } from "./check.mjs";

const env = {
  TELEGRAM_BOT_TOKEN: "synthetic",
  TELEGRAM_WEBHOOK_SECRET: "s".repeat(32),
  FINLAD_PUBLIC_URL: "https://example.org",
  FINLAD_BOT_ENABLED: "1",
  FINLAD_BOT_USERNAME: "sample_bot",
  FINLAD_SUPPORT: "sample_support",
  FINLAD_ADMIN_IDS: "5002",
  FINLAD_OPERATOR: "Пример",
  FINLAD_STARS_ENABLED: "1",
  FINLAD_TERMS_URL: "https://example.org/offer",
};
const calls = [];
async function fake(url, options) {
  if (url.endsWith("/api/health")) return Response.json({ ok: true });
  if (url.startsWith("https://example.org/")) return new Response("html");
  const method = url.split("/").at(-1);
  calls.push(method);
  const responses = {
    getMe: { username: env.FINLAD_BOT_USERNAME, is_bot: true },
    getWebhookInfo: {
      url: "https://example.org/api/telegram",
      pending_update_count: 0,
    },
    getMyCommands: [
      "start",
      "id",
      "invite",
      "reminders",
      "stop",
      "paysupport",
    ].map((command) => ({ command })),
  };
  if (method === "getMyCommands")
    assert.equal(JSON.parse(options.body).scope.type, "all_private_chats");
  return Response.json({ ok: true, result: responses[method] });
}
test("Release diagnostics never write to Telegram or disclose secrets", async () => {
  const result = await check(env, fake, true);
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ["getMe", "getWebhookInfo", "getMyCommands"]);
  for (const value of [
    env.TELEGRAM_BOT_TOKEN,
    env.TELEGRAM_WEBHOOK_SECRET,
    env.FINLAD_ADMIN_IDS,
  ])
    assert.ok(!JSON.stringify(result).includes(value));
});
test("A broken connection stays private. A test bot cannot pass a live check", async () => {
  const offline = await check(
    env,
    async (url) => {
      throw Error(url);
    },
    true,
  );
  assert.equal(offline.ok, false);
  assert.ok(!JSON.stringify(offline).includes(env.TELEGRAM_BOT_TOKEN));
  const test = { ...env, FINLAD_TELEGRAM_TEST: "1" };
  assert.equal((await check(test, fake)).ok, true);
  assert.equal((await check(test, fake, true)).ok, false);
  assert.equal(
    (await check({ ...env, FINLAD_ADMIN_IDS: "" }, fake, true)).ok,
    false,
  );
  assert.equal(
    (await check({ ...env, FINLAD_BOT_USERNAME: "second_bot" }, fake, true)).ok,
    false,
  );
});
test("On a local demo check only the local API", async () => {
  const result = await check({}, async (url) => {
    assert.equal(url, "http://127.0.0.1:3100/api/health");
    return Response.json({ ok: true });
  });
  assert.equal(result.ok, true);
});
test("AI diagnostic checks configuration only and never echoes provider keys", async () => {
  const api = async (url) => {
    assert.equal(url, "http://127.0.0.1:3100/api/health");
    return Response.json({ ok: true });
  };
  const ai = {
    FINLAD_AI_ENABLED: "1",
    OPENAI_MODEL: "test",
    FINLAD_AI_DAILY: "10",
  };
  assert.equal((await check(ai, api)).ok, false);
  const result = await check({ ...ai, OPENAI_API_KEY: "secret-fixture" }, api);
  assert.equal(result.ok, true);
  assert.ok(!JSON.stringify(result).includes("secret-fixture"));
});
