import { Habit } from "./Habit";
import { habit } from "./streak";
import type { ReviewMonth } from "@finlad/finance";
import { categoryIcon, Tile } from "./Appearance";
import { haptic } from "./telegram";
import { downloadHistory } from "./export";
import type { Classify } from "./QuickEntry";
import { PlusPanel, type Offer } from "./Plus";
import { lazy, Suspense } from "react";
import { useEffect, useRef, useState } from "react";
import {
  ChartPie,
  Ellipsis,
  ShoppingBasket,
  Smartphone,
  Star,
  ChevronLeft,
  Sparkles,
  ChevronRight,
  Wallet,
  CalendarDays,
  List,
  ArrowDownLeft,
  SlidersHorizontal,
  ArrowUpRight,
  Eye,
  EyeOff,
  House,
  Plus,
  Trophy,
  UserRound,
  Mic,
} from "lucide-react";
import type { Entry, Group, Account } from "@finlad/finance";
import {
  groups,
  loadDemo,
  freshDemo,
  overview,
  key,
  type Book,
  type Action,
} from "./demo";
import { money } from "./money";
import {
  forecast,
  quote,
  dayKey,
  finished,
  type Currency,
} from "@finlad/finance";
import { Budgets } from "./Budgets";
import { activity, monthKey, monthlyPlan } from "./analytics";
import { InstallGuide, InstallHint, useHomeScreen } from "./HomeScreen";
import { Setup } from "./Setup";
import { Accounts } from "./Accounts";
const Editor = lazy(() =>
  import("./Editor").then((m) => ({ default: m.Editor })),
);

import { Shopping } from "./Shopping";
const Planner = lazy(() =>
  import("./Planner").then((m) => ({ default: m.Planner })),
);
const Insights = lazy(() =>
  import("./Insights").then((module) => ({ default: module.Insights })),
);

function Header({
  entries,
  now,
  offer,
  showPlus,
  demo,
  familyMenu,
}: {
  entries: Entry[];
  now: Date;
  offer?: Offer;
  showPlus: () => void;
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
        {!offer?.plus && (
          <button
            className="plus-chip"
            onClick={showPlus}
            aria-label={offer && !offer.pending ? "Купить Plus" : "FinLad Plus"}
          >
            <Star size={15} fill="currentColor" />
            {offer && !offer.pending ? "Купить Plus" : "Plus"}
          </button>
        )}
        {familyMenu}
        {demo && (
          <button
            id="award"
            aria-label="Достижения"
            className={entries.some((row) => !row.to) ? "earned" : ""}
            onClick={() => dialog.current?.showModal()}
          >
            <Trophy size={22} />
          </button>
        )}
      </header>
      {demo && (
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
          <Habit demo entries={entries} now={now} />
          <p className="helper">
            Каждый день с личной записью продлевает серию. Сумма не важна.
          </p>
        </dialog>
      )}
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
        {(all.length > 0 || filtering) && (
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
        )}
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
            : "Нажми «+», чтобы записать первый расход или доход."}
        </p>
      )}
      <ul id="rows">
        {(expanded ? rows : rows.slice(0, 4)).map((row, index) => {
          const { amount, category, time } = row;
          const source = currencies.get(row.accountId)!;
          const target = row.to ? currencies.get(row.to) : undefined;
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
              <Tile
                fallback={categoryIcon(category)}
                category={category}
                value={row.time === null ? undefined : row.appearance}
              />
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
  tourVisible,
  fresh,
  offer,
  assistant,
  review,
  familyMenu,
}: {
  remote?: Book;
  tourVisible: boolean;
  fresh?: boolean;
  review?: (group: Group) => ReviewMonth | undefined;
  assistant?: (group: Group) => Classify | undefined;
  offer?: (group: Group) => Offer | undefined;
  familyMenu?: React.ReactNode;
}) {
  const [tab, setTab] = useState<string>(() => {
    const view = remote && new URLSearchParams(location.search).get("view");
    return view === "plan" || view === "plus" ? view : "home";
  });
  const inMore = ["shopping", "plus", "calendar", "more", "install"].includes(
    tab,
  );
  const home = useHomeScreen(!!remote);
  function openTab(value: string) {
    setTab(value);
    window.scrollTo(0, 0);
  }
  const [group, setGroup] = useState<Group>("personal");
  const [setup, setSetup] = useState<Account>();
  const [masked, setMasked] = useState(false);
  const [demo, setDemo] = useState(() => (remote ? null : loadDemo()));
  const { entries, accounts, labels, budgets, plans, shopping } =
    remote ?? demo!;
  const blocked = demo?.blocked ?? false;
  const hasFamily = accounts.some((a) => a.group === "family");
  const [toast, setToast] = useState("");
  const [quick, setQuick] = useState(
    () =>
      !!remote && new URLSearchParams(location.search).get("view") === "quick",
  );
  const [editing, setEditing] = useState<Entry | null | undefined>(
    quick ? null : undefined,
  );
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
    !remote && !freshDemo,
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
    if (!remote)
      setDemo({ ...next, blocked: false, fresh: !!next.unconfigured });
    if (action === "shopping") return;
    const messages = {
      budget: "Лимиты обновлены",
      plan: "План обновлён",
      account: "Счёт сохранён",
      setup: "Бюджет настроен",
      delete: "Операция удалена",
      edit: "Изменения сохранены",
      add: "Операция сохранена",
    };
    if (action === "add" && group === "personal") {
      const now = new Date(),
        before = habit(entries, now),
        after = habit(next.entries, now);
      if (!before.earned && after.earned)
        messages.add = "Получено достижение «Первый шаг»";
      else if (after.streak > before.streak && before.next === after.streak)
        messages.add = "Записано · Дней подряд — " + after.streak;
    }
    setToast(messages[action]);
    haptic("success");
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
  const summary = monthlyPlan(
    wallets,
    plans,
    budgets,
    group,
    currency,
    balance,
    month,
    monthRows,
  );
  const canSetup =
    !masked &&
    !blocked &&
    group === "personal" &&
    (remote ? fresh : demo?.fresh);
  const daily = summary.totals.daily;
  const personalOffer = offer?.("personal");
  const list = shopping[group];
  const left = list.filter((i) => !i.done).length;
  const hidden = masked && (tab === "shopping" || tab === "plus");
  return (
    <main>
      <Header
        familyMenu={familyMenu}
        demo={!remote}
        entries={entries}
        now={month}
        offer={personalOffer}
        showPlus={() => openTab("plus")}
      />
      {hasFamily && tab !== "plus" && tab !== "install" && (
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
      {statements.length > 1 && (!inMore || tab === "calendar") && (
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
      {tab !== "home" && tab !== "install" && (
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
              <span className="hero-period">За всё время</span>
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
            <button
              id="open-plan"
              onClick={() => {
                setTab("plan");
                window.scrollTo(0, 0);
              }}
            >
              <span>
                На день <b id="home-daily">{money(daily, masked, currency)}</b>
              </span>
              <span>
                План <ChevronRight size={17} />
              </span>
            </button>
            {canSetup ? (
              <button id="setup-open" onClick={() => setSetup(wallets[0])}>
                <span>
                  <Wallet size={21} />
                </span>
                <span>
                  Настроить бюджет<small>Валюта, остаток и цель</small>
                </span>
                <ChevronRight size={18} />
              </button>
            ) : (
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
            )}
          </section>
          {setup && (
            <Setup
              account={setup}
              today={month}
              close={() => setSetup(undefined)}
              onSaved={(book, selected) => {
                setSetup(undefined);
                setChosen((prev) => ({ ...prev, personal: selected }));
                onSaved(book, "setup");
              }}
            />
          )}
          {!remote ? (
            <p id="notice">
              {blocked
                ? "Не удалось прочитать демо. Показаны примеры. Запись отключена."
                : "Демо хранится в этом браузере. Используй вымышленные суммы."}
            </p>
          ) : (
            <div className="spacer" />
          )}
          {!tourVisible &&
            !home.dismissed &&
            (home.available || (!remote && freshDemo && demo?.fresh)) && (
              <InstallHint home={home} show={() => openTab("install")} />
            )}
          <Budgets
            {...budgetProps}
            extra={
              <button
                type="button"
                className="home-ai"
                aria-label="Ввод фразой или голосом"
                disabled={blocked}
                onClick={() => {
                  setQuick(true);
                  setEditing(null);
                }}
              >
                {assistant?.(group) ? (
                  <Sparkles size={17} />
                ) : (
                  <Mic size={17} />
                )}
                {assistant?.(group) ? "ИИ" : "Голосом"}
              </button>
            }
            compact
            key={group + currency + monthKey(month)}
            date={month}
            monthRows={monthRows}
          />
          <Accounts
            key={"accounts-" + group}
            preferred={currency}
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
      {inMore && tab !== "more" && (
        <button
          className="text-button back-more"
          onClick={() => openTab("more")}
        >
          <ChevronLeft size={18} />
          Ещё
        </button>
      )}
      {tab === "more" ? (
        <section className="more-menu">
          <h2>Ещё</h2>
          <div>
            <button
              id="open-profile"
              onClick={() =>
                document.getElementById(remote ? "settings" : "award")?.click()
              }
            >
              <span className="more-icon">
                <UserRound size={21} />
              </span>
              <span>
                {remote ? "Профиль" : "Достижения"}
                <small>
                  {remote
                    ? "Друзья, голос и напоминания"
                    : "Серия дней и награды"}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
            <button data-tab="shopping" onClick={() => openTab("shopping")}>
              <span className="more-icon">
                <ShoppingBasket size={21} />
              </span>
              <span>
                Список покупок
                <small>
                  {masked
                    ? "Список скрыт"
                    : !list.length
                      ? groups[group].name
                      : left
                        ? "Осталось взять " + left
                        : "Всё в корзине"}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
            <button data-tab="calendar" onClick={() => openTab("calendar")}>
              <span className="more-icon">
                <CalendarDays size={21} />
              </span>
              <span>
                Календарь<small>Операции по дням</small>
              </span>
              <ChevronRight size={17} />
            </button>
          </div>
          <div>
            <button
              data-tab="install"
              onClick={() => {
                home.hide();
                openTab("install");
              }}
            >
              <span className="more-icon">
                <Smartphone size={21} />
              </span>
              <span>
                На экран «Домой»
                <small>
                  {home.status === "added"
                    ? "Значок добавлен"
                    : "Быстрый запуск FinLad"}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
            <button data-tab="plus" onClick={() => openTab("plus")}>
              <span className="more-icon">
                <Star size={21} />
              </span>
              <span>
                FinLad Plus
                <small>
                  {!personalOffer
                    ? "О подписке"
                    : masked
                      ? "Личный тариф"
                      : personalOffer.test
                        ? "Тестовый режим"
                        : personalOffer.plus
                          ? "Активна"
                          : personalOffer.pending
                            ? "Ожидаем оплату"
                            : personalOffer.price + " ⭐ за 30 дней"}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
          </div>
        </section>
      ) : tab === "install" ? (
        <InstallGuide home={home} />
      ) : hidden ? (
        <p className="helper">Чтобы открыть раздел, включи показ сумм.</p>
      ) : tab === "shopping" ? (
        <Shopping
          key={group}
          group={group}
          items={list}
          blocked={blocked}
          onSaved={(next) => onSaved(next, "shopping")}
        />
      ) : tab === "plus" ? (
        <section>
          <h2>Личная подписка</h2>
          {personalOffer ? (
            <PlusPanel
              expanded
              offer={personalOffer}
              used={
                plans.filter((p) => p.group === "personal" && !finished(p))
                  .length
              }
            />
          ) : (
            <div className="plus-off">
              <Star size={22} /> <h3>FinLad Plus</h3>
              <p>
                Больше места для целей, долгов, кредитов и подписок. Доступ
                действует и для семьи владельца бюджета.
              </p>
              <p>
                {remote
                  ? "Оплата пока недоступна."
                  : "Покупка доступна только в Telegram при подключённой оплате Stars."}
              </p>
            </div>
          )}
        </section>
      ) : tab === "plan" ? (
        <Suspense fallback={<p role="status">Открываем план…</p>}>
          <Planner
            key={group + currency}
            today={month}
            plans={plans}
            offer={offer?.(group)}
            group={group}
            currency={currency}
            summary={summary}
            balance={balance}
            masked={masked}
            blocked={blocked}
            onSaved={(book) => onSaved(book, "plan")}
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
            review={review?.(group)}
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
              ["more", "Ещё", Ellipsis],
            ] as const
          ).map(([id, label, Icon]) =>
            id === "add" ? (
              <button
                key="add"
                className="primary"
                aria-label={
                  tab === "shopping"
                    ? "Перейти к вводу товара"
                    : tab === "plan"
                      ? "Добавить в план"
                      : "Добавить операцию"
                }
                id="add"
                disabled={
                  blocked || ((tab === "plan" || tab === "shopping") && masked)
                }
                onClick={() =>
                  tab === "shopping"
                    ? document.getElementById("shop-name")?.focus()
                    : tab === "plan"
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
                aria-current={
                  tab === id || (id === "more" && inMore) ? "page" : undefined
                }
                onClick={() => openTab(id)}
              >
                <Icon size={21} />
                {label}
              </button>
            ),
          )}
        </nav>
      </footer>
      {editing !== undefined && (
        <Suspense
          fallback={
            <div className="loading-entry" role="status">
              Открываем запись…
            </div>
          }
        >
          <Editor
            initialQuick={quick}
            preview={
              masked
                ? undefined
                : (delta) => {
                    const remaining = balance + delta;
                    const limit = summary.limitLeft;
                    if (!Number.isSafeInteger(remaining)) return;
                    try {
                      const next = forecast(
                        summary.items,
                        remaining,
                        limit === null ? null : limit + Math.min(0, delta),
                        month,
                      );
                      return { daily, after: next.daily, remaining };
                    } catch {
                      return;
                    }
                  }
            }
            preferred={currency}
            classify={assistant?.(group)}
            labels={labels}
            group={group}
            wallets={wallets}
            history={masked ? [] : entries}
            original={editing}
            onClose={() => {
              setQuick(false);
              setEditing(undefined);
            }}
            onSaved={(...args) => {
              setQuick(false);
              onSaved(...args);
            }}
          />
        </Suspense>
      )}
      <div id="toast" role="status">
        {toast}
      </div>
    </main>
  );
}
