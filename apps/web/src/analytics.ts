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
