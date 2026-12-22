import { test, expect } from "vitest";
import { primary, type Entry } from "@finlad/finance";
import { overview, readBook } from "./demo";
import { ledgerCsv } from "./export";

test("CSV restricts exports to one workspace and never includes demo data", () => {
  const base: Entry = {
    id: "a",
    accountId: primary("personal"),
    group: "personal",
    amount: -155,
    time: 123456,
    category: "Кафе",
    note: ' =SUM(1;2)\r\n"тест"',
  };
  const other: Entry = {
    ...base,
    id: "b",
    accountId: primary("family"),
    group: "family",
    note: "Семейное",
  };
  const csv = ledgerCsv("personal", readBook(null).accounts, [
    ...overview("personal", [base]).rows,
    other,
  ]);
  expect(csv).not.toContain("Семейное");
  expect(csv).toContain("-1,55;RUB");
  expect(csv).toContain("'=SUM(1;2)");
  expect(csv).toContain('""тест""');
  expect(csv.trim().split("\r\n")).toHaveLength(2);
});

test("An exchange has both currency codes and exact amounts in one row", () => {
  const accounts = readBook(null).accounts;
  accounts.push({ ...accounts[0], id: "usd", currency: "USD", name: "@USD" });
  const exchange: Entry = {
    id: "a",
    accountId: primary("personal"),
    group: "personal",
    amount: -9001,
    received: 100,
    category: "Перевод",
    to: "usd",
    time: 1000,
  };
  const csv = ledgerCsv("personal", accounts, [exchange]);
  expect(csv).toContain(`-90,01;RUB;"'@USD";1,00;USD`);
  expect(csv.trim().split("\r\n")).toHaveLength(2);
});
