import type { Account, Currency } from "@finlad/finance";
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
    if (row.to || !ids.has(row.accountId)) return false;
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
    if (row.to || row.amount > 0 !== income) continue;
    values.set(
      row.category,
      (values.get(row.category) ?? 0) + Math.abs(row.amount),
    );
  }
  return Array.from(values, ([name, value]) => ({ name, value })).sort(
    (a, b) => b.value - a.value,
  );
}
