import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, PiggyBank } from "lucide-react";
import {
  currencySchema,
  forecast,
  parseAmount,
  parseOpening,
  StaleEntry,
  type Account,
  type Currency,
} from "@finlad/finance";
import { money } from "./money";
import { useWriter } from "./writer";
import type { Book } from "./demo";

const names =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames("ru", { type: "currency" })
    : undefined;

export function Setup({
  account,
  today,
  close,
  onSaved,
}: {
  account: Account;
  today: Date;
  close: () => void;
  onSaved: (book: Book, currency: Currency) => void;
}) {
  const write = useWriter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [currency, setCurrency] = useState(account.currency);
  const [text, setText] = useState("");
  const [goal, setGoal] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  const opening = parseOpening(text.trim() || "0", currency);
  const target = parseAmount(amount, currency);
  const preview = opening === null ? null : forecast([], opening, null, today);

  async function save() {
    if (pending) return;
    if (opening === null)
      return setError("Проверь остаток. Пример — 1 200,50.");
    if (goal && !name.trim())
      return setError("Напиши, на что хочешь накопить.");
    if (goal && !target)
      return setError("Сумма цели должна быть от 0,01 до 999 999 999,99.");
    setPending(true);
    setError("");
    try {
      const book = await write({
        type: "setup",
        group: "personal",
        accountId: account.id,
        opening,
        currency,
        goal:
          goal && target
            ? { id: crypto.randomUUID(), name: name.trim(), amount: target }
            : undefined,
      });
      onSaved(book, currency);
    } catch (problem) {
      setError(
        problem instanceof StaleEntry
          ? "Бюджет уже изменился. Закрой форму и проверь счёт."
          : "Не удалось подтвердить сохранение. Проверь подключение и баланс.",
      );
      setPending(false);
    }
  }

  return (
    <dialog
      id="setup"
      ref={dialog}
      aria-labelledby="setup-title"
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
      onClose={close}
    >
      <div className="heading">
        <h2 id="setup-title">Мой бюджет</h2>
        <button
          className="close"
          aria-label="Закрыть"
          disabled={pending}
          onClick={close}
        >
          ×
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onChange={() => setError("")}
      >
        <fieldset disabled={pending}>
          <label>
            Валюта счёта
            <select
              id="setup-currency"
              value={currency}
              onChange={(e) =>
                setCurrency(currencySchema.parse(e.target.value))
              }
            >
              {currencySchema.options.map((code) => (
                <option key={code} value={code}>
                  {code}
                  {names && " · " + names.of(code)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Сколько сейчас на карте, {currency}
            <input
              id="setup-opening"
              inputMode="decimal"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="0,00"
              aria-describedby="setup-hint"
            />
          </label>
          <p id="setup-hint" className="helper">
            Начальный остаток не входит в доходы.
          </p>
          <div className="setup-preview" aria-live="polite">
            <span>На день до конца месяца</span>
            <b id="setup-daily">
              {preview ? money(preview.daily, false, currency) : "—"}
            </b>
          </div>
          <button
            type="button"
            className="text-button"
            id="setup-add-goal"
            aria-expanded={goal}
            onClick={() => {
              setGoal(!goal);
              setError("");
            }}
          >
            <PiggyBank size={20} />
            {goal ? "Убрать цель" : "Добавить цель"}
            <ChevronDown size={18} />
          </button>
          {goal && (
            <div>
              <label>
                На что копим
                <input
                  id="setup-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={48}
                  placeholder="Например, на отпуск"
                />
              </label>
              <label>
                Сколько нужно, {currency}
                <input
                  id="setup-target"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                />
              </label>
              <p className="helper">
                Отложить деньги на цель можно позже в разделе «План».
              </p>
            </div>
          )}
        </fieldset>
        <p role="alert">{error}</p>
        <button className="primary" type="submit" disabled={pending}>
          {pending ? "Сохраняем…" : "Сохранить"}
        </button>
      </form>
    </dialog>
  );
}
