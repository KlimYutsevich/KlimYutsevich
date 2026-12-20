import { test, expect } from "vitest";
import { overview } from "./demo";
import type { Entry } from "@finlad/finance";

test("Семейные записи меняют только семейный баланс и историю", () => {
  const entries: Entry[] = [
    {
      id: "a",
      group: "family",
      category: "Продукты",
      amount: -2551,
      time: 100,
    },
    { id: "b", group: "family", category: "Подарок", amount: 30000, time: 200 },
  ];
  expect(overview("personal", entries)).toEqual(overview("personal", []));
  expect(overview("family", entries)).toMatchObject({
    income: 4230000,
    expense: 632551,
    balance: 4447449,
  });
});
