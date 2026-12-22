import { test, expect } from "vitest";
import {
  balances,
  changePlans,
  forecast,
  nextDue,
  planRows,
  readPlans,
  remaining,
  StaleEntry,
  type Account,
  type PlanItem,
} from "./ledger";

const account: Account = {
  id: "card",
  group: "family",
  name: "Карта",
  kind: "Карта",
  currency: "RUB",
  opening: 10000,
};
const base: PlanItem = {
  id: crypto.randomUUID(),
  group: "family",
  name: "Заём",
  accountId: "card",
  amount: 6000,
  due: "2026-01-31",
  created: 1,
  kind: "borrow",
  funded: true,
  installment: 0,
  revision: 0,
  archived: false,
  payments: [],
};
function pay(item: PlanItem, amount: number, interest = 0) {
  return changePlans(
    { accounts: [account], plans: [item] },
    {
      type: "plan",
      id: item.id,
      group: item.group,
      revision: item.revision,
      command: { op: "pay", amount, interest },
    },
    10,
  )[0];
}
function statement(item: PlanItem) {
  return balances([account], planRows([item], "family")).statements[0];
}
test("Lending and borrowing affect cash in opposite directions and never inflate income or spending", () => {
  for (const kind of ["lend", "borrow"] as const) {
    const first = pay({ ...base, kind }, 2450);
    expect(remaining(first)).toBe(3550);
    expect(statement(first)).toMatchObject({
      income: 0,
      expense: 0,
      balance: kind === "lend" ? 6450 : 13550,
    });
    expect(() => pay(first, 3551)).toThrow();
    expect(statement(pay(first, 3550))).toMatchObject({
      income: 0,
      expense: 0,
      balance: 10000,
    });
    expect(planRows([first], "personal")).toEqual([]);
  }
  expect(statement({ ...base, funded: false }).balance).toBe(10000);
});
test("A monthly payment includes both principal and interest, February uses its last day", () => {
  const credit: PlanItem = {
    ...base,
    kind: "credit",
    installment: 1000,
    funded: false,
  };
  const first = pay(credit, 1000, 150);
  expect(nextDue(first)).toBe("2026-02-28");
  expect(remaining(first)).toBe(5150);
  expect(statement(first)).toMatchObject({
    balance: 9000,
    expense: 150,
    income: 0,
  });
  expect(nextDue(pay(first, 1000, 10))).toBe("2026-03-31");
  expect(nextDue({ ...first, due: "2028-01-31" })).toBe("2028-02-29");
  expect(() => pay(credit, 1000, 1000)).toThrow();
});
test("A paid subscription leaves free cash unchanged. Archived subscriptions preserve history", () => {
  const bill: PlanItem = { ...base, kind: "bill", funded: false, amount: 1500 };
  const today = new Date(2026, 0, 27);
  expect(forecast([bill], 10000, 5000, today)).toMatchObject({
    daily: 700,
    bills: 1500,
    free: 3500,
  });
  const paid = pay(bill, 1500);
  expect(statement(paid)).toMatchObject({ balance: 8500, expense: 1500 });
  expect(forecast([paid], 8500, 3500, today)).toMatchObject({
    daily: 700,
    bills: 0,
  });
  expect(statement({ ...paid, archived: true })).toEqual(statement(paid));
  expect(forecast([bill], 10000, null, new Date(2026, 2, 31))).toMatchObject({
    daily: 5500,
    bills: 4500,
  });
});
test("Forecast excludes hoped-for income, released savings and future debts, clamps negative days to zero", () => {
  const today = new Date(2026, 0, 31);
  const goal = pay({ ...base, kind: "goal", funded: false }, 1500);
  expect(statement(goal).balance).toBe(10000);
  const items: PlanItem[] = [
    goal,
    base,
    { ...base, kind: "lend" },
    { ...base, due: "" },
    { ...base, due: "2026-02-01" },
  ];
  expect(forecast(items, 10000, null, today)).toMatchObject({
    free: 2500,
    daily: 2500,
    reserved: 1500,
    principal: 6000,
  });
  expect(forecast(items, 2000, null, today)).toMatchObject({
    free: -5500,
    daily: 0,
  });
  expect(forecast([{ ...goal, archived: true }], 10000, null, today).free).toBe(
    10000,
  );
});
test("A stale plan, cross-space account and invalid calendar date are rejected", () => {
  const paid = pay(base, 1);
  expect(() =>
    changePlans(
      { accounts: [account], plans: [paid] },
      {
        type: "plan",
        id: base.id,
        group: base.group,
        revision: 0,
        command: { op: "undo" },
      },
    ),
  ).toThrow(StaleEntry);
  expect(() =>
    readPlans([{ ...base, group: "personal" }], [account]),
  ).toThrow();
  expect(() =>
    readPlans([{ ...base, due: "2026-02-29" }], [account]),
  ).toThrow();
  expect(() => pay({ ...base, kind: "bill", funded: false }, 40)).toThrow();
});
