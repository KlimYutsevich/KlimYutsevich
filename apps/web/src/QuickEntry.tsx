import { Mic, ArrowRight } from "lucide-react";
import { categoryIcon, Tile } from "./Appearance";
import { money } from "./money";
import { useState } from "react";
import {
  parsePhrase,
  suggestionFields,
  localSuggestion,
  type Currency,
  type Suggestion,
} from "@finlad/finance";

export type Classify = (text: string) => Promise<Suggestion>;
export type Preview = (
  delta: number,
) => { daily: number; after: number; remaining: number } | undefined;
interface Props {
  preview?: Preview;
  account?: string;
  close: () => void;
  currency: Currency;
  classify?: Classify;
  back: () => void;
  apply: (
    amount: number,
    description: string,
    suggestion: Exclude<Suggestion, "unknown">,
  ) => void;
}

export function QuickEntry({
  currency,
  classify,
  back,
  apply,
  preview,
  account,
  close,
}: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const draft = parsePhrase(text, currency);
  const guess = draft ? localSuggestion(draft.description) : "unknown";
  const [kind, category] =
    suggestionFields[guess === "unknown" ? "expense" : guess];
  const delta = draft ? draft.amount * (kind === "income" ? 1 : -1) : 0;
  const projection = draft && preview?.(delta);
  async function ask() {
    if (!classify || !draft || pending) return;
    setPending(true);
    try {
      const answer = await classify(draft.description);
      if (answer !== "unknown") apply(draft.amount, draft.description, answer);
      else setError("Не удалось определить категорию. Выбери её вручную.");
    } catch {
      setError("Подсказка недоступна. Можно заполнить вручную.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      id="quick"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft)
          return setError(
            "Введи одно описание и одну сумму в " +
              currency +
              ", например «кофе 250».",
          );
        apply(
          draft.amount,
          draft.description,
          guess === "unknown" ? "expense" : guess,
        );
      }}
    >
      <div className="heading">
        <h2 id="title">Ввод фразой</h2>
        <button
          type="button"
          className="text-button"
          disabled={pending}
          onClick={back}
        >
          Вручную
        </button>
        <button
          className="close"
          type="button"
          aria-label="Закрыть"
          onClick={close}
        >
          ×
        </button>
      </div>
      <label>
        Одна операция, {currency}
        <input
          id="phrase"
          placeholder="Например, такси 420"
          maxLength={120}
          autoFocus
          disabled={pending}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
        />
      </label>
      {draft ? (
        <div className="receipt" aria-live="polite">
          <div className="receipt-row">
            <Tile fallback={categoryIcon(category)} category={category} />
            <div>
              <b>{category}</b>
              <small>{account}</small>
            </div>
            <strong className={delta > 0 ? "gain" : ""}>
              {delta > 0 ? "+" : ""}
              {money(delta, false, currency)}
            </strong>
          </div>
          {projection && (
            <>
              <div className="receipt-daily">
                <small>На день после записи</small>
                <div>
                  <span>{money(projection.daily, false, currency)}</span>
                  <ArrowRight size={16} />
                  <b id="predicted-daily" key={projection.after}>
                    {money(projection.after, false, currency)}
                  </b>
                </div>
              </div>
              <div className="receipt-footer">
                Баланс после записи{" "}
                <b id="predicted-balance">
                  {money(projection.remaining, false, currency)}
                </b>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="phrase-tip">
          <Mic size={18} />
          <span>
            Нажми микрофон на клавиатуре и скажи одну сумму и покупку.
          </span>
          {!text && (
            <div>
              {["Кофе 250", "Такси 420", "Зарплата 85000"].map((value) => (
                <button
                  type="button"
                  key={value}
                  onClick={() => {
                    setText(value);
                    setError("");
                  }}
                >
                  {value}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="helper">
        {draft && guess === "unknown"
          ? "Категория не определена. Проверь тип и выбери категорию в черновике."
          : "Сначала проверь черновик. Операция сохранится после подтверждения."}
      </p>
      <button className="primary" disabled={pending}>
        Заполнить черновик
      </button>
      {classify && draft && (
        <details>
          <summary>Подсказать категорию с ИИ</summary>
          <p>
            В OpenAI уйдёт только текст «{draft.description}». Удали личные
            сведения перед отправкой.
          </p>
          <button
            id="ask-ai"
            type="button"
            className="text-button"
            disabled={pending}
            onClick={() => void ask()}
          >
            {pending ? "Подбираем категорию…" : "Отправить описание в OpenAI"}
          </button>
        </details>
      )}
      <p role="alert">{error}</p>
    </form>
  );
}
