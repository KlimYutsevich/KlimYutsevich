import { botLink } from "./audience";
import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import { emptyJson, type Database, type Transaction } from "@finlad/database";
import {
  type Currency,
  balances,
  dayKey,
  decimal,
  finished,
  forecast,
  localSuggestion,
  nextDue,
  creditDue,
  parsePhrase,
  planRows,
  remaining,
  suggestionFields,
} from "@finlad/finance";
import { ensurePerson } from "./auth";
import { lockSpace, mutateInside, readSpace } from "./workspaces";
import { planAccess, type Stars } from "./stars";

export interface ChatOptions {
  secret: string;
  base?: string;
  support?: string;
}
export function chatFromEnv(): ChatOptions | undefined {
  if (process.env.FINLAD_BOT_ENABLED !== "1") return;
  const {
    TELEGRAM_WEBHOOK_SECRET: secret,
    FINLAD_PUBLIC_URL: base,
    FINLAD_SUPPORT: support,
  } = process.env;
  if (
    !secret ||
    !/^[A-Za-z0-9_-]{32,256}$/.test(secret) ||
    !base ||
    !/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(base) ||
    !support ||
    !/^[a-zA-Z0-9_]{5,32}$/.test(support)
  )
    throw Error("Invalid chat configuration");
  return { secret, base: base.replace(/\/$/, ""), support };
}
const incoming = z.object({
  message_id: z.int().positive(),
  date: z.int().positive(),
  from: z.object({ id: z.int().positive(), is_bot: z.literal(false) }),
  chat: z.object({ id: z.int().positive(), type: z.literal("private") }),
  text: z.string().min(1).max(4096),
});
const draftSchema = z.object({
  id: z.uuid(),
  spaceId: z.uuid(),
  revision: z.int(),
  accountId: z.uuid(),
  amount: z.int(),
  category: z.string(),
  note: z.string(),
  code: z.string(),
});
type Book = Awaited<ReturnType<typeof readSpace>>;
const help = [
  "FinLad · Личный и семейный бюджет",
  "Напиши «кофе 250», «зарплата 85000» или «+ 1500 подработка». Проверь черновик и подтверди его кнопкой. Запись появится и в приложении.",
  "По умолчанию бюджет личный. Для общего добавь «семья» в начале, например «семья продукты 45,90». При нескольких счетах укажи номер, например «@2 такси 300».",
  "/balance — баланс и номера счетов\n/today — доступно на день\n/history — последние операции\n/plan — цели и платежи\n/plus — подписка\n/cancel — отменить черновик\n/invite — пригласить друга\n/reminders — напоминания\n/stop — отключить напоминания\n/id — мой ID\n/support — помощь\n/privacy — данные\n/ai — ИИ в разработке",
  "Для общих отчётов добавь «семья» после команды. Сообщения остаются в Telegram. Не отправляй номера карт и пароли.",
].join("\n\n");
function money(amount: number, currency: Currency) {
  const [whole, cents] = decimal(Math.abs(amount), currency).split(",");
  return (
    (amount < 0 ? "−" : "") +
    BigInt(whole).toLocaleString("ru") +
    (Number(cents) ? "," + cents : "") +
    " " +
    currency
  );
}
function clean(label: string) {
  return label
    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, " ")
    .trim();
}
function accounts(book: Book) {
  return book.accounts
    .slice(0, 20)
    .map((a, i) => "@" + (i + 1) + " · " + clean(a.name) + " · " + a.currency)
    .join("\n");
}
function report(book: Book, command: string) {
  const group = book.accounts[0].group;
  const label = group === "family" ? "Семья" : "Личное";
  const rows = [...book.entries, ...planRows(book.plans, group)].sort(
    (a, b) => b.time - a.time,
  );
  const { wallets, statements } = balances(book.accounts, rows);
  const currency = (id: string) =>
    book.accounts.find((a) => a.id === id)!.currency;
  if (command === "balance")
    return (
      label +
      " · Баланс\n" +
      statements.map((s) => money(s.balance, s.currency)).join("\n") +
      "\n\nСчета\n" +
      wallets
        .slice(0, 20)
        .map(
          (w, i) =>
            "@" +
            (i + 1) +
            " " +
            clean(w.name) +
            " · " +
            money(w.balance, w.currency),
        )
        .join("\n")
    );
  if (command === "history")
    return (
      label +
      " · Последние операции\n" +
      (rows
        .slice(0, 8)
        .map(
          (r) =>
            dayKey(new Date(r.time)) +
            " · " +
            clean(r.category) +
            " · " +
            money(r.amount, currency(r.accountId)) +
            (r.to
              ? " → " + money(r.received ?? -r.amount, currency(r.to))
              : ""),
        )
        .join("\n") || "Записей пока нет.")
    );
  if (command === "plan") {
    const kinds = {
      bill: "Подписка",
      borrow: "Я должен",
      lend: "Мне должны",
      credit: "Кредит",
      goal: "До цели",
    };
    const plans = book.plans
      .filter((p) => !finished(p))
      .sort((a, b) => (nextDue(a) || "z").localeCompare(nextDue(b) || "z"))
      .slice(0, 10);
    return (
      label +
      " · Ближайшие платежи и цели\n" +
      (plans
        .map(
          (p) =>
            (nextDue(p) || "Без даты") +
            " · " +
            kinds[p.kind] +
            " · " +
            clean(p.name) +
            " · " +
            money(
              p.kind === "credit" ? creditDue(p) : remaining(p),
              currency(p.accountId),
            ),
        )
        .join("\n") || "Активных планов пока нет.")
    );
  }
  const now = new Date(),
    month = dayKey(now).slice(0, 7);
  return (
    label +
    " · " +
    dayKey(now) +
    " (" +
    Intl.DateTimeFormat().resolvedOptions().timeZone +
    ")\n" +
    statements
      .map((s) => {
        const limit = book.budgets.find(
          (b) => b.currency === s.currency && !b.category && b.month === month,
        );
        const expense = rows
          .filter(
            (r) =>
              !r.to &&
              !("principal" in r && r.principal) &&
              r.amount < 0 &&
              currency(r.accountId) === s.currency &&
              dayKey(new Date(r.time)).startsWith(month),
          )
          .reduce((acc, r) => acc - r.amount, 0);
        const result = forecast(
          book.plans.filter((p) => currency(p.accountId) === s.currency),
          s.balance,
          limit ? limit.amount - expense : null,
          now,
        );
        return (
          "На день " +
          money(result.daily, s.currency) +
          " · " +
          (result.free < 0 ? "не хватает " : "до конца месяца ") +
          money(Math.abs(result.free), s.currency)
        );
      })
      .join("\n")
  );
}

async function clear(tx: Transaction, personId: string) {
  await tx.chatState.update({
    where: { personId },
    data: { draft: emptyJson, expires: null },
  });
}

// A text reply is bound to the exact draft shown to this user. The Telegram
// message high-water mark, draft consumption and ledger write commit together.
export async function chatReply(
  db: Database,
  raw: unknown,
  options: ChatOptions,
  stars: Stars | undefined,
  notify: (spaceId: string) => Promise<void>,
) {
  const parsed = incoming.safeParse(raw);
  if (!parsed.success) return { ok: true };
  const m = parsed.data;
  if (m.chat.id !== m.from.id || Math.abs(Date.now() / 1000 - m.date) > 600)
    return { ok: true };
  const text = m.text
    .trim()
    .replace(/^\/(\w+)@\w+/, "/$1")
    .replace(/\s+/gu, " ");
  const lower = text.toLowerCase();
  const telegramId = String(m.from.id);
  function reply(text: string, code?: string, open: boolean | "plus" = false) {
    const reply_markup = code
      ? {
          keyboard: [[{ text: "Записать " + code }, { text: "Отмена" }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        }
      : open && options.base
        ? {
            inline_keyboard: [
              [
                {
                  text:
                    open === "plus" ? "Открыть FinLad Plus" : "Открыть FinLad",
                  web_app: {
                    url:
                      open === "plus"
                        ? new URL("/?view=plus", options.base).href
                        : options.base,
                  },
                },
              ],
            ],
          }
        : { remove_keyboard: true };
    return {
      method: "sendMessage",
      chat_id: m.chat.id,
      text,
      protect_content: true,
      link_preview_options: { is_disabled: true },
      reply_markup,
    };
  }
  if (/^\/(terms|support|paysupport|privacy)$/.test(lower)) {
    return reply(
      [
        options.support && "Поддержка @" + options.support,
        (stars || options.base) &&
          "Условия " + (stars?.terms ?? options.base + "/terms"),
        options.base && "Конфиденциальность " + options.base + "/privacy",
      ]
        .filter(Boolean)
        .join("\n") || "Поддержка в приложении.",
    );
  }
  if (lower === "/id") return reply("Твой Telegram ID · " + telegramId);
  if (lower === "/ai" || lower === "ии") return reply("ИИ · В разработке");
  if (lower === "/help" || lower === "помощь")
    return reply(help, undefined, true);
  const start = /^\/start(?: |$)/.test(lower);
  let changed: string | undefined;
  const response = await db.$transaction(async (tx) => {
    const person = start
      ? await ensurePerson(tx, telegramId, text.split(" ")[1], true)
      : await tx.person.findUnique({ where: { telegramId } });
    if (!person)
      return reply(
        "Отправь /start, чтобы открыть личный бюджет.",
        undefined,
        true,
      );
    const personId = person.id;
    if (person.deletedAt) return reply("Отправь /start для нового бюджета.");
    await tx.$queryRaw`SELECT id FROM "Person" WHERE id=${personId}::uuid FOR UPDATE`;
    const state = await tx.chatState.findUnique({ where: { personId } });
    if (state && state.lastMessage >= BigInt(m.message_id)) return { ok: true };
    await tx.chatState.upsert({
      where: { personId },
      create: { personId, lastMessage: m.message_id },
      update: { lastMessage: m.message_id },
    });
    if (!start)
      await tx.person.update({
        where: { id: personId },
        data: { lastActive: new Date(), botStarted: true },
      });
    if (lower === "/stop") {
      await tx.person.update({
        where: { id: personId },
        data: {
          daily: false,
          remind: false,
          remindFamily: false,
          delivery: null,
        },
      });
      await clear(tx, personId);
      return reply("Напоминания выключены. Черновик удалён.");
    }
    if (lower === "/invite") {
      const bot = botLink();
      return reply(
        bot
          ? "Поделись ссылкой с другом. За первую оплаченную подписку друга ты получишь ещё одно место в бесплатном плане. Максимум пять дополнительных мест.\n" +
              bot +
              "?start=ref_" +
              person.inviteCode
          : "Ссылки пока недоступны.",
      );
    }
    if (lower === "/reminders")
      return reply(
        "Ежедневно в 20:00 — " +
          (person.daily ? "включено" : "выключено") +
          ". Сроки по плану " +
          (person.remind ? "включены" : "выключены") +
          ". В приложении открой настройки и выбери время. Для отключения отправь /stop.",
        undefined,
        true,
      );
    if (start) {
      await clear(tx, personId);
      return reply(help, undefined, true);
    }
    if (["/cancel", "отмена", "нет"].includes(lower)) {
      await clear(tx, personId);
      return reply("Черновик отменён. Ничего не записано.");
    }
    const confirm = lower.match(/^(?:записать|да|\/confirm)(?: (\d{6}))?$/);
    if (confirm) {
      const d = draftSchema.safeParse(state?.draft);
      if (
        !d.success ||
        !state?.expires ||
        state.expires.getTime() <= Date.now()
      ) {
        await clear(tx, personId);
        return reply("Нет активного черновика. Отправь операцию заново.");
      }
      if (confirm[1] !== d.data.code)
        return reply(
          "Код не подходит. Подтверди последний черновик его кнопкой или отправь /cancel.",
        );
      await clear(tx, personId);
      const { spaceId, revision, accountId, amount, category, id, note } =
        d.data;
      const member = await tx.membership.findUnique({
        where: { personId_spaceId: { personId, spaceId } },
      });
      if (!member) return reply("Доступ к бюджету изменился. Запись отменена.");
      const current = await lockSpace(tx, spaceId, personId);
      if (current.space.revision !== revision)
        return reply(
          "Бюджет изменился. Проверь счёт и отправь операцию снова.",
        );
      const wallet = await tx.account.findUniqueOrThrow({
        where: { spaceId_id: { spaceId, id: accountId } },
      });
      await mutateInside(
        tx,
        personId,
        {
          spaceId,
          revision,
          requestId: id,
          action: {
            type: "add",
            entry: { id, accountId, category, amount, note },
          },
        },
        stars,
      );
      changed = spaceId;
      return reply(
        "Записано · " +
          (member.kind === "family" ? "Семья" : "Личное") +
          "\n" +
          category +
          " · " +
          money(amount, wallet.currency as Currency) +
          "\n" +
          clean(wallet.name),
      );
    }
    if (lower === "/plus") {
      if (!stars) return reply("Подписка пока недоступна.", undefined, true);
      const own = await tx.membership.findUnique({
        where: { personId_kind: { personId, kind: "personal" } },
      });
      if (!own) return reply("Отправь /start.");
      const access = await planAccess(tx, own.spaceId, personId, stars);
      return reply(
        "FinLad Plus" +
          (access.until ? " · доступ до " + dayKey(access.until) : "") +
          "\n" +
          access.price +
          " ⭐ за 30 дней с автопродлением. Без лимита активных планов для тебя и твоей семьи. Управление в «Ещё → FinLad Plus».\n" +
          stars.terms,
        undefined,
        "plus",
      );
    }
    const shared =
      /^семья(?: |$)/i.test(text) || /^\/\w+ семья(?: |$)/i.test(text);
    const kind = shared ? "family" : "personal";
    const body = text
      .replace(/^семья(?: |$)/i, "")
      .replace(/^(\/\w+) семья(?: |$)/i, "$1 ")
      .trim();
    const member = await tx.membership.findUnique({
      where: { personId_kind: { personId, kind } },
    });
    if (!member)
      return reply(
        shared
          ? "Сначала создай семью или вступи в неё в Mini App."
          : "Отправь /start для начала.",
        undefined,
        true,
      );
    const { spaceId } = member;
    const { space } = await lockSpace(tx, spaceId, personId);
    const book = await readSpace(tx, spaceId, kind);
    const commands: Record<string, string> = {
      "/balance": "balance",
      "/accounts": "balance",
      баланс: "balance",
      счета: "balance",
      "/history": "history",
      история: "history",
      "/today": "today",
      сегодня: "today",
      "/plan": "plan",
      план: "plan",
    };
    if (Object.hasOwn(commands, body.toLowerCase()))
      return reply(report(book, commands[body.toLowerCase()]));
    await clear(tx, personId);
    const match = body.match(
      /^(?:@(\d+) )?(?:(\/income |\/expense |\+|-))?(.+)$/i,
    );
    if (!match || body.length > 140)
      return reply("Пример записи — кофе 250. Все команды в /help.");
    const [, number, prefix, phrase] = match;
    const candidates = book.accounts.filter(
      (a, i) =>
        (!number || i + 1 === Number(number)) &&
        parsePhrase(phrase, a.currency),
    );
    if (candidates.length > 1)
      return reply(
        "Уточни счёт, например «" +
          (shared ? "семья " : "") +
          "@1 кофе 250».\n" +
          accounts(book),
      );
    const account = candidates[0];
    if (!account || phrase.startsWith("/"))
      return reply(
        "Укажи одно описание и сумму в валюте счёта, например «такси 240,50». Переводы и долги доступны в приложении.\n" +
          accounts(book),
      );
    const draft = parsePhrase(phrase, account.currency)!;
    const guess = localSuggestion(draft.description);
    const [suggested, category] =
      suggestionFields[guess === "unknown" ? "expense" : guess];
    const income = prefix
      ? ["+", "/income"].includes(prefix.trim().toLowerCase())
      : suggested === "income";
    const amount = income ? draft.amount : -draft.amount;
    const label = income === (suggested === "income") ? category : "Другое";
    const code = randomInt(100000, 1000000).toString();
    await tx.chatState.update({
      where: { personId },
      data: {
        expires: new Date(Date.now() + 300000),
        draft: {
          id: randomUUID(),
          spaceId,
          revision: space.revision,
          accountId: account.id,
          amount,
          category: label,
          note: draft.description,
          code,
        },
      },
    });
    return reply(
      [
        "Черновик · " +
          (shared ? "Семья" : "Личное") +
          " · " +
          clean(account.name),
        (income ? "Доход +" : "Расход ") + money(amount, account.currency),
        label + " · " + draft.description,
        "Подтверди кнопкой или напиши «да " +
          code +
          "» в течение 5 минут. Для отмены — /cancel.",
      ].join("\n"),
      code,
    );
  });
  if (changed) await notify(changed);
  return response;
}
