import { downloadHistory } from "./export";
import type { Classify } from "./QuickEntry";
import type { Offer } from "./Plus";
import { lazy, Suspense } from "react";
import { useEffect, useRef, useState } from "react";
import {
  ChartPie,
  CalendarDays,
  List,
  ArrowDownLeft,
  SlidersHorizontal,
  ArrowLeftRight,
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
import type { Entry, Group, Account } from "@finlad/finance";
import {
  groups,
  loadDemo,
  overview,
  key,
  type Book,
  type Action,
} from "./demo";
import { money } from "./money";
import { quote, dayKey, type Currency } from "@finlad/finance";
import { Budgets } from "./Budgets";
import { activity, monthKey, budgetProgress } from "./analytics";
import { Accounts } from "./Accounts";
import { Editor } from "./Editor";

const Planner = lazy(() =>
  import("./Planner").then((m) => ({ default: m.Planner })),
);
const Insights = lazy(() =>
  import("./Insights").then((module) => ({ default: module.Insights })),
);

const icons: Record<string, LucideIcon> = {
  Кафе: Coffee,
  Продукты: ShoppingBag,
  Зарплата: Wallet,
  Дом: House,
  Транспорт: Car,
  Подарок: Gift,
  Другое: Ellipsis,
  Перевод: ArrowLeftRight,
};

function Header({
  earned,
  demo,
  familyMenu,
}: {
  earned: boolean;
  demo: boolean;
  familyMenu?: React.ReactNode;
}) {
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
        {demo && <small>Демо</small>}
        {familyMenu}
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
  full = false,
  exportGroup,
  rows: all,
  masked,
  onEdit,
  wallets,
}: {
  full?: boolean;
  exportGroup?: Group;
  onEdit: (row: Entry) => void;
  wallets: Account[];
  rows: ReturnType<typeof overview>["rows"];
  masked: boolean;
}) {
  const currencies = new Map(wallets.map((a) => [a.id, a.currency]));
  const names = new Map(wallets.map((a) => [a.id, a.name]));
  const [expanded, setExpanded] = useState(full);
  const [exportError, setExportError] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [search, setSearch] = useState("");
  const rows = filtering
    ? all.filter((row) => {
        if (categoryFilter && row.category !== categoryFilter) return false;
        if (
          accountFilter &&
          row.accountId !== accountFilter &&
          row.to !== accountFilter
        )
          return false;
        return [
          row.category,
          row.time !== null ? row.note : "",
          names.get(row.accountId),
          row.to && names.get(row.to),
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase());
      })
    : all;
  const savedCount = rows.filter((row) => row.time !== null).length;
  return (
    <section>
      <div className="heading">
        <h2>{full ? "Операции" : "Последние"}</h2>
        <button
          id="filters"
          className="text-button"
          aria-label="Фильтры"
          aria-expanded={filtering}
          onClick={() => setFiltering(!filtering)}
        >
          <SlidersHorizontal size={18} />
          {filtering ? "Закрыть" : ""}
        </button>
        {rows.length > 4 && (
          <button id="more" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Свернуть" : "Все (" + rows.length + ")"}
          </button>
        )}
      </div>
      {filtering && (
        <div className="filters">
          <input
            id="query"
            aria-label="Поиск операций"
            type="search"
            placeholder="Категория, счёт или комментарий"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            id="category-filter"
            aria-label="Категория"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">Все категории</option>
            {[
              ...new Set(
                [...all.map((row) => row.category), categoryFilter].filter(
                  Boolean,
                ),
              ),
            ].map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
          {wallets.length > 1 && (
            <select
              id="account-filter"
              aria-label="Счёт"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
            >
              <option value="">Все счета</option>
              {wallets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          <div className="heading">
            <span>Найдено · {rows.length}</span>
            <button
              className="text-button"
              onClick={() => {
                setCategoryFilter("");
                setSearch("");
                setAccountFilter("");
              }}
            >
              Сбросить
            </button>
          </div>
          {exportGroup && !masked && savedCount > 0 && (
            <>
              <button
                type="button"
                className="text-button"
                id="export"
                onClick={() => {
                  setExportError(false);
                  try {
                    downloadHistory(exportGroup, wallets, rows);
                  } catch {
                    setExportError(true);
                  }
                }}
              >
                Скачать CSV · {groups[exportGroup].name} ({savedCount})
              </button>
              {exportError && (
                <p role="alert">
                  Не удалось сохранить файл. Попробуй в другом браузере.
                </p>
              )}
            </>
          )}
        </div>
      )}
      {!rows.length && (
        <p className="helper">
          {filtering
            ? "По этим условиям операций нет."
            : "Пока нет операций. Добавь первую запись."}
        </p>
      )}
      <ul id="rows">
        {(expanded ? rows : rows.slice(0, 4)).map((row, index) => {
          const { amount, category, time } = row;
          const source = currencies.get(row.accountId)!;
          const target = row.to ? currencies.get(row.to) : undefined;
          const Icon = Object.hasOwn(icons, category)
            ? icons[category]
            : Ellipsis;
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
              {row.time !== null && !("planId" in row) && (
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
                {row.time !== null && row.note && !masked && (
                  <small>{row.note}</small>
                )}
                <small>
                  {row.to
                    ? names.get(row.accountId) + " → " + names.get(row.to)
                    : wallets.length > 1
                      ? names.get(row.accountId)
                      : null}
                </small>
                <small>{caption}</small>
                {!masked && row.received && target && (
                  <small>{quote(-amount, source, row.received, target)}</small>
                )}
              </div>
              <b>
                {masked || row.to ? "" : amount > 0 ? "+" : "−"}
                {money(Math.abs(amount), masked, source)}
                {!masked && row.received && target && (
                  <small className="credit">
                    +{money(row.received, false, target)}
                  </small>
                )}
              </b>
              {row.time !== null && !("planId" in row) && !masked && (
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

export default function App({
  remote,
  offer,
  assistant,
  familyMenu,
}: {
  remote?: Book;
  assistant?: (group: Group) => Classify | undefined;
  offer?: (group: Group) => Offer | undefined;
  familyMenu?: React.ReactNode;
}) {
  const [tab, setTab] = useState("home");
  const [group, setGroup] = useState<Group>("personal");
  const [masked, setMasked] = useState(false);
  const [demo, setDemo] = useState(() => (remote ? null : loadDemo()));
  const { entries, accounts, labels, budgets, plans } = remote ?? demo!;
  const blocked = demo?.blocked ?? false;
  const hasFamily = accounts.some((a) => a.group === "family");
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState<Entry | null | undefined>(undefined);
  useEffect(() => {
    if (remote) return;
    function refresh(e: StorageEvent) {
      if (e.key === key || e.key === null) setDemo(loadDemo());
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [remote]);
  const [chosen, setChosen] = useState<Record<Group, Currency>>({
    personal: "RUB",
    family: "RUB",
  });
  const { rows, statements, wallets } = overview(
    group,
    entries,
    accounts,
    !remote,
    plans,
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(timer);
  }, [toast, entries]);

  const { currency, balance, income, expense } =
    statements.find((item) => item.currency === chosen[group]) ?? statements[0];
  function onSaved(next: Book, action: Action["type"]) {
    if (!remote) setDemo({ ...next, blocked: false });
    const messages = {
      budget: "Лимиты обновлены",
      plan: "План обновлён",
      account: "Счёт сохранён",
      delete: "Операция удалена",
      edit: "Изменения сохранены",
      add:
        next.entries.length === 1
          ? "Получено достижение «Первый шаг»"
          : "Операция сохранена",
    };
    setToast(messages[action]);
    window.Telegram?.WebApp.HapticFeedback?.notificationOccurred("success");
  }

  const budgetProps = {
    group,
    currency,
    masked,
    blocked,
    labels,
    budgets,
    onSaved: (book: Book) => onSaved(book, "budget"),
  };
  const [month, setMonth] = useState(() => new Date());
  useEffect(() => {
    const next = new Date(
      month.getFullYear(),
      month.getMonth(),
      month.getDate() + 1,
    );
    const timer = setTimeout(
      () => setMonth(new Date()),
      next.getTime() - Date.now(),
    );
    function refreshMonth() {
      const now = new Date();
      if (dayKey(now) !== dayKey(month)) setMonth(now);
    }
    document.addEventListener("visibilitychange", refreshMonth);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshMonth);
    };
  }, [month]);

  const monthRows = activity(rows, wallets, currency, "month", month);
  return (
    <main>
      <Header
        familyMenu={familyMenu}
        demo={!remote}
        earned={entries.length > 0}
      />
      {hasFamily && (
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
      )}
      {statements.length > 1 && (
        <div className="currencies" role="group" aria-label="Валюта итогов">
          {statements.map((item) => (
            <button
              key={item.currency}
              aria-pressed={currency === item.currency}
              onClick={() => setChosen({ ...chosen, [group]: item.currency })}
            >
              {item.currency}
            </button>
          ))}
        </div>
      )}
      {tab !== "home" && (
        <button
          className="visibility"
          aria-label={masked ? "Показать суммы" : "Скрыть суммы"}
          onClick={() => setMasked(!masked)}
        >
          {masked ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      )}
      {tab === "home" && (
        <>
          <section className="hero">
            <div className="label">
              Баланс {statements.length > 1 ? "в " + currency : ""}
              <button
                id="eye"
                aria-label={masked ? "Показать суммы" : "Скрыть суммы"}
                onClick={() => setMasked(!masked)}
              >
                {masked ? <EyeOff /> : <Eye />}
              </button>
              <button
                id="open-plan"
                onClick={() => {
                  setTab("plan");
                  window.scrollTo(0, 0);
                }}
              >
                План <span aria-hidden="true">›</span>
              </button>
            </div>
            <h1
              id="balance"
              aria-live="polite"
              className={
                !masked && Math.abs(balance) >= 100000000 ? "compact" : ""
              }
            >
              {money(balance, masked, currency)}
            </h1>
            <p className="hero-period">За всё время</p>
            <div className="stats">
              <div>
                <span className="in">
                  <ArrowDownLeft size={14} />
                </span>
                Доходы<b id="income">{money(income, masked, currency)}</b>
              </div>
              <div>
                <span className="out">
                  <ArrowUpRight size={14} />
                </span>
                Расходы<b id="expense">{money(expense, masked, currency)}</b>
              </div>
            </div>
          </section>
          {!remote ? (
            <p id="notice">
              {blocked
                ? "Не удалось прочитать демо. Показаны примеры. Запись отключена."
                : "Демо хранится в этом браузере. Используй вымышленные суммы."}
            </p>
          ) : (
            <div className="spacer" />
          )}
          <Budgets
            {...budgetProps}
            compact
            key={group + currency + monthKey(month)}
            date={month}
            monthRows={monthRows}
          />
          <Accounts
            key={"accounts-" + group}
            group={group}
            wallets={wallets}
            masked={masked}
            blocked={blocked}
            book={remote ?? demo!}
            onSaved={(book, changed) => {
              if (changed) setChosen((prev) => ({ ...prev, [group]: changed }));
              onSaved(book, "account");
            }}
          />
        </>
      )}
      {tab === "plan" ? (
        <Suspense fallback={<p role="status">Открываем план…</p>}>
          <Planner
            key={group + currency}
            today={month}
            plans={plans}
            offer={offer?.(group)}
            group={group}
            currency={currency}
            wallets={wallets}
            balance={balance}
            masked={masked}
            blocked={blocked}
            onSaved={(book) => onSaved(book, "plan")}
            limitLeft={
              budgetProgress(budgets, group, currency, month, monthRows).find(
                (item) => !item.budget.category,
              )?.left ?? null
            }
          />
        </Suspense>
      ) : tab === "home" || tab === "history" ? (
        <History
          full={tab === "history"}
          exportGroup={tab === "history" && !blocked ? group : undefined}
          wallets={wallets}
          onEdit={setEditing}
          key={group + tab}
          rows={rows}
          masked={masked}
        />
      ) : (
        <Suspense fallback={<p role="status">Загружаем отчёт…</p>}>
          <Insights
            key={group + tab + currency}
            rows={rows}
            currency={currency}
            wallets={wallets}
            calendar={tab === "calendar"}
            budgetProps={budgetProps}
            masked={masked}
            history={(items) => (
              <History
                wallets={wallets}
                onEdit={setEditing}
                rows={items}
                masked={masked}
                full
              />
            )}
          />
        </Suspense>
      )}
      <footer>
        <nav className="dock" aria-label="Разделы">
          {(
            [
              ["home", "Главная", House],
              ["history", "История", List],
              ["add", "Добавить", Plus],
              ["analytics", "Аналитика", ChartPie],
              ["calendar", "Календарь", CalendarDays],
            ] as const
          ).map(([id, label, Icon]) =>
            id === "add" ? (
              <button
                key="add"
                className="primary"
                aria-label={
                  tab === "plan" ? "Добавить в план" : "Добавить операцию"
                }
                id="add"
                disabled={blocked || (tab === "plan" && masked)}
                onClick={() =>
                  tab === "plan"
                    ? document.getElementById("new-plan")?.click()
                    : setEditing(null)
                }
              >
                <Plus size={26} />
              </button>
            ) : (
              <button
                key={id}
                data-tab={id}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => {
                  setTab(id);
                  window.scrollTo(0, 0);
                }}
              >
                <Icon size={21} />
                {label}
              </button>
            ),
          )}
        </nav>
      </footer>
      {editing !== undefined && (
        <Editor
          preferred={currency}
          classify={assistant?.(group)}
          labels={labels}
          group={group}
          wallets={wallets}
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
