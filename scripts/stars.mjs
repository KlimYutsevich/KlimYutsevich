import { pathToFileURL } from "node:url";

export async function registerStars(env, request = fetch) {
  const {
    TELEGRAM_BOT_TOKEN: token,
    TELEGRAM_WEBHOOK_SECRET: secret,
    FINLAD_PUBLIC_URL: base,
    FINLAD_TERMS_URL: terms,
    FINLAD_SUPPORT: support,
  } = env;
  if (
    !token ||
    !/^[A-Za-z0-9_-]{32,256}$/.test(secret ?? "") ||
    !/^[A-Za-z0-9_]{5,32}$/.test(support ?? "") ||
    !/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(base ?? "") ||
    !terms?.startsWith("https://")
  )
    throw Error("configuration");
  const url = new URL("/api/telegram", base).href;
  const options = () => ({
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  async function telegram(method, body = {}) {
    const response = await request(
      "https://api.telegram.org/bot" +
        token +
        (env.FINLAD_TELEGRAM_TEST === "1" ? "/test/" : "/") +
        method,
      {
        ...options(),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    if (!response.ok) throw Error("telegram");
    const result = await response.json();
    if (result.ok !== true) throw Error("telegram");
    return result.result;
  }
  const health = await request(new URL("/api/health", base).href, options());
  if (!health.ok || (await health.json()).ok !== true) throw Error("health");
  const previous = await telegram("getWebhookInfo");
  if (previous?.url !== "" && previous?.url !== url) throw Error("occupied");
  if (env.FINLAD_STARS_ENABLED === "1") {
    const termsReply = await request(terms, options());
    if (!termsReply.ok) throw Error("terms");
  }
  const me = await telegram("getMe");
  if (me?.is_bot !== true || !/^[A-Za-z0-9_]{5,32}$/.test(me.username ?? ""))
    throw Error("telegram");
  const commands = [
    ["start", "Начать и открыть приложение"],
    ["balance", "Баланс и счета"],
    ["today", "Доступно на день"],
    ["history", "Последние операции"],
    ["plan", "Платежи и цели"],
    ["ai", "Голос и ввод фразой"],
    ["cancel", "Отменить черновик"],
    ["plus", "Подписка Plus"],
    ["invite", "Ссылка для друзей"],
    ["reminders", "Настройки напоминаний"],
    ["stop", "Выключить напоминания"],
    ["id", "Мой Telegram ID"],
    ["support", "Связаться с поддержкой"],
    ["help", "Как записывать операции"],
    ["paysupport", "Помощь с оплатой"],
    ["terms", "Условия"],
    ["privacy", "Конфиденциальность"],
  ].map(([command, description]) => ({ command, description }));
  if (
    (await telegram("setMyCommands", {
      commands,
      scope: { type: "all_private_chats" },
    })) !== true
  )
    throw Error("commands");
  if (
    (await telegram("setWebhook", {
      url,
      secret_token: secret,
      allowed_updates: ["message", "pre_checkout_query"],
      drop_pending_updates: false,
    })) !== true
  )
    throw Error("telegram");
  return me.username;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (process.argv[2] !== "--apply") throw Error("configuration");
    console.log(await registerStars(process.env));
    console.error(
      "Telegram принял webhook и команды. Проверь /start в личном чате с ботом.",
    );
  } catch (error) {
    const messages = {
      terms:
        "Публичные условия недоступны. Проверь HTTPS-ссылку без переадресации.",
      occupied:
        "У бота другой webhook. Оставил его без изменений. Используй отдельного бота.",
      configuration: "Проверь параметры Stars и явный флаг --apply.",
      health: "Приложение недоступно по HTTPS. Проверь туннель.",
    };
    console.error(
      messages[error.message] ??
        "Не удалось подключить бота. Проверь сеть, токен и HTTPS-адрес.",
    );
    process.exitCode = 1;
  }
}
