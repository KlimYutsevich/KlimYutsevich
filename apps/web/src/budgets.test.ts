import { test, expect } from "vitest";
import {
  primary,
  StaleEntry,
  type Budget,
  type BudgetChange,
  type Entry,
  type Currency,
  type Group,
} from "@finlad/finance";
import { activity, budgetProgress, monthKey } from "./analytics";
import { apply, readBook, overview, type Book } from "./demo";

function limit(patch: Partial<Budget> = {}): BudgetChange {
  return {
    type: "budget",
    previous: null,
    remove: false,
    budget: {
      id: crypto.randomUUID(),
      category: "",
      group: "personal",
      currency: "RUB",
      amount: 101,
      month: "2026-01",
      ...patch,
    },
  };
}

function remaining(
  book: Book,
  date: Date,
  group: Group = "personal",
  currency: Currency = "RUB",
) {
  const { rows, wallets } = overview(group, book.entries, book.accounts);
  return budgetProgress(
    book.budgets,
    group,
    currency,
    date,
    activity(rows, wallets, currency, "month", date),
  ).map((item) => item.left);
}

test("Local month boundary, independent scopes and no double-counting between total and category", () => {
  const january = new Date(2026, 0, 1);
  const december = new Date(january.getTime() - 1);
  expect(monthKey(december)).toBe("2025-12");
  expect(monthKey(january)).toBe("2026-01");
  const base = readBook(null);
  let book = apply(base, {
    type: "account",
    original: null,
    account: { ...base.accounts[0], name: "USD", id: "usd", currency: "USD" },
  });
  for (const change of [
    limit(),
    limit({ category: "Кафе", amount: 40 }),
    limit({ month: "2025-12" }),
    limit({ group: "family" }),
    limit({ currency: "USD" }),
  ]) {
    book = apply(book, change);
  }
  const expense: Entry = {
    id: "a",
    group: "personal",
    accountId: primary("personal"),
    category: "Кафе",
    amount: -50,
    time: january.getTime(),
  };
  for (const entry of [
    expense,
    { ...expense, id: "b", time: december.getTime(), amount: -10 },
    { ...expense, id: "c", amount: -1, category: "Дом" },
    { ...expense, id: "d", amount: 800, category: "Зарплата" },
    {
      ...expense,
      id: "e",
      amount: -900,
      category: "Перевод",
      to: "usd",
      received: 11,
    },
    { ...expense, id: "f", amount: -99, accountId: "usd" },
    {
      ...expense,
      id: "g",
      amount: -3,
      group: "family" as const,
      accountId: primary("family"),
    },
  ])
    book = apply(book, { type: "add", entry });
  expect(remaining(book, december)).toEqual([91]);
  expect(remaining(book, january, "personal", "USD")).toEqual([2]);
  expect(remaining(book, january, "family")).toEqual([98]);
  expect(remaining(book, january)).toEqual([50, -10]);
  book = apply(book, {
    type: "edit",
    original: expense,
    fields: { ...expense, amount: -40 },
  });
  expect(remaining(book, january)).toEqual([60, 0]);
  book = apply(book, { type: "delete", original: { ...expense, amount: -40 } });
  expect(remaining(book, january)).toEqual([100, 40]);
});

test("Existing demo books load with no limits, duplicate and stale changes cannot replace newer edits", () => {
  const base = readBook(null);
  expect(readBook(JSON.stringify({ ...base, budgets: undefined }))).toEqual(
    base,
  );
  const change = limit();
  const saved = apply(base, change);
  expect(readBook(JSON.stringify(saved))).toEqual(saved);
  expect(() => apply(saved, limit())).toThrow(StaleEntry);
  const edit = {
    ...change,
    previous: 101,
    budget: { ...change.budget, amount: 900 },
  };
  const updated = apply(saved, edit);
  expect(() => apply(updated, edit)).toThrow(StaleEntry);
  expect(() =>
    apply(updated, { ...change, previous: 101, remove: true }),
  ).toThrow(StaleEntry);
  expect(() =>
    apply(updated, {
      ...edit,
      previous: 900,
      budget: { ...edit.budget, month: "2026-02" },
    }),
  ).toThrow(StaleEntry);
  expect(apply(updated, { ...edit, previous: 900, remove: true })).toEqual(
    base,
  );
});

test("Limits require a valid month, a matching account currency and an expense category of the same workspace", () => {
  const base = readBook(null);
  base.labels.push({ name: "Спорт", group: "family", kind: "expense" });
  for (const patch of [
    { category: "Спорт" },
    { category: "Зарплата" },
    { currency: "USD" as const },
    { month: "2026-00" },
    { month: "2026-13" },
    { amount: 1.1 },
    { amount: 0 },
    { amount: -1 },
  ]) {
    expect(() => apply(base, limit(patch))).toThrow();
  }
  const saved = apply(base, limit({ group: "family", category: "Спорт" }));
  expect(saved.budgets).toHaveLength(1);
  expect(() =>
    readBook(
      JSON.stringify({
        ...saved,
        budgets: [...saved.budgets, ...saved.budgets],
      }),
    ),
  ).toThrow();
});
