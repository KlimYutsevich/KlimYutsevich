import { forecast, type PlanItem } from "@finlad/finance";
import type { Account, Currency, Budget, Group } from "@finlad/finance";
import type { overview } from "./demo";
export type Rows = ReturnType<typeof overview>["rows"];
export type Period = "all" | "month" | "year";

export function activity(
  rows: Rows,
  wallets: Account[],
  currency: Currency,
  period: Period,
  date: Date,
) {
  const ids = new Set(
    wallets.filter((a) => a.currency === currency).map((a) => a.id),
  );
  return rows.filter((row) => {
    if (
      ("principal" in row && row.principal) ||
      row.to ||
      !ids.has(row.accountId)
    )
      return false;
    if (period === "all") return true;
    if (row.time === null) return false;
    const created = new Date(row.time);
    return (
      created.getFullYear() === date.getFullYear() &&
      (period === "year" || created.getMonth() === date.getMonth())
    );
  });
}

export function split(rows: Rows, income: boolean) {
  const values = new Map<string, number>();
  for (const row of rows) {
    if (
      ("principal" in row && row.principal) ||
      row.to ||
      row.amount > 0 !== income
    )
      continue;
    values.set(
      row.category,
      (values.get(row.category) ?? 0) + Math.abs(row.amount),
    );
  }
  return Array.from(values, ([name, value]) => ({ name, value })).sort(
    (a, b) => b.value - a.value,
  );
}

export function monthKey(date: Date) {
  // Same local calendar as activity(), including around midnight on the first.
  return (
    String(date.getFullYear()).padStart(4, "0") +
    "-" +
    String(date.getMonth() + 1).padStart(2, "0")
  );
}

export function budgetProgress(
  budgets: Budget[],
  group: Group,
  currency: Currency,
  date: Date,
  monthRows: Rows,
) {
  const month = monthKey(date);
  const limits = budgets.filter(
    (b) => b.group === group && b.currency === currency && b.month === month,
  );
  if (!limits.length) return [];
  const spentByCategory = monthlySpending(monthRows);
  return limits
    .map((budget) => {
      const spent = spentByCategory.get(budget.category) ?? 0;
      return { budget, spent, left: budget.amount - spent };
    })
    .sort((a, b) => a.budget.category.localeCompare(b.budget.category, "ru"));
}

export function monthlySpending(monthRows: Rows) {
  const values = new Map<string, number>();
  for (const row of monthRows) {
    if (("principal" in row && row.principal) || row.to || row.amount >= 0)
      continue;
    values.set(row.category, (values.get(row.category) ?? 0) - row.amount);
    values.set("", (values.get("") ?? 0) - row.amount);
  }
  return values;
}

// Input is the currency- and space-filtered activity, in the same local calendar.
export function cashFlow(rows: Rows, period: Period, date: Date) {
  const year = date.getFullYear(),
    month = date.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const weekly = period === "month";
  const length = weekly ? Math.ceil(days / 7) : period === "year" ? 12 : 6;
  const start = period === "year" ? 0 : weekly ? month : month - 5;
  const buckets = Array.from({ length }, (_, i) => {
    const from = new Date(
      year,
      weekly ? month : start + i,
      weekly ? i * 7 + 1 : 1,
    );
    const range = i * 7 + 1 + "–" + Math.min(days, i * 7 + 7);
    const title = weekly
      ? range +
        " " +
        from
          .toLocaleDateString("ru", { month: "short", day: "numeric" })
          .replace(/^\d+\s*/, "")
      : from.toLocaleDateString("ru", { month: "long", year: "numeric" });
    const label = weekly
      ? range
      : from
          .toLocaleDateString("ru", { month: "short" })
          .slice(0, period === "year" ? 1 : 3);
    return { title, label, rows: [] as Rows, income: 0, expense: 0 };
  });
  for (const row of rows) {
    if (row.time === null || row.to || ("principal" in row && row.principal))
      continue;
    const day = new Date(row.time);
    const offset = (day.getFullYear() - year) * 12 + day.getMonth() - start;
    if (weekly && offset !== 0) continue;
    const bucket =
      buckets[weekly ? Math.floor((day.getDate() - 1) / 7) : offset];
    if (!bucket) continue;
    bucket.rows.push(row);
    if (row.amount > 0) bucket.income += row.amount;
    else bucket.expense -= row.amount;
  }
  return buckets;
}

// Both the home card and the breakdown must use the same currency, month,
// workspace and reservations, even when account IDs overlap between spaces.
export function monthlyPlan(
  wallets: (Account & { balance: number })[],
  plans: PlanItem[],
  budgets: Budget[],
  group: Group,
  currency: Currency,
  balance: number,
  today: Date,
  monthRows: Rows,
) {
  const accounts = wallets.filter(
    (w) => w.group === group && w.currency === currency,
  );
  const ids = new Set(accounts.map((a) => a.id));
  const items = plans.filter((p) => p.group === group && ids.has(p.accountId));
  const limitLeft =
    budgetProgress(budgets, group, currency, today, monthRows).find(
      (item) => !item.budget.category,
    )?.left ?? null;
  return {
    accounts,
    items,
    limitLeft,
    totals: forecast(items, balance, limitLeft, today),
  };
}
