import { test, expect } from "vitest";
import { overview } from "./demo";
import type { Entry } from "@finlad/finance";

test("Семейные записи меняют только семейный баланс и историю", () => {
  const entries: Entry[] = [
    {
      id: "a",
      accountId: "primary-family",
      group: "family",
      category: "Продукты",
      amount: -2551,
      time: 100,
    },
    {
      id: "b",
      accountId: "primary-family",
      group: "family",
      category: "Подарок",
      amount: 30000,
      time: 200,
    },
  ];
  expect(overview("personal", entries)).toEqual(overview("personal", []));
  expect(overview("family", entries).statements[0]).toMatchObject({
    income: 4230000,
    expense: 632551,
    balance: 4447449,
  });
});

import { apply, readBook } from "./demo";
import { primary, type Account } from "@finlad/finance";

const second: Account = {
  id: "cash",
  group: "personal",
  name: "Касса",
  opening: 5000,
  kind: "Наличные",
  currency: "RUB",
};
const book = apply(readBook(null), {
  type: "account",
  account: second,
  original: null,
});
const transfer: Entry = {
  id: "x",
  group: "personal",
  accountId: primary("personal"),
  to: "cash",
  time: 100,
  amount: -1200,
  category: "Перевод",
};

test("Один перевод меняет ровно два остатка и не учитывается как оборот", () => {
  const next = apply(book, { type: "add", entry: transfer });
  const view = overview("personal", next.entries, next.accounts);
  expect(view.wallets.map((a) => a.balance)).toEqual([12512750, 6200]);
  expect(view.statements[0].balance).toBe(12518950);
  expect([view.statements[0].income, view.statements[0].expense]).toEqual([
    8500000, 236050,
  ]);
  expect(apply(next, { type: "delete", original: transfer })).toEqual(book);
});

test("Отклоняет чужие и несуществующие счета и перевод самому себе", () => {
  for (const to of ["missing", primary("family"), primary("personal")]) {
    expect(() =>
      apply(book, { type: "add", entry: { ...transfer, to } }),
    ).toThrow();
  }
  expect(() =>
    apply(book, {
      type: "add",
      entry: { ...transfer, accountId: primary("family") },
    }),
  ).toThrow();
});

test("Старая запись получает основной счёт своего пространства, новый формат переживает перезагрузку", () => {
  const legacy = readBook(
    '[{"group":"family","category":"Продукты","amount":-600,"time":100}]',
  );
  expect(legacy.entries[0].accountId).toBe(primary("family"));
  expect(readBook(JSON.stringify(legacy))).toEqual(legacy);
  expect(() => readBook('{"version":3}')).toThrow();
  expect(() => readBook(JSON.stringify({ ...book, accounts: [] }))).toThrow();
});

test("Пользовательская категория привязана к бюджету и направлению операции", () => {
  const newLabel = { name: "Спорт", kind: "expense", group: "family" } as const;
  const entry: Entry = {
    id: "y",
    group: "family",
    accountId: primary("family"),
    time: 100,
    amount: -1200,
    category: "Спорт",
    note: "Бассейн",
  };
  const next = apply(book, { type: "add", entry, newLabel });
  expect(readBook(JSON.stringify(next)).entries[0]).toEqual(entry);
  expect(() =>
    apply(book, { type: "add", entry: { ...entry, amount: 200 }, newLabel }),
  ).toThrow();
  expect(() =>
    apply(book, {
      type: "add",
      entry: { ...entry, accountId: "cash", group: "personal" },
      newLabel,
    }),
  ).toThrow();
  expect(() =>
    apply(next, { type: "add", entry: { ...entry, id: "z" }, newLabel }),
  ).toThrow();
});

test("Исправление валюты защищает обе стороны перевода, план и единственный счёт с лимитом", () => {
  const linked = apply(book, { type: "add", entry: transfer });
  for (const original of [book.accounts[0], second]) {
    expect(() =>
      apply(linked, {
        type: "account",
        account: { ...original, currency: "BYN" },
        original,
        correction: { from: "RUB", count: 1 },
      }),
    ).toThrow();
  }
  const fresh = readBook(null);
  const original = fresh.accounts[0];
  const change = {
    type: "account",
    account: { ...original, currency: "BYN" },
    original,
    correction: { from: "RUB", count: 0 },
  } as const;
  const budgets = [
    {
      id: "b",
      group: original.group,
      month: "2026-01",
      category: "",
      currency: original.currency,
      amount: 500,
    },
  ];
  expect(() => apply({ ...fresh, budgets }, change)).toThrow();
  expect(apply({ ...book, budgets }, change).accounts[0].currency).toBe("BYN");
  expect(() =>
    apply(
      {
        ...fresh,
        plans: [{ accountId: original.id } as (typeof fresh.plans)[number]],
      },
      change,
    ),
  ).toThrow();
});
