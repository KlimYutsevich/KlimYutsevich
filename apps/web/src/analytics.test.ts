import { test, expect } from "vitest";
import { activity, split, monthlyPlan } from "./analytics";
import { overview, readBook } from "./demo";
import { primary, type Entry } from "@finlad/finance";

test("Обороты на границе года разделены по валютам, пространствам и периодам", () => {
  const january = new Date(2026, 0, 1);
  const december = new Date(january.getTime() - 1);
  const base: Entry = {
    id: "a",
    accountId: primary("personal"),
    group: "personal",
    time: january.getTime(),
    category: "Дом",
    amount: -1,
  };
  const accounts = readBook(null).accounts;
  accounts.push({ ...accounts[0], id: "usd", currency: "USD", name: "USD" });
  const { rows, wallets } = overview(
    "personal",
    [
      base,
      { ...base, id: "b", amount: -10, time: december.getTime() },
      { ...base, id: "c", group: "family", accountId: primary("family") },
      {
        ...base,
        id: "d",
        amount: -100,
        category: "Перевод",
        to: "usd",
        received: 1,
      },
      { ...base, id: "e", amount: 555, category: "Подарок", accountId: "usd" },
    ],
    accounts,
  );
  expect(
    split(activity(rows, wallets, "RUB", "month", january), false),
  ).toEqual([{ name: "Дом", value: 1 }]);
  expect(
    split(activity(rows, wallets, "RUB", "year", december), false),
  ).toEqual([{ name: "Дом", value: 10 }]);
  expect(split(activity(rows, wallets, "USD", "all", january), true)).toEqual([
    { name: "Подарок", value: 555 },
  ]);
  expect(activity(rows, wallets, "RUB", "all", january)).toHaveLength(6);
});

import { cashFlow } from "./analytics";
test("График учитывает начало года и 29 февраля, пропускает переводы и записи без даты", () => {
  const base = {
    category: "Дом",
    accountId: "a",
    to: undefined,
    received: undefined,
  };
  const dated = {
    ...base,
    id: "x",
    group: "personal" as const,
    amount: -123,
    time: new Date(2024, 1, 29, 23, 59).getTime(),
  };
  const rows = [
    dated,
    { ...dated, id: "y", time: new Date(2023, 11, 31).getTime(), amount: 700 },
    { ...dated, to: "b" },
    overview("personal", []).rows[0],
  ];
  const date = new Date(2024, 1, 1);
  expect(cashFlow(rows, "month", date)[4]).toMatchObject({
    expense: 123,
    income: 0,
  });
  expect(cashFlow(rows, "year", date)[1].rows).toEqual([dated]);
  expect(cashFlow(rows, "all", date).map((p) => p.income)).toEqual([
    0, 0, 0, 700, 0, 0,
  ]);
});

test("Главная и план учитывают только общий лимит, счета и обязательства выбранной валюты и группы", () => {
  const personal = { ...readBook(null).accounts[0], balance: 10000 };
  const usd = { ...personal, currency: "USD" as const, id: "usd" };
  const family = { ...personal, group: "family" as const };
  const bill = {
    id: "one",
    group: personal.group,
    accountId: personal.id,
    kind: "bill" as const,
    name: "Кино",
    due: "2026-01-31",
    amount: 1100,
    installment: 0,
    created: 1,
    funded: false,
    archived: false,
    revision: 0,
    payments: [],
  };
  const budget = {
    id: "one",
    group: personal.group,
    currency: personal.currency,
    amount: 9000,
    category: "",
    month: "2026-01",
  };
  const entry: Entry = {
    id: "expense",
    group: personal.group,
    category: "Кафе",
    amount: -200,
    accountId: personal.id,
    time: new Date(2026, 0, 29).getTime(),
  };
  const summary = monthlyPlan(
    [personal, usd, family],
    [
      bill,
      { ...bill, id: "two", accountId: "usd" },
      { ...bill, id: "three", group: "family" },
    ],
    [
      budget,
      { ...budget, id: "category", amount: 500, category: "Кафе" },
      { ...budget, id: "family", group: "family", amount: 100 },
    ],
    "personal",
    "RUB",
    10000,
    new Date(2026, 0, 30),
    [entry],
  );
  expect(summary.items).toEqual([bill]);
  expect(summary.accounts).toEqual([personal]);
  expect(summary.limitLeft).toBe(8800);
  expect(summary.totals).toMatchObject({
    days: 2,
    bills: 1100,
    free: 7700,
    daily: 3850,
  });
});
