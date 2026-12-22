import { useState } from "react";
import { z } from "zod";

export const accessSchema = z.object({
  plus: z.boolean(),
  until: z.iso.datetime().nullable(),
  price: z.int().min(1).max(10000),
  free: z.int().positive(),
  terms: z.url({ protocol: /^https$/ }),
  support: z.string().regex(/^[A-Za-z0-9_]{5,32}$/),
});
export type Offer = z.infer<typeof accessSchema> & {
  owner: boolean;
  buy: () => Promise<string>;
};

export function PlusPanel({ offer, used }: { offer: Offer; used: number }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  async function purchase() {
    if (busy) return;
    setBusy(true);
    setResult("");
    try {
      const status = await offer.buy();
      setResult(
        status === "cancelled"
          ? "Оплата отменена."
          : status === "failed"
            ? "Оплата не прошла."
            : "Ожидаем подтверждение Telegram. Доступ обновится автоматически.",
      );
    } catch {
      setResult(
        "Не удалось открыть счёт. Проверь подключение и версию Telegram.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="plus-panel" id="plus-panel">
      <summary>
        {offer.plus
          ? "FinLad Plus активен"
          : "FinLad Plus · " + used + " из " + offer.free + " планов"}
      </summary>
      {offer.plus ? (
        <p>
          {offer.until
            ? "Оплачено до " +
              new Date(offer.until).toLocaleDateString("ru") +
              "."
            : "Подписка владельца действует для всей семьи."}
        </p>
      ) : (
        <p>
          Бесплатно доступно активных планов на бюджет — {offer.free}. С Plus
          можно добавить больше долгов, целей и платежей в личном бюджете и в
          своей семье. После окончания подписки созданные записи остаются
          доступны.
        </p>
      )}
      {!offer.owner && !offer.plus && (
        <p>Для семейного бюджета подписку подключает владелец семьи.</p>
      )}
      {offer.owner && (
        <p>
          Автопродление каждые 30 дней. Управление подпиской и отмена доступны в
          Telegram в разделе «Мои звёзды».
        </p>
      )}
      <p>
        <a href={offer.terms} target="_blank" rel="noopener noreferrer">
          Условия
        </a>{" "}
        ·{" "}
        <a
          href={"https://t.me/" + offer.support}
          target="_blank"
          rel="noopener noreferrer"
        >
          Поддержка
        </a>
      </p>
      {!offer.plus && offer.owner && (
        <>
          <button
            id="buy-plus"
            className="primary"
            disabled={busy}
            onClick={() => void purchase()}
          >
            Подключить за {offer.price} ⭐ / 30 дней
          </button>
          {result && <p role="status">{result}</p>}
        </>
      )}
    </details>
  );
}
