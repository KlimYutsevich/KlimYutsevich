import { useState, type RefObject } from "react";
import { useForm } from "react-hook-form";
import {
  categories,
  parseAmount,
  type Group,
  type Entry,
} from "@finlad/finance";
import { groups, saveEntry } from "./demo";

interface Props {
  dialog: RefObject<HTMLDialogElement | null>;
  group: Group;
  onSaved: (entries: Entry[]) => void;
}

export function Editor({ group, dialog, onSaved }: Props) {
  const [kind, setKind] = useState<keyof typeof categories>("expense");
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<{ amount: string }>();
  const [category, setCategory] = useState(categories.expense[0]);

  function switchTo(type: keyof typeof categories) {
    setKind(type);
    setCategory(categories[type][0]);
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
    let entries;
    try {
      entries = saveEntry({
        group,
        category,
        amount: kind === "expense" ? -cents : cents,
        time: Date.now(),
      });
    } catch {
      setError("root", {
        message: "Не удалось сохранить операцию. Проверь хранилище браузера.",
      });
      return;
    }
    dialog.current?.close();
    onSaved(entries);
  });

  return (
    <dialog
      id="editor"
      ref={dialog}
      aria-labelledby="title"
      onClose={() => {
        reset({ amount: "" });
        switchTo("expense");
      }}
    >
      <form id="form" onSubmit={submit} noValidate>
        <div className="heading">
          <h2 id="title">{groups[group].name} · Операция</h2>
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
              onClick={() => switchTo(type)}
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
            maxLength={12}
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
        <button className="primary" disabled={isSubmitting}>
          Сохранить
        </button>
      </form>
    </dialog>
  );
}
