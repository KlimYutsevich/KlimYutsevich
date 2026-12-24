import { expect, test } from "vitest";
import {
  currencySchema,
  decimal,
  parseAmount,
  parseOpening,
  quote,
} from "./currency";
import { balances, type Account } from "./ledger";

const card: Account = {
  id: "card",
  name: "Карта",
  currency: "RUB",
  kind: "Карта",
  group: "family",
  opening: 100000,
};
const dollar: Account = { ...card, id: "usd", currency: "USD", opening: 0 };
const row = { accountId: "card", amount: -90000, received: 1000, to: "usd" };

test("Все поддерживаемые валюты сохраняют минимальные единицы", () => {
  expect(currencySchema.options).toHaveLength(14);
  for (const currency of currencySchema.options) {
    for (const n of [1, 103, 99999999999])
      expect(parseAmount(decimal(n, currency), currency)).toBe(n);
    expect(parseAmount("10.001", currency)).toBeNull();
  }
  expect(decimal(Number.MAX_SAFE_INTEGER, "RUB")).toBe("90071992547409,91");
});
test("Округлённый курс используется только для отображения", () => {
  expect(quote(90000, "RUB", 1000, "USD")).toBe("1 RUB ≈ 0,01111111 USD");
  expect(quote(1000, "USD", 90000, "RUB")).toBe("1 USD ≈ 90 RUB");
  const { statements } = balances(
    [card, dollar],
    [row, { accountId: "usd", amount: -199 }],
  );
  expect(statements).toEqual([
    { currency: "RUB", income: 0, expense: 0, balance: 10000 },
    { currency: "USD", income: 0, expense: 199, balance: 801 },
  ]);
});
test("Вторая сумма обязательна только для обмена", () => {
  for (const received of [0, -5, undefined, 0.12])
    expect(() => balances([card, dollar], [{ ...row, received }])).toThrow();
  expect(() =>
    balances([card, { ...dollar, currency: "RUB" }], [row]),
  ).toThrow();
  expect(() => balances([card, dollar], [{ ...row, to: undefined }])).toThrow();
});

test("Pasted amounts support complete digit groups, opening balances alone can be zero or negative", () => {
  for (const currency of currencySchema.options) {
    for (const text of ["1 234,56", "1\u00a0234.56", "1\u202f234,56"])
      expect(parseAmount(text, currency)).toBe(123456);
    expect(parseOpening("−1 234,56", currency)).toBe(-123456);
    expect(parseOpening("-0.00", currency)).toBe(0);
    expect(parseAmount("999 999 999,99", currency)).toBe(99999999999);
    for (const text of [
      "10 20",
      "1 00 001",
      "1111 234",
      "1 234,345",
      "1 234 567 890",
      "1\n234",
      "1  234",
      "1.234,56",
      "1,23.45",
      "- 55",
      "",
    ])
      expect(parseOpening(text, currency)).toBeNull();
    expect(parseAmount("-10", currency)).toBeNull();
    expect(parseAmount("0", currency)).toBeNull();
  }
});
