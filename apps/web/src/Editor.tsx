import { useState, useRef, useLayoutEffect } from "react";
import { useForm } from "react-hook-form";
import {
  categories,
  parseAmount,
  StaleEntry,
  type Change,
  type Entry,
  type Group,
} from "@finlad/finance";
import { groups, saveChange } from "./demo";
import { Trash2 } from "lucide-react";

interface Props {
  group: Group;
  original: Entry | null;
  onSaved: (entries: Entry[], action: Change["type"]) => void;
  onClose: () => void;
}

export function Editor({ group, original, onSaved, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<keyof typeof categories>(
    original && original.amount > 0 ? "income" : "expense",
  );
  const [category, setCategory] = useState(
    original?.category ?? categories[kind][0],
  );
  const [pending, setPending] = useState(false);
  const {
    register,
    handleSubmit,
    setFocus,
    setError,
    formState: { errors },
  } = useForm<{ amount: string }>({
    defaultValues: {
      amount: original
        ? (Math.abs(original.amount) / 100).toFixed(2).replace(".", ",")
        : "",
    },
  });
  useLayoutEffect(() => {
    dialog.current?.showModal();
    if (!original) setFocus("amount");
  }, [original, setFocus]);

  async function commit(change: Change) {
    setPending(true);
    let entries;
    try {
      entries = await saveChange(change);
    } catch (error) {
      setPending(false);
      setError("root", {
        message:
          error instanceof StaleEntry
            ? "Запись изменилась в другой вкладке. Закрой форму и открой запись заново."
            : "Не удалось сохранить изменения. Проверь хранилище браузера.",
      });
      return;
    }
    dialog.current?.close();
    onSaved(entries, change.type);
  }

  const submit = handleSubmit(({ amount }) => {
    const cents = parseAmount(amount);
    if (!cents) {
      setError(
        "amount",
        {
          message: "Введи сумму от 0,01 до 999 999 999,99 ₽. Например, 150,50.",
        },
        { shouldFocus: true },
      );
      return;
    }
    const fields = { amount: kind === "expense" ? -cents : cents, category };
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
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form id="form" onSubmit={submit} noValidate>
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
        <div className="switch">
          {(["expense", "income"] as const).map((type) => (
            <button
              key={type}
              type="button"
              data-kind={type}
              aria-pressed={kind === type}
              onClick={() => {
                if (type !== kind) {
                  setKind(type);
                  setCategory(categories[type][0]);
                }
              }}
            >
              {type === "expense" ? "Расход" : "Доход"}
            </button>
          ))}
        </div>
        <label>
          Сумма, ₽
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
        <label>
          Категория
          <select
            id="category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categories[kind].map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
        <p role="alert" id="error">
          {errors.amount?.message ?? errors.root?.message}
        </p>
        <button className="primary" disabled={pending}>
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
      {original && (
        <dialog id="confirm" ref={confirm} aria-labelledby="delete-title">
          <h2 id="delete-title">Удалить операцию?</h2>
          <p>
            {groups[group].name} · {original.category} ·{" "}
            {(original.amount / 100).toLocaleString("ru-RU")} ₽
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
