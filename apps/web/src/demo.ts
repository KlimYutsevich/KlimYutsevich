import { z } from "zod";
import {
  shoppingSchema,
  changeShopping,
  type ShoppingItem,
  type ShoppingChange,
  readEntries,
  setupChanges,
  type Setup,
  checkCurrencyEdit,
  sameAppearance,
  type CurrencyCorrection,
  readPlans,
  checkReservation,
  changePlans,
  planRows,
  type PlanChange,
  type PlanItem,
  changeBudgets,
  readBudgets,
  type Budget,
  type BudgetChange,
  type Label,
  labelsSchema,
  changeEntries,
  type Change,
  primary,
  balances,
  accountListSchema,
  type Account,
  StaleEntry,
  type Group,
  type Entry,
} from "@finlad/finance";

export const groups = {
  personal: {
    name: "Личное",
    opening: 4250000,
    examples: [
      ["Кафе", -32000],
      ["Продукты", -185050],
      ["Зарплата", 8500000],
      ["Транспорт", -19000],
    ],
  },
  family: {
    name: "Семья",
    opening: 850000,
    examples: [
      ["Дом", -340000],
      ["Продукты", -290000],
      ["Другое", 4200000],
    ],
  },
} as const;

// Keep the first-run preview isolated from the example ledger.
export const freshDemo =
  typeof document !== "undefined" &&
  (document.body.hasAttribute("data-start") ||
    new URLSearchParams(location.search).get("start") === "1");
export const key = freshDemo ? "finlad.demo.start.v1" : "finlad.demo.v1";

const defaults: Account[] = (["personal", "family"] as const).map((group) => ({
  id: primary(group),
  group,
  name: group === "personal" ? "Основная карта" : "Общая карта",
  kind: "Карта",
  opening: groups[group].opening,
  currency: "RUB",
}));

const lists = z.object({ personal: shoppingSchema, family: shoppingSchema });
const emptyLists = () => ({ personal: [], family: [] });
export type Book = {
  shopping: Record<Group, ShoppingItem[]>;
  unconfigured?: boolean;
  version: 2;
  entries: Entry[];
  budgets: Budget[];
  plans: PlanItem[];
  accounts: Account[];
  labels: Label[];
};
export type Action =
  | ShoppingChange
  | Setup
  | Change
  | BudgetChange
  | PlanChange
  | {
      type: "account";
      account: Account;
      original: Account | null;
      correction?: CurrencyCorrection;
    };

export function overview(
  group: Group,
  entries: Entry[],
  accounts = defaults,
  demo = !freshDemo,
  plans: PlanItem[] = [],
) {
  const local = accounts.filter((a) => a.group === group);
  const rows = [
    ...[
      ...entries.filter((entry) => entry.group === group),
      ...planRows(plans, group),
    ].sort((a, b) => b.time - a.time),
    ...(demo ? groups[group].examples : []).map(([category, amount]) => ({
      category,
      amount,
      time: null,
      accountId: primary(group),
      to: undefined,
      received: undefined,
    })),
  ];
  return { rows, ...balances(local, rows) };
}

function check(book: Book) {
  if (!book.accounts.some((a) => a.group === "personal"))
    throw new Error("Missing personal account");
  for (const group of ["personal", "family"] as const)
    overview(group, book.entries, book.accounts, !freshDemo, book.plans);
  return book;
}

export function readBook(raw: string | null): Book {
  const value: unknown = JSON.parse(raw ?? "[]");
  if (Array.isArray(value))
    return check({
      version: 2,
      shopping: emptyLists(),
      ...(freshDemo && raw === null ? { unconfigured: true } : {}),
      entries: readEntries(raw),
      accounts: freshDemo ? [{ ...defaults[0], opening: 0 }] : defaults,
      budgets: [],
      plans: [],
      labels: [],
    });
  if (
    !value ||
    typeof value !== "object" ||
    !("version" in value) ||
    value.version !== 2 ||
    !("entries" in value) ||
    !("accounts" in value)
  )
    throw new Error("Unknown demo version");
  const labels = labelsSchema.parse("labels" in value ? value.labels : []);
  const accounts = accountListSchema.parse(value.accounts);
  return check({
    version: 2,
    shopping: "shopping" in value ? lists.parse(value.shopping) : emptyLists(),
    ...(freshDemo && "unconfigured" in value && value.unconfigured === true
      ? { unconfigured: true }
      : {}),
    labels,
    plans: readPlans("plans" in value ? value.plans : [], accounts),
    budgets: readBudgets(
      "budgets" in value ? value.budgets : [],
      accounts,
      labels,
    ),
    entries: readEntries(JSON.stringify(value.entries), labels),
    accounts,
  });
}

export function loadDemo() {
  try {
    const raw = localStorage.getItem(key);
    const book = readBook(raw);
    return {
      ...book,
      blocked: false,
      fresh: !!book.unconfigured,
    };
  } catch {
    return { ...readBook(null), blocked: true, fresh: false };
  }
}

export function apply(book: Book, action: Action): Book {
  if (action.type === "shopping") {
    const { group, command } = action;
    return {
      ...book,
      shopping: {
        ...book.shopping,
        [group]: changeShopping(book.shopping[group], command),
      },
    };
  }
  if (action.type === "setup") {
    const { account, plan } = setupChanges(book, action);
    const next = apply(book, account);
    return plan ? apply(next, plan) : next;
  }
  if (action.type === "plan") {
    const plans = changePlans(book, action);
    const { wallets } = overview(
      action.group,
      book.entries,
      book.accounts,
      !freshDemo,
      plans,
    );
    checkReservation(action, plans, wallets);
    return { ...book, plans };
  }
  if (action.type === "budget")
    return { ...book, budgets: changeBudgets(book, action) };
  if (action.type !== "account") {
    const labels = action.newLabel
      ? labelsSchema.parse([...book.labels, action.newLabel])
      : book.labels;
    return check({
      ...book,
      labels,
      entries: changeEntries(book.entries, action, labels),
    });
  }
  const { account, original } = action;
  const current = book.accounts.find((a) => a.id === account.id);
  if (
    original &&
    (!current ||
      original.id !== account.id ||
      current.group !== account.group ||
      current.name !== original.name ||
      current.kind !== original.kind ||
      !sameAppearance(current.appearance, original.appearance) ||
      current.opening !== original.opening ||
      current.currency !== original.currency)
  )
    throw new StaleEntry();
  if (!original && current) throw new StaleEntry();
  if (current) checkCurrencyEdit(book, current, account, action.correction);
  const accounts = original
    ? book.accounts.map((a) => (a.id === account.id ? account : a))
    : [...book.accounts, account];
  return check({ ...book, accounts: accountListSchema.parse(accounts) });
}

export async function saveChange(change: Action) {
  function commit() {
    const raw = localStorage.getItem(key);
    const book = readBook(raw);
    if (change.type === "setup" && !book.unconfigured) throw new StaleEntry();
    const next = apply(book, change);
    if (change.type !== "shopping") delete next.unconfigured;
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }
  return navigator.locks ? navigator.locks.request(key, commit) : commit();
}
