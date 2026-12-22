import { useState } from "react";
import {
  parsePhrase,
  localSuggestion,
  type Currency,
  type Suggestion,
} from "@finlad/finance";

export type Classify = (text: string) => Promise<Suggestion>;
interface Props {
  currency: Currency;
  classify?: Classify;
  back: () => void;
  apply: (
    amount: number,
    description: string,
    suggestion: Exclude<Suggestion, "unknown">,
  ) => void;
}

export function QuickEntry({ currency, classify, back, apply }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const draft = parsePhrase(text, currency);
  const guess = draft ? localSuggestion(draft.description) : "unknown";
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
          Назад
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
