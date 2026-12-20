import { useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coffee,
  Car,
  Eye,
  EyeOff,
  Gift,
  House,
  Plus,
  ShoppingBag,
  Trophy,
  Wallet,
  Ellipsis,
  type LucideIcon,
} from "lucide-react";
import type { Entry, Group, Change } from "@finlad/finance";
import { groups, loadDemo, overview, key } from "./demo";
import { Editor } from "./Editor";

const icons: Record<string, LucideIcon> = {
  Кафе: Coffee,
  Продукты: ShoppingBag,
  Зарплата: Wallet,
  Дом: House,
  Транспорт: Car,
  Подарок: Gift,
  Другое: Ellipsis,
};

function money(value: number, masked: boolean) {
  if (masked) return "•••••";
  return (value / 100).toLocaleString("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: value % 100 ? 2 : 0,
  });
}

function Header({ earned }: { earned: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <header className="mx-[2px] mb-[18px] flex items-center gap-[9px]">
        <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
          <rect width="36" height="36" rx="11" fill="#2465f2" />
          <path d="M7 25 15 10h14l-3 5H18L12.5 25Z" fill="white" />
          <path d="M16 25 20 18h6l-4 7Z" fill="#9fe5ff" />
        </svg>
        <strong>FinLad</strong>
        <small>Демо</small>
        <button
          id="award"
          aria-label="Достижения"
          className={earned ? "earned" : ""}
          onClick={() => dialog.current?.showModal()}
        >
          <Trophy size={22} />
        </button>
      </header>
      <dialog id="achievements" ref={dialog} aria-labelledby="badge">
        <div className="heading">
          <h2>Достижения</h2>
          <button
            className="close"
            aria-label="Закрыть"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <div id="medal">
          <Trophy />
        </div>
        <h2 id="badge">Первый шаг</h2>
        <p id="hint">
          {earned
            ? "Получено! Первая операция записана."
            : "Добавь первую операцию, чтобы получить награду."}
        </p>
      </dialog>
    </>
  );
}

function History({
  rows,
  masked,
  onEdit,
}: {
  onEdit: (row: Entry) => void;
  rows: ReturnType<typeof overview>["rows"];
  masked: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section>
      <div className="heading">
        <h2>Операции</h2>
        {rows.length > 4 && (
          <button id="more" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Свернуть" : "Все (" + rows.length + ")"}
          </button>
        )}
      </div>
      <ul id="rows">
        {(expanded ? rows : rows.slice(0, 4)).map((row, index) => {
          const { amount, category, time } = row;
          const Icon = icons[category] ?? Ellipsis;
          const caption =
            time === null
              ? "Пример"
              : new Date(time).toLocaleString("ru-RU", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                });
          return (
            <li
              key={row.time === null ? "example" + index : row.id}
              className={amount > 0 ? "positive" : ""}
            >
              {row.time !== null && (
                <button
                  className="edit-row"
                  disabled={masked}
                  aria-label={"Изменить операцию · " + category}
                  onClick={() => onEdit(row)}
                />
              )}
              <i data-category={category}>
                <Icon size={22} />
              </i>
              <div>
                <span>{category}</span>
                <small>{caption}</small>
              </div>
              <b>
                {masked ? "" : amount > 0 ? "+" : "−"}
                {money(Math.abs(amount), masked)}
              </b>
              {row.time !== null && !masked && (
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function App() {
  const [group, setGroup] = useState<Group>("personal");
  const [masked, setMasked] = useState(false);
  const [{ entries, blocked }, setDemo] = useState(loadDemo);
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState<Entry | null | undefined>(undefined);
  useEffect(() => {
    function refresh(e: StorageEvent) {
      if (e.key === key || e.key === null) setDemo(loadDemo());
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  const { rows, balance, income, expense } = overview(group, entries);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(timer);
  }, [toast, entries]);

  function onSaved(next: Entry[], action: Change["type"]) {
    setDemo({ entries: next, blocked: false });
    setToast(
      action === "delete"
        ? "Операция удалена"
        : action === "edit"
          ? "Изменения сохранены"
          : next.length === 1
            ? "Получено достижение «Первый шаг»"
            : "Операция сохранена",
    );
    window.Telegram?.WebApp.HapticFeedback?.notificationOccurred("success");
  }

  return (
    <main>
      <Header earned={entries.length > 0} />
      <nav aria-label="Бюджет" className="switch">
        {(["personal", "family"] as const).map((value) => (
          <button
            key={value}
            data-group={value}
            aria-pressed={group === value}
            onClick={() => setGroup(value)}
          >
            {groups[value].name}
          </button>
        ))}
      </nav>
      <section className="hero">
        <div className="label">
          Баланс
          <button
            id="eye"
            aria-label={masked ? "Показать суммы" : "Скрыть суммы"}
            onClick={() => setMasked(!masked)}
          >
            {masked ? <EyeOff /> : <Eye />}
          </button>
        </div>
        <h1
          id="balance"
          aria-live="polite"
          className={!masked && Math.abs(balance) >= 100000000 ? "compact" : ""}
        >
          {money(balance, masked)}
        </h1>
        <div className="stats">
          <div>
            <span className="in">
              <ArrowDownLeft size={14} />
            </span>
            Доходы<b id="income">{money(income, masked)}</b>
          </div>
          <div>
            <span className="out">
              <ArrowUpRight size={14} />
            </span>
            Расходы<b id="expense">{money(expense, masked)}</b>
          </div>
        </div>
      </section>
      <p id="notice">
        {blocked
          ? "Не удалось прочитать демо. Показаны примеры. Запись отключена."
          : "Демо хранится в этом браузере. Используй вымышленные суммы."}
      </p>
      <History onEdit={setEditing} key={group} rows={rows} masked={masked} />
      <footer>
        <button
          className="primary"
          id="add"
          disabled={blocked}
          onClick={() => setEditing(null)}
        >
          <Plus size={22} /> Добавить операцию
        </button>
      </footer>
      {editing !== undefined && (
        <Editor
          group={group}
          original={editing}
          onClose={() => setEditing(undefined)}
          onSaved={onSaved}
        />
      )}
      <div id="toast" role="status">
        {toast}
      </div>
    </main>
  );
}
