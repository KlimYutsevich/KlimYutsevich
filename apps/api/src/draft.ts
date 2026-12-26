import { randomInt, randomUUID } from "node:crypto";
import type { Transaction } from "@finlad/database";
import {
  decimal,
  parsePhrase,
  suggestionFields,
  type Currency,
  type Suggestion,
} from "@finlad/finance";

type Wallet = { id: string; name: string; currency: Currency };
export function money(amount: number, currency: Currency) {
  const [whole, cents] = decimal(Math.abs(amount), currency).split(",");
  return (
    (amount < 0 ? "−" : "") +
    BigInt(whole).toLocaleString("ru") +
    (Number(cents) ? "," + cents : "") +
    " " +
    currency
  );
}
export function clean(label: string) {
  return label
    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, " ")
    .trim();
}
function accounts(wallets: Wallet[]) {
  return wallets
    .slice(0, 20)
    .map((a, i) => "@" + (i + 1) + " · " + clean(a.name) + " · " + a.currency)
    .join("\n");
}

export function answer(
  chatId: number,
  text: string,
  code?: string,
  base?: string,
  open: boolean | "plus" = false,
) {
  const reply_markup = code
    ? {
        keyboard: [[{ text: "Записать " + code }, { text: "Отмена" }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      }
    : open && base
      ? {
          inline_keyboard: [
            [
              {
                text:
                  open === "plus" ? "Открыть FinLad Plus" : "Открыть FinLad",
                web_app: {
                  url:
                    open === "plus" ? new URL("/?view=plus", base).href : base,
                },
              },
            ],
          ],
        }
      : { remove_keyboard: true };
  return {
    method: "sendMessage",
    chat_id: chatId,
    text,
    protect_content: true,
    link_preview_options: { is_disabled: true },
    reply_markup,
  };
}

export function parseDraft(body: string, wallets: Wallet[], shared: boolean) {
  const match = body.match(
    /^(?:@(\d+) )?(?:(\/income |\/expense |\+|-))?(.+)$/i,
  );
  if (!match || body.length > 140)
    return fail("Пример записи — кофе 250. Все команды в /help.");
  const [, number, prefix, phrase] = match;
  const candidates = wallets.filter(
    (a, i) =>
      (!number || i + 1 === Number(number)) && parsePhrase(phrase, a.currency),
  );
  if (candidates.length > 1)
    return fail(
      "Уточни счёт, например «" +
        (shared ? "семья " : "") +
        "@1 кофе 250».\n" +
        accounts(wallets),
    );
  const account = candidates[0];
  if (!account || phrase.startsWith("/"))
    return fail(
      "Укажи одно описание и сумму в валюте счёта, например «такси 240,50». Переводы и долги доступны в приложении.\n" +
        accounts(wallets),
    );
  const draft = parsePhrase(phrase, account.currency)!;

  return { account, draft, prefix };
}
function fail(error: string) {
  return { error };
}

export async function writeDraft(
  tx: Transaction,
  personId: string,
  spaceId: string,
  revision: number,
  shared: boolean,
  parsed: Exclude<ReturnType<typeof parseDraft>, { error: string }>,
  guess: Suggestion,
) {
  const { account, draft, prefix } = parsed;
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
      captureId: null,
      expires: new Date(Date.now() + 300000),
      draft: {
        id: randomUUID(),
        spaceId,
        revision,
        accountId: account.id,
        amount,
        category: label,
        note: draft.description,
        code,
      },
    },
  });
  return {
    text: [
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
  };
}
