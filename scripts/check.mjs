// Run through stdin in the app container to inspect its actual environment.
// Only informational Bot API methods are used. Never print a URL or error body.
export async function check(env, request = fetch, sales = false) {
  const lines = [];
  let ok = true;
  const record = (valid, name) => {
    if (!valid) ok = false;
    lines.push((valid ? "✓ " : "× ") + name);
  };
  const note = (name) => lines.push("· " + name);
  async function read(url, json = true, body) {
    try {
      const reply = await request(url, {
        signal: AbortSignal.timeout(7000),
        redirect: "error",
        ...(body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
      if (!reply.ok) return;
      return json ? await reply.json() : true;
    } catch {
      return;
    }
  }
  const base = env.FINLAD_PUBLIC_URL?.replace(/\/$/, "");
  const chat = env.FINLAD_BOT_ENABLED === "1";
  const paid = env.FINLAD_STARS_ENABLED === "1";
  const test = env.FINLAD_TELEGRAM_TEST === "1";
  const validName = (value) => /^[a-zA-Z0-9_]{5,32}$/.test(value ?? "");
  record(
    (await read("http://127.0.0.1:3100/api/health"))?.ok === true,
    "Приложение и PostgreSQL доступны",
  );
  if (env.FINLAD_AI_ENABLED === "1") {
    record(
      !!env.OPENAI_API_KEY &&
        !!env.OPENAI_MODEL &&
        Number.isInteger(Number(env.FINLAD_AI_DAILY)) &&
        Number(env.FINLAD_AI_DAILY) > 0 &&
        Number(env.FINLAD_AI_DAILY) <= 500,
      "Заданы настройки ИИ. Сеть и доступ к модели проверь отдельно.",
    );
  } else
    note("Внешний ИИ выключен. Для ввода фразой доступен встроенный разбор.");
  if (!chat && !paid && !sales) {
    note("Чат и оплата выключены. Для подключения чата используй команду bot.");
    return { ok, lines };
  }
  record(chat, "Включены личные команды бота");
  const validBase = /^https:\/\/[a-zA-Z0-9.-]+$/.test(base ?? "");
  record(
    validBase && (await read(base + "/api/health"))?.ok === true,
    "Публичный HTTPS и API доступны",
  );
  record(
    validBase &&
      (await read(base + "/privacy", false)) &&
      (await read(base + "/terms", false)),
    "Страницы конфиденциальности и условий доступны",
  );
  record(validName(env.FINLAD_SUPPORT), "Указан контакт поддержки");
  record(
    /^[A-Za-z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET ?? ""),
    "Задан секрет webhook",
  );
  const admins = (env.FINLAD_ADMIN_IDS ?? "").split(",").filter(Boolean);
  if (admins.length || sales)
    record(
      admins.length > 0 &&
        admins.every((id) => /^[1-9]\d{0,15}$/.test(id.trim())),
      "Задан список администраторов",
    );
  else note("Панель выключена. Получи /id в чате и выполни команду admin.");
  const api =
    "https://api.telegram.org/bot" +
    env.TELEGRAM_BOT_TOKEN +
    (test ? "/test/" : "/");
  const bot = async (method, body) => {
    const reply = await read(api + method, true, body);
    if (reply?.ok === true) return reply.result;
  };
  const [me, hook, commands] = await Promise.all([
    bot("getMe"),
    bot("getWebhookInfo"),
    bot("getMyCommands", { scope: { type: "all_private_chats" } }),
  ]);
  record(
    me?.is_bot === true &&
      validName(me.username) &&
      me.username === env.FINLAD_BOT_USERNAME,
    "Telegram подтвердил имя бота для ссылок",
  );
  record(
    validBase &&
      hook?.url === base + "/api/telegram" &&
      ["message", "pre_checkout_query"].every(
        (type) =>
          !hook.allowed_updates?.length || hook.allowed_updates.includes(type),
      ),
    "Webhook направлен в это приложение",
  );
  if (Number.isSafeInteger(hook?.pending_update_count)) {
    note("В очереди Telegram — " + hook.pending_update_count);
    if (hook.last_error_date > Date.now() / 1000 - 1800)
      note(
        "За последние 30 минут Telegram фиксировал ошибку доставки. Проверь /start и очередь повторно.",
      );
  }
  record(
    Array.isArray(commands) &&
      ["start", "id", "invite", "reminders", "stop", "paysupport"].every(
        (name) => commands.some((x) => x.command === name),
      ),
    "Меню команд в личном чате зарегистрировано",
  );
  if (paid || sales) {
    record(paid, "Подключены Telegram Stars");
    note(
      test
        ? "Тестовая среда Telegram"
        : "Стандартная среда Telegram. Реальная покупка спишет Stars.",
    );
    if (sales) record(!test, "Используется рабочая среда Telegram");
    record(!!env.FINLAD_OPERATOR?.trim(), "Указаны публичные данные продавца");
    record(
      env.FINLAD_TERMS_URL?.startsWith("https://") &&
        (await read(env.FINLAD_TERMS_URL, false)),
      "Ссылка на условия из счёта доступна",
    );
    if (paid)
      note(
        "Цена новых подписок — " +
          Number(env.FINLAD_STARS_PRICE || 99) +
          " ⭐ за 30 дней. Базовый лимит — " +
          Number(env.FINLAD_FREE_PLANS || 3) +
          ".",
      );
  } else note("Продажи выключены.");
  note(
    "Отдельно проверь вход, условия, платежи, возвраты и восстановление резервной копии.",
  );
  return { ok, lines };
}

if (process.argv[1] === "-") {
  try {
    const { ok, lines } = await check(
      process.env,
      fetch,
      process.argv[2] === "--sales",
    );
    console.log(lines.join("\n"));
    if (!ok) process.exitCode = 2;
  } catch {
    console.error("Диагностика прервана. Проверь настройки приложения.");
    process.exitCode = 1;
  }
}
