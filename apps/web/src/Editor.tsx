import { AppearancePicker, categoryIcon } from "./Appearance";
import { QuickEntry, type Classify, type Preview } from "./QuickEntry";
import { useWriter } from "./writer";
import { useState, useRef, useLayoutEffect } from "react";
import { useForm } from "react-hook-form";
import {
  categories,
  suggestionFields,
  categoryOptions,
  type Label,
  parseAmount,
  type Currency,
  quote,
  decimal,
  StaleEntry,
  type Change,
  type Account,
  type Entry,
  type Group,
} from "@finlad/finance";
import { groups, type Book } from "./demo";
import { Copy, Trash2 } from "lucide-react";
import { money } from "./money";

interface Props {
  initialQuick?: boolean;
  preview?: Preview;
  group: Group;
  preferred: Currency;
  classify?: Classify;
  labels: Label[];
  wallets: Account[];
  history: Entry[];
  original: Entry | null;
  onSaved: (entries: Book, action: Change["type"]) => void;
  onClose: () => void;
}

export function Editor({
  initialQuick = false,
  preview,
  preferred,
  classify,
  group,
  labels,
  wallets,
  history,
  original,
  onSaved,
  onClose,
}: Props) {
  const saveChange = useWriter();
  const [quick, setQuick] = useState(initialQuick);
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<keyof typeof categories | "transfer">(
    original?.to
      ? "transfer"
      : original && original.amount > 0
        ? "income"
        : "expense",
  );
  const [category, setCategory] = useState(
    original?.category ?? categories.expense[0],
  );
  const [accountId, setAccountId] = useState(
    original?.accountId ??
      wallets.find((a) => a.currency === preferred)?.id ??
      wallets[0].id,
  );
  const [to, setTo] = useState(
    original?.to ?? wallets.find((a) => a.id !== accountId)?.id,
  );
  function currencyOf(id?: string) {
    return wallets.find((a) => a.id === id)?.currency ?? "RUB";
  }
  const source = currencyOf(accountId);
  const target = currencyOf(to);
  const exchange = kind === "transfer" && to && source !== target;
  const [credited, setCredited] = useState(
    original?.received ? decimal(original.received, target) : "",
  );
  const [custom, setCustom] = useState("");
  const [appearance, setAppearance] = useState(original?.appearance);
  const [note, setNote] = useState(original?.note ?? "");
  const options =
    kind === "transfer" ? [] : categoryOptions(labels, group, kind);
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  // Freeze candidate entries with the form. Never repeat a transfer, a
  // generated plan row, a demo example or another account's transaction.
  const [recent] = useState(() => {
    const latest = new Map<string, Entry>();
    for (const row of history) {
      if (row.group !== group || row.to) continue;
      const key = (row.amount < 0 ? "expense" : "income") + ":" + row.accountId;
      if ((latest.get(key)?.time ?? -1) < row.time) latest.set(key, row);
    }
    return latest;
  });
  const {
    register,
    watch,
    handleSubmit,
    setFocus,
    setValue,
    clearErrors,
    setError,
    formState: { errors },
  } = useForm<{ amount: string }>({
    defaultValues: {
      amount: original ? decimal(Math.abs(original.amount), source) : "",
    },
  });
  const paid = parseAmount(watch("amount") ?? "", source);
  const previous =
    !original &&
    kind !== "transfer" &&
    !watch("amount") &&
    !note &&
    !appearance &&
    category === categories[kind][0]
      ? recent.get(kind + ":" + accountId)
      : undefined;
  const received = exchange ? parseAmount(credited, target) : null;
  useLayoutEffect(() => {
    dialog.current?.showModal();
    if (initialQuick)
      dialog.current?.querySelector<HTMLInputElement>("#phrase")?.focus();
    else if (!original) setFocus("amount");
  }, [original, setFocus, initialQuick]);

  async function commit(change: Change) {
    if (saving.current) return;
    saving.current = true;
    setPending(true);
    let entries;
    try {
      const newLabel =
        kind !== "transfer" && !category && change.type !== "delete"
          ? { group, kind, name: custom.trim() }
          : undefined;
      entries = await saveChange({ ...change, newLabel });
    } catch (error) {
      saving.current = false;
      setPending(false);
      setError("root", {
        message:
          error instanceof StaleEntry
            ? "Запись изменилась в другой вкладке. Закрой форму и открой запись заново."
            : "Не удалось подтвердить запись. Проверь данные и подключение.",
      });
      return;
    }
    dialog.current?.close();
    onSaved(entries, change.type);
  }

  const submit = handleSubmit(({ amount }) => {
    const cents = parseAmount(amount, source);
    if (!cents) {
      setError(
        "amount",
        {
          message: "Введи сумму от 0,01 до 999 999 999,99. Например, 150,50.",
        },
        { shouldFocus: true },
      );
      return;
    }
    if (kind === "transfer" && (!to || to === accountId)) {
      setError("root", { message: "Выбери второй счёт для перевода." });
      return;
    }
    if (kind !== "transfer" && !category) {
      if (!custom.trim())
        return setError("root", { message: "Введи название категории." });
      if (
        [...options, "Перевод"].some(
          (label) => label.toLowerCase() === custom.trim().toLowerCase(),
        )
      )
        return setError("root", { message: "Такое название уже занято." });
    }
    if (exchange && !received)
      return setError("root", {
        message: "Укажи сумму зачисления в " + target + ".",
      });
    const fields = {
      appearance,
      received: received ?? undefined,
      note: note.trim() || undefined,
      amount: kind === "income" ? cents : -cents,
      category: kind === "transfer" ? "Перевод" : category || custom.trim(),
      accountId,
      to: kind === "transfer" ? to : undefined,
    };
    return commit(
      original
        ? { type: "edit", original, fields }
        : {
            type: "add",
            entry: {
              ...fields,
              group,
              id: crypto.randomUUID(),
              time: Date.now(),
            },
          },
    );
  });

  return (
    <dialog
      id="editor"
      ref={dialog}
      aria-labelledby="title"
      onCancel={(e) => {
        if (saving.current) e.preventDefault();
      }}
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {quick ? (
        <QuickEntry
          account={wallets.find((w) => w.id === accountId)?.name}
          close={() => dialog.current?.close()}
          preview={source === preferred ? preview : undefined}
          currency={source}
          classify={classify}
          back={() => setQuick(false)}
          apply={(amount, description, choice) => {
            const [direction, selected] = suggestionFields[choice];
            setKind(direction);
            setCategory(selected);
            setNote(description);
            setValue("amount", decimal(amount, source));
            clearErrors();
            setQuick(false);
          }}
        />
      ) : (
        <form id="form" onSubmit={submit} noValidate inert={pending}>
          <div className="heading">
            <h2 id="title">
              {groups[group].name} · {original ? "Изменить" : "Операция"}
            </h2>
            <button
              type="button"
              className="close"
              aria-label="Закрыть"
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </div>
          <div className="switch kinds">
            {(["expense", "income", "transfer"] as const).map((type) => (
              <button
                key={type}
                type="button"
                data-kind={type}
                aria-pressed={kind === type}
                onClick={() => {
                  if (type !== kind) {
                    setKind(type);
                    if (type !== "transfer") setCategory(categories[type][0]);
                  }
                }}
              >
                {type === "expense"
                  ? "Расход"
                  : type === "income"
                    ? "Доход"
                    : "Перевод"}
              </button>
            ))}
          </div>
          {!original && kind !== "transfer" && !note && !watch("amount") && (
            <button
              type="button"
              id="quick-open"
              className="text-button"
              onClick={() => setQuick(true)}
            >
              Ввести фразой
            </button>
          )}
          <label>
            {exchange ? "Списано" : "Сумма"}, {source}
            <input
              id="amount"
              inputMode="decimal"
              placeholder="0,00"
              required
              aria-invalid={!!errors.amount}
              aria-describedby="error"
              autoComplete="off"
              {...register("amount")}
            />
          </label>
          {wallets.length > 1 && (
            <label>
              {kind === "transfer" ? "Откуда" : "Счёт"}
              <select
                id="account"
                value={accountId}
                onChange={(event) => {
                  const id = event.target.value;
                  if (id === to) setTo(accountId);
                  setAccountId(id);
                  setCredited("");
                }}
              >
                {wallets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.currency}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === "transfer" ? (
            wallets.length < 2 ? (
              <p className="helper">
                Добавь второй счёт на главном экране, чтобы перевести деньги.
              </p>
            ) : (
              <label>
                Куда
                <select
                  id="target"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setCredited("");
                  }}
                >
                  {wallets
                    .filter((a) => a.id !== accountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {a.currency}
                      </option>
                    ))}
                </select>
              </label>
            )
          ) : (
            <div className="category-choice">
              {previous && (
                <button
                  type="button"
                  id="repeat-entry"
                  className="text-button"
                  aria-label={
                    "Повторить " +
                    previous.category +
                    ", " +
                    money(Math.abs(previous.amount), false, source)
                  }
                  onClick={() => {
                    setValue(
                      "amount",
                      decimal(Math.abs(previous.amount), source),
                    );
                    setCategory(previous.category);
                    setNote(previous.note ?? "");
                    setAppearance(previous.appearance);
                    clearErrors();
                  }}
                >
                  <Copy size={14} />
                  <span>
                    Повторить · {previous.category} ·{" "}
                    {money(Math.abs(previous.amount), false, source)}
                  </span>
                </button>
              )}
              <label htmlFor="category">Категория</label>
              <select
                id="category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {options.map((label) => (
                  <option key={label}>{label}</option>
                ))}
                <option value="">＋ Своя категория</option>
              </select>
            </div>
          )}
          {exchange && (
            <>
              <label>
                Зачислено, {target}
                <input
                  id="received"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={credited}
                  onChange={(e) => setCredited(e.target.value)}
                />
              </label>
              <p className="helper" id="quote">
                {paid && received
                  ? quote(paid, source, received, target)
                  : "Введи фактическую сумму на втором счёте. Курс сохранится в истории."}
              </p>
            </>
          )}
          {kind !== "transfer" && !category && (
            <label>
              Новая категория
              <input
                id="new-category"
                maxLength={32}
                placeholder="Например, Спорт"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            </label>
          )}
          <label>
            Комментарий
            <input
              id="note"
              maxLength={120}
              placeholder="Необязательно"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <AppearancePicker
            value={appearance}
            onChange={setAppearance}
            fallback={categoryIcon(kind === "transfer" ? "Перевод" : category)}
            category={category}
          />
          <p role="alert" id="error">
            {errors.amount?.message ?? errors.root?.message}
          </p>
          <button
            className="primary"
            disabled={pending || (kind === "transfer" && wallets.length < 2)}
          >
            Сохранить
          </button>
          {original && (
            <button
              className="remove"
              type="button"
              disabled={pending}
              onClick={() => confirm.current?.showModal()}
            >
              <Trash2 size={17} />
              Удалить операцию
            </button>
          )}
        </form>
      )}
      {original && (
        <dialog id="confirm" ref={confirm} aria-labelledby="delete-title">
          <h2 id="delete-title">Удалить операцию?</h2>
          <p>
            {groups[group].name} · {original.category} ·{" "}
            {decimal(original.amount, currencyOf(original.accountId))}{" "}
            {currencyOf(original.accountId)}
          </p>
          <p>Баланс пересчитается. Вернуть запись не получится.</p>
          <div className="actions">
            <button onClick={() => confirm.current?.close()}>Отмена</button>
            <button
              className="danger"
              disabled={pending}
              onClick={() => {
                confirm.current?.close();
                void commit({ type: "delete", original });
              }}
            >
              Удалить
            </button>
          </div>
        </dialog>
      )}
    </dialog>
  );
}
