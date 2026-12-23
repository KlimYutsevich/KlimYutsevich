import { z } from "zod";
import type { Account, Entry, Group } from "./ledger";
import { StaleEntry, groupSchema, appearanceSchema } from "./shared";

const amount = z.int().positive().max(99999999999);
const optionalAmount = z.int().min(0).max(99999999999);
const time = z.int().nonnegative().max(8640000000000000);
const amountPaid = z.object({ amount, interest: optionalAmount });
const details = z.object({
  appearance: appearanceSchema.optional(),
  accountId: z.string().min(1),
  kind: z.enum(["lend", "borrow", "credit", "goal", "bill"]),
  name: z.string().trim().min(1).max(48),
  amount,
  installment: optionalAmount,
  due: z.union([
    z.literal(""),
    z.iso.date().refine((d) => d >= "1900-01-01" && d <= "9998-12-31"),
  ]),
  funded: z.boolean(),
});
const planSchema = details.extend({
  id: z.uuid(),
  group: groupSchema,
  created: time,
  revision: z.int().nonnegative(),
  archived: z.boolean(),
  payments: z.array(amountPaid.extend({ time })),
});
export type PlanItem = z.infer<typeof planSchema>;
export const planChangeSchema = z.object({
  type: z.literal("plan"),
  group: groupSchema,
  id: z.uuid(),
  revision: z.int().nonnegative(),
  command: z.discriminatedUnion("op", [
    details.extend({ op: z.literal("create") }),
    amountPaid.extend({ op: z.literal("pay") }),
    z.object({ op: z.literal("undo") }),
    z.object({ op: z.literal("archive") }),
    z.object({ op: z.literal("delete") }),
  ]),
});
export type PlanChange = z.infer<typeof planChangeSchema>;

export function remaining(item: PlanItem) {
  if (item.kind === "bill") return item.amount;
  return item.payments.reduce(
    (sum, p) => sum - (p.amount - p.interest),
    item.amount,
  );
}

export function finished(item: PlanItem) {
  return item.archived || (item.kind !== "goal" && remaining(item) === 0);
}

export function unreserved(
  plans: PlanItem[],
  wallet: Account & { balance: number },
) {
  return plans.reduce(
    (sum, p) =>
      p.kind === "goal" &&
      !p.archived &&
      p.group === wallet.group &&
      p.accountId === wallet.id
        ? safe(sum - (p.amount - remaining(p)))
        : sum,
    wallet.balance,
  );
}

export function checkReservation(
  change: PlanChange,
  plans: PlanItem[],
  wallets: (Account & { balance: number })[],
) {
  if (change.command.op !== "pay") return;
  const item = plans.find(
    (p) => p.group === change.group && p.id === change.id,
  );
  if (
    item?.kind === "goal" &&
    unreserved(
      plans,
      wallets.find((w) => w.id === item.accountId && w.group === item.group)!,
    ) < 0
  )
    throw new RangeError();
}

export function readPlans(
  raw: unknown,
  accounts: Pick<Account, "id" | "group">[],
) {
  const plans = z.array(planSchema).parse(raw);
  const seen = new Set<string>();
  for (const p of plans) {
    const key = p.group + ":" + p.id;
    if (
      seen.has(key) ||
      !accounts.some((a) => a.id === p.accountId && a.group === p.group)
    )
      throw new RangeError();
    seen.add(key);
    if (
      (p.kind === "credit") !== p.installment > 0 ||
      ((p.kind === "credit" || p.kind === "bill") && !p.due) ||
      (p.funded && p.kind !== "borrow" && p.kind !== "lend") ||
      (p.archived && p.kind !== "goal" && p.kind !== "bill") ||
      remaining(p) < 0 ||
      p.payments.some(
        (row) =>
          row.interest >= row.amount ||
          (row.interest && p.kind !== "credit") ||
          (p.kind === "bill" && row.amount !== p.amount),
      )
    )
      throw new RangeError();
  }
  return plans;
}

// Only the server (or the local demo) assigns time, revision and payment history.
export function changePlans(
  book: { plans: PlanItem[]; accounts: Account[] },
  change: PlanChange,
  now = Date.now(),
) {
  const { group, id, revision, command } = planChangeSchema.parse(change);
  const plans = [...book.plans];
  const index = plans.findIndex((p) => p.group === group && p.id === id);
  const old = plans[index];
  if (command.op === "create") {
    if (old || revision !== 0) throw new StaleEntry();
    plans.unshift(
      planSchema.parse({
        ...command,
        group,
        id,
        revision,
        created: now,
        archived: false,
        payments: [],
      }),
    );
  } else {
    if (!old || old.revision !== revision) throw new StaleEntry();
    const item = { ...old, revision: revision + 1 };
    plans[index] = item;
    switch (command.op) {
      case "pay":
        if (finished(old)) throw new RangeError();
        item.payments = [
          ...old.payments,
          { amount: command.amount, interest: command.interest, time: now },
        ];
        break;
      case "undo":
        if (!old.payments.length || old.archived) throw new RangeError();
        item.payments = old.payments.slice(0, -1);
        break;
      case "archive":
        if (old.archived) throw new RangeError();
        item.archived = true;
        break;
      case "delete":
        if (old.payments.length) throw new RangeError();
        plans.splice(index, 1);
        break;
    }
  }
  return readPlans(plans, book.accounts);
}

export type PlanRow = Entry & { planId: string; principal: boolean };

// Principal changes cash only. Only interest and paid subscriptions are expenses.
export function planRows(plans: PlanItem[], group: Group) {
  const rows: PlanRow[] = [];
  for (const item of plans) {
    if (item.group !== group || item.kind === "goal") continue;
    const sign = item.kind === "lend" ? -1 : 1;
    function post(
      key: string,
      time: number,
      category: string,
      amount: number,
      principal: boolean,
    ) {
      rows.push({
        id: "plan-" + item.id + "-" + key,
        group,
        planId: item.id,
        accountId: item.accountId,
        time,
        category,
        amount,
        principal,
        note: item.name,
        appearance: item.appearance,
      });
    }
    if (item.funded)
      post(
        "start",
        item.created,
        sign === 1 ? "Взял в долг" : "Дал в долг",
        sign * item.amount,
        true,
      );
    item.payments.forEach((p, i) => {
      if (item.kind === "bill")
        post(String(i), p.time, "Подписки", -p.amount, false);
      else {
        post(
          String(i),
          p.time,
          item.kind === "credit" ? "Погашение кредита" : "Возврат долга",
          -sign * (p.amount - p.interest),
          true,
        );
        if (p.interest) post("fee" + i, p.time, "Проценты", -p.interest, false);
      }
    });
  }
  return rows;
}

// Local civil dates avoid a UTC shift on devices east of Greenwich.
export function dayKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function nextDue(p: PlanItem) {
  if (!p.due || (p.kind !== "bill" && p.kind !== "credit")) return p.due;
  // Always derive from the original date so 31 Jan -> 28 Feb -> 31 Mar.
  const [year, month, day] = p.due.split("-").map(Number);
  const last = new Date(year, month + p.payments.length, 0);
  last.setDate(Math.min(day, last.getDate()));
  return dayKey(last);
}

function safe(n: number) {
  if (!Number.isSafeInteger(n)) throw new RangeError();
  return n;
}

// The input is scoped to one workspace and currency. No speculative income.
export function forecast(
  items: PlanItem[],
  balance: number,
  limitLeft: number | null,
  today: Date,
) {
  let reserved = 0,
    bills = 0,
    principal = 0;
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  for (const item of items) {
    if (finished(item) || item.kind === "lend") continue;
    if (item.kind === "goal") {
      reserved = safe(reserved + (item.amount - remaining(item)));
      continue;
    }
    const due = nextDue(item);
    if (!due || due > dayKey(end)) continue;
    const [year, month] = due.split("-").map(Number);
    const periods =
      (end.getFullYear() - year) * 12 + end.getMonth() + 2 - month;
    if (item.kind === "bill") bills = safe(bills + item.amount * periods);
    else if (item.kind === "credit")
      principal = safe(
        principal + Math.min(remaining(item), item.installment * periods),
      );
    else principal = safe(principal + remaining(item));
  }
  const cash = safe(balance - reserved - bills - principal);
  const free =
    limitLeft === null ? cash : Math.min(cash, safe(limitLeft - bills));
  const days = end.getDate() - today.getDate() + 1;
  return {
    reserved,
    bills,
    principal,
    cash,
    free,
    days,
    daily: Math.floor(Math.max(0, free) / days),
  };
}
