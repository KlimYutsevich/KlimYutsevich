import { useMemo, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Plus, Trash2, Gauge } from "lucide-react";
import {
  StaleEntry,
  categoryOptions,
  decimal,
  parseAmount,
  type Budget,
  type Currency,
  type Group,
  type Label,
} from "@finlad/finance";
import {
  budgetProgress,
  monthlySpending,
  monthKey,
  type Rows,
} from "./analytics";
import { groups, type Book } from "./demo";
import { money } from "./money";
import { useWriter } from "./writer";

export interface BudgetProps {
  budgets: Budget[];
  group: Group;
  labels: Label[];
  currency: Currency;
  masked: boolean;
  blocked: boolean;
  onSaved: (book: Book) => void;
}

type PeriodProps = BudgetProps & {
  date: Date;
  monthRows: Rows;
  compact?: boolean;
  extra?: React.ReactNode;
};

function statusText(left: number, currency: Currency) {
  if (left === 0) return "Лимит исчерпан";
  return (
    (left < 0 ? "Сверх лимита " : "Осталось ") +
    money(Math.abs(left), false, currency)
  );
}

export function Budgets(props: PeriodProps) {
  const {
    group,
    currency,
    date,
    budgets,
    labels,
    masked,
    blocked,
    compact,
    monthRows,
  } = props;
  const [selected, setSelected] = useState<Budget | null>();
  const [expanded, setExpanded] = useState(false);
  const items = budgetProgress(budgets, group, currency, date, monthRows);
  const options = ["", ...categoryOptions(labels, group, "expense")].filter(
    (name) => !items.some(({ budget }) => budget.category === name),
  );
  const summary = compact && items.length > 2;
  if (summary && !masked) {
    // Keep the overall limit visible and surface overspending before other categories.
    items.sort(
      (a, b) =>
        Number(!!a.budget.category) - Number(!!b.budget.category) ||
        Math.min(0, a.left) - Math.min(0, b.left),
    );
  }
  const title = compact
    ? "Лимиты · " + date.toLocaleDateString("ru", { month: "long" })
    : "Лимиты расходов";

  return (
    <section className="budgets" aria-label="Лимиты расходов">
      {!items.length ? (
        <div className="budget-call">
          <button
            id="new-budget"
            className="budget-start"
            disabled={blocked || masked}
            onClick={() => setSelected(null)}
          >
            <Gauge size={20} />{" "}
            {compact
              ? "Задать лимит"
              : "Задать лимит на " +
                date.toLocaleDateString("ru", { month: "long" })}
            <ChevronRight size={16} />
          </button>
          {props.extra}
        </div>
      ) : (
        <div className="heading">
          <h2>{title}</h2>
          {props.extra}
          {!!options.length && (
            <button
              className="text-button"
              id="new-budget"
              disabled={blocked || masked}
              onClick={() => setSelected(null)}
            >
              <Plus size={16} />{" "}
              {compact ? (
                <span className="sr-only">Добавить лимит</span>
              ) : (
                "Добавить"
              )}
            </button>
          )}
        </div>
      )}
      {items.length > 0 && (
        <div className="budget-list">
          {(summary && !expanded ? items.slice(0, 2) : items).map(
            ({ budget, spent, left }) => (
              <button
                type="button"
                className="budget"
                key={budget.id}
                disabled={masked || blocked}
                data-category={budget.category}
                data-over={!masked && left < 0}
                onClick={() => setSelected(budget)}
              >
                <span className="budget-title">
                  {budget.category || "Все расходы"}
                  {!masked && <ChevronRight size={16} />}
                </span>
                {!masked && (
                  <span className="budget-bar" aria-hidden="true">
                    <span
                      style={{
                        width:
                          Math.min(100, (100 * spent) / budget.amount) + "%",
                      }}
                    />
                  </span>
                )}
                <span className="budget-detail">
                  {masked ? (
                    "•••••"
                  ) : (
                    <>
                      <span>
                        {money(spent, false, currency)} из{" "}
                        {money(budget.amount, false, currency)}
                      </span>
                      <b>{statusText(left, currency)}</b>
                    </>
                  )}
                </span>
              </button>
            ),
          )}
          {summary && (
            <button
              className="text-button"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Свернуть" : "Все лимиты (" + items.length + ")"}
            </button>
          )}
        </div>
      )}
      {selected !== undefined && (
        <BudgetDialog
          {...props}
          options={options}
          original={selected}
          close={() => setSelected(undefined)}
        />
      )}
    </section>
  );
}

function BudgetDialog({
  original,
  date,
  group,
  currency,
  options,
  monthRows,
  onSaved,
  close,
}: PeriodProps & {
  original: Budget | null;
  options: string[];
  close: () => void;
}) {
  const save = useWriter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [choices] = useState(original ? [original.category] : options);
  const [category, setCategory] = useState(original?.category ?? options[0]);
  const [input, setInput] = useState(
    original ? decimal(original.amount, currency) : "",
  );
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  const byCategory = useMemo(() => monthlySpending(monthRows), [monthRows]);
  const spent = byCategory.get(category) ?? 0;
  const value = parseAmount(input, currency);

  async function submit(remove: boolean) {
    if (pending) return;
    const amount = remove ? original?.amount : value;
    if (!amount) return setError("Введи сумму от 0,01 до 999 999 999,99.");
    setPending(true);
    setError("");
    try {
      const book = await save({
        type: "budget",
        remove,
        previous: original?.amount ?? null,
        budget: {
          id: original?.id ?? crypto.randomUUID(),
          group,
          category,
          month: monthKey(date),
          currency,
          amount,
        },
      });
      dialog.current?.close();
      onSaved(book);
    } catch (e) {
      setError(
        e instanceof StaleEntry
          ? "Данные изменились. Закрой форму и открой её снова."
          : "Не удалось обновить лимит. Проверь подключение и повтори.",
      );
      setPending(false);
    }
  }

  return (
    <dialog
      id="budget-editor"
      ref={dialog}
      onClose={close}
      aria-labelledby="budget-title"
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
    >
      <div className="heading">
        <h2 id="budget-title">
          {confirm
            ? "Удалить лимит?"
            : original
              ? "Изменить лимит"
              : "Новый лимит"}
        </h2>
        <button
          className="close"
          disabled={pending}
          aria-label="Закрыть"
          onClick={() => dialog.current?.close()}
        >
          ×
        </button>
      </div>
      <p className="helper">
        {groups[group].name} ·{" "}
        {date.toLocaleDateString("ru", { month: "long", year: "numeric" })}
      </p>
      {confirm && original ? (
        <>
          <p>
            {category || "Все расходы"} ·{" "}
            {money(original.amount, false, currency)}
          </p>
          <p className="helper">Записанные расходы сохранятся.</p>
          <div className="actions">
            <button disabled={pending} onClick={() => setConfirm(false)}>
              Отмена
            </button>
            <button
              className="danger"
              disabled={pending}
              onClick={() => void submit(true)}
            >
              Удалить
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
        >
          <label>
            Категория
            <select
              id="budget-category"
              value={category}
              disabled={!!original || pending}
              onChange={(e) => setCategory(e.target.value)}
            >
              {choices.map((name) => (
                <option key={name} value={name}>
                  {name || "Все расходы"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Лимит на месяц, {currency}
            <input
              id="budget-amount"
              inputMode="decimal"
              placeholder="0,00"
              value={input}
              disabled={pending}
              onChange={(e) => {
                setInput(e.target.value);
                setError("");
              }}
            />
          </label>
          <div
            className="budget-detail"
            aria-live="polite"
            data-over={value !== null && value < spent}
          >
            <span>Потрачено {money(spent, false, currency)}</span>
            {value !== null && <b>{statusText(value - spent, currency)}</b>}
          </div>
          <p className="helper">
            {category
              ? "Лимит категории не увеличивает общий лимит."
              : "Переводы между счетами не учитываются."}
          </p>
          <button disabled={pending} className="primary">
            Сохранить
          </button>
          {original && (
            <button
              type="button"
              className="remove"
              disabled={pending}
              onClick={() => {
                setError("");
                setConfirm(true);
              }}
            >
              <Trash2 size={18} /> Удалить лимит
            </button>
          )}
        </form>
      )}
      <p role="alert">{error}</p>
    </dialog>
  );
}
