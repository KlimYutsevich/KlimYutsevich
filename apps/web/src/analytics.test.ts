import { test, expect } from "vitest";
import { activity, split } from "./analytics";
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
