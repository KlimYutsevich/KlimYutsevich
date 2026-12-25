import { useState } from "react";
import { Check, ChevronDown, Sparkles } from "lucide-react";
import { z } from "zod";
import { haptic } from "./telegram";

export const accessSchema = z.object({
  plus: z.boolean(),
  until: z.iso.datetime().nullable(),
  price: z.int().min(1).max(10000),
  free: z.int().positive(),
  terms: z.url({ protocol: /^https$/ }),
  support: z.string().regex(/^[A-Za-z0-9_]{5,32}$/),
  subscription: z.uuid().optional(),
  pending: z.boolean().default(false),
  test: z.boolean().default(false),
  canceled: z.boolean().default(false),
});
export const receiptList = z.object({
  items: z.array(
    z.object({
      reference: z.uuid(),
      price: z.int().positive(),
      receivedAt: z.iso.datetime(),
      expires: z.iso.datetime().nullable(),
      refunded: z.boolean(),
    }),
  ),
});
type Receipts = z.infer<typeof receiptList>["items"];
export type Offer = z.infer<typeof accessSchema> & {
  owner: boolean;
  buy: (price: number, terms: string) => Promise<string>;
  renew: (subscription: string, cancel: boolean) => Promise<void>;
  history: () => Promise<Receipts>;
  refresh: () => Promise<void>;
};
function date(value: string) {
  return new Date(value).toLocaleDateString("ru", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
export function PlusPanel({
  offer,
  used,
  expanded,
}: {
  offer: Offer;
  used: number;
  expanded?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [consent, setConsent] = useState("");
  const [confirm, setConfirm] = useState<boolean>();
  const [items, setItems] = useState<Receipts>();
  const [waiting, setWaiting] = useState(false);
  const quote = JSON.stringify([offer.price, offer.terms]);
  const pending = !offer.plus && (offer.pending || waiting);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setResult("");
    try {
      await task();
    } catch {
      haptic("error");
      setResult(
        "Не удалось получить подтверждение. Проверь «Мои звёзды» в Telegram или напиши в поддержку.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function purchase() {
    if (consent !== quote || pending) return;
    const status = await offer.buy(offer.price, offer.terms);
    setConsent("");
    if (status === "paid" || status === "pending") {
      setWaiting(true);
      setResult("");
    } else
      setResult(
        status === "changed"
          ? "Предложение изменилось. Проверь условия заново."
          : status === "cancelled"
            ? "Покупка отменена."
            : "Оплата не прошла.",
      );
  }
  const action = offer.canceled
    ? "Возобновить продление"
    : "Отключить продление";
  return (
    <details className="plus-panel" id="plus-panel" open={expanded}>
      <summary>
        <span className="plus-star">
          <Sparkles size={17} />
        </span>
        <span>
          FinLad Plus{offer.test ? " · Тест" : ""}
          <small>
            {offer.plus ? "активен" : used + " из " + offer.free + " планов"}
          </small>
        </span>
        <ChevronDown size={18} />
      </summary>
      {offer.plus ? (
        <>
          <p className="plus-ok">
            <Check size={17} />
            {offer.until
              ? "Доступ до " + date(offer.until)
              : "Подписка владельца действует для всей семьи"}
          </p>
          {offer.owner && (
            <>
              <p>
                {offer.canceled
                  ? "Продление отключено через FinLad. Доступ сохранится до конца периода."
                  : "Тариф с автопродлением · " +
                    offer.price +
                    " ⭐ за 30 дней. Статус можно проверить в Telegram в разделе «Мои звёзды»."}
              </p>
              {offer.subscription &&
                (confirm === undefined ? (
                  <button
                    id="renew"
                    className="text-button"
                    disabled={busy}
                    onClick={() => setConfirm(!offer.canceled)}
                  >
                    {action}
                  </button>
                ) : (
                  <div className="renew-choice">
                    <p>
                      {confirm
                        ? "Отключить следующее списание? Уже оплаченный период сохранится."
                        : "Подтвердить списание " +
                          offer.price +
                          " ⭐ каждые 30 дней после текущего периода?"}
                    </p>
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy || confirm === offer.canceled}
                      onClick={() =>
                        void run(async () => {
                          await offer.renew(offer.subscription!, confirm);
                          setConfirm(undefined);
                          setResult("Telegram подтвердил изменение.");
                          haptic("success");
                        })
                      }
                    >
                      Подтвердить
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      Назад
                    </button>
                  </div>
                ))}
            </>
          )}
        </>
      ) : pending ? (
        <>
          <p role="status">
            Ожидаем подтверждение Telegram. Не оплачивай повторно. Если Stars
            списаны, сохрани чек из Telegram.
          </p>
          <button
            className="text-button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await offer.refresh();
                setItems(await offer.history());
                setWaiting(false);
              })
            }
          >
            Проверить оплату
          </button>
        </>
      ) : (
        <>
          <p>
            Планируй без ограничения на число целей, долгов, кредитов и
            подписок. Plus действует в личном бюджете и в семье владельца.
          </p>
          <p>
            Бесплатный лимит — {offer.free} на каждый бюджет. После окончания
            Plus все записи остаются доступны.
          </p>
          {!offer.owner ? (
            <p>Подписку подключает владелец семьи.</p>
          ) : (
            <>
              <label className="plus-consent">
                <input
                  id="accept-plus"
                  type="checkbox"
                  checked={consent === quote}
                  disabled={busy}
                  onChange={(e) => setConsent(e.target.checked ? quote : "")}
                />
                <span>
                  Принимаю{" "}
                  <a
                    href={offer.terms}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    условия
                  </a>{" "}
                  и автопродление за <b>{offer.price} ⭐ каждые 30 дней</b>.
                  Отмена доступна здесь и в «Моих звёздах» Telegram.
                </span>
              </label>
              <button
                id="buy-plus"
                className="primary"
                disabled={busy || consent !== quote}
                onClick={() => void run(purchase)}
              >
                {busy
                  ? "Открываем Telegram…"
                  : "Подключить за " + offer.price + " ⭐"}
              </button>
            </>
          )}
        </>
      )}
      {result && <p role="status">{result}</p>}
      <div className="billing-links">
        {offer.owner && (
          <button
            className="text-button"
            id="receipts"
            disabled={busy}
            onClick={() =>
              void run(async () =>
                setItems(items ? undefined : await offer.history()),
              )
            }
          >
            {items ? "Скрыть платежи" : "Мои платежи"}
          </button>
        )}
        <a href={offer.terms} target="_blank" rel="noopener noreferrer">
          Условия
        </a>
        <a
          href={"https://t.me/" + offer.support}
          target="_blank"
          rel="noopener noreferrer"
        >
          Поддержка
        </a>
      </div>
      {items && (
        <div className="receipts">
          {items.length ? (
            <>
              <p>Последние платежи. Для поддержки укажи номер чека.</p>
              {items.map((row) => (
                <div key={row.reference}>
                  <b>
                    {row.price} ⭐ · {row.refunded ? "Возврат" : "Оплачено"}
                  </b>{" "}
                  · {date(row.receivedAt)}
                  <small>№ {row.reference}</small>
                </div>
              ))}
            </>
          ) : (
            <p>Платежей пока нет.</p>
          )}
        </div>
      )}
    </details>
  );
}
