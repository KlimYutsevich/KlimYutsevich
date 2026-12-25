import { appearanceSchema, sameAppearance } from "./shared";
export { appearanceSchema, sameAppearance, type Appearance } from "./shared";
import { groupSchema, StaleEntry } from "./shared";
export { StaleEntry } from "./shared";
export * from "./planning";
export * from "./setup";
export * from "./shopping";
import { currencySchema } from "./currency";
export * from "./currency";
import { z } from "zod";

export const categories = {
  expense: ["Продукты", "Кафе", "Транспорт", "Дом", "Другое"],
  income: ["Зарплата", "Подарок", "Другое"],
};

export function summarize(
  opening: number,
  rows: ReadonlyArray<{ amount: number }>,
) {
  let income = 0,
    expense = 0;
  for (const { amount } of rows) {
    if (!Number.isSafeInteger(amount)) throw new RangeError();
    if (amount > 0) income += amount;
    else expense -= amount;
  }
  const balance = opening + income - expense;
  if (
    ![opening, income, expense, opening + income, balance].every(
      Number.isSafeInteger,
    )
  )
    throw new RangeError();
  return { income, expense, balance };
}

export const accountSchema = z.object({
  appearance: appearanceSchema.optional(),
  id: z.string().min(1),
  group: groupSchema,
  name: z.string().trim().min(1).max(32),
  kind: z.enum(["Карта", "Наличные", "Накопления", "Кошелёк"]),
  opening: z.int(),
  currency: currencySchema,
});
export type Account = z.infer<typeof accountSchema>;
export function primary(group: Group) {
  return "primary-" + group;
}

const labelSchema = z
  .object({
    name: z.string().trim().min(1).max(32),
    group: groupSchema,
    kind: z.enum(["expense", "income"]),
  })
  .refine(
    ({ name, kind }) =>
      ![...categories[kind], "Перевод"].some(
        (label) => label.toLowerCase() === name.toLowerCase(),
      ),
  );
export type Label = z.infer<typeof labelSchema>;
export const labelsSchema = z
  .array(labelSchema)
  .refine(
    (items) =>
      new Set(
        items.map((item) =>
          [item.group, item.kind, item.name.toLowerCase()].join(":"),
        ),
      ).size === items.length,
  );
export function categoryOptions(
  labels: Label[],
  group: Group,
  kind: Label["kind"],
) {
  return [
    ...categories[kind],
    ...labels
      .filter((item) => item.group === group && item.kind === kind)
      .map((item) => item.name),
  ];
}

const entrySchema = z
  .object({
    appearance: appearanceSchema.optional(),
    id: z.string().min(1).optional(),
    group: groupSchema,
    accountId: z.string().min(1).optional(),
    to: z.string().min(1).optional(),
    received: z.int().positive().optional(),
    amount: z.int().refine((value) => value !== 0),
    time: z.int().refine((time) => Number.isFinite(new Date(time).getTime())),
    category: z.string().min(1).max(32),
    note: z.string().trim().max(120).optional(),
  })
  .refine((row) =>
    row.to
      ? row.amount < 0 && row.to !== row.accountId && row.category === "Перевод"
      : row.category !== "Перевод" && row.received === undefined,
  );

export type Entry = z.infer<typeof entrySchema> & {
  id: string;
  accountId: string;
};
export type Group = z.infer<typeof groupSchema>;

function validateCategory(row: Entry, labels: Label[]) {
  if (
    !row.to &&
    !categoryOptions(
      labels,
      row.group,
      row.amount > 0 ? "income" : "expense",
    ).includes(row.category)
  )
    throw new Error("Unknown category");
}
const ledger = z.array(entrySchema);
export function readEntries(raw: string | null, labels: Label[] = []): Entry[] {
  // Legacy arrays have no IDs. Equal amounts and timestamps are valid.
  const entries = ledger.parse(JSON.parse(raw ?? "[]")).map((row, i) => ({
    ...row,
    accountId: row.accountId ?? primary(row.group),
    id: row.id ?? `legacy-${i}`,
  }));
  if (new Set(entries.map((row) => row.id)).size !== entries.length)
    throw new Error("Duplicate entry id");
  for (const entry of entries) validateCategory(entry, labels);
  return entries;
}

export type Change = (
  | { type: "add"; entry: Entry }
  | {
      type: "edit";
      original: Entry;
      fields: Pick<
        Entry,
        | "amount"
        | "category"
        | "accountId"
        | "to"
        | "note"
        | "received"
        | "appearance"
      >;
    }
  | { type: "delete"; original: Entry }
) & { newLabel?: Label };

export function changeEntries(
  entries: Entry[],
  change: Change,
  labels: Label[] = [],
): Entry[] {
  if (change.type === "add") {
    if (entries.some((row) => row.id === change.entry.id))
      throw new StaleEntry();
    entrySchema.parse(change.entry);
    validateCategory(change.entry, labels);
    return [change.entry, ...entries];
  }
  const old = change.original;
  const i = entries.findIndex((row) => row.id === old.id);
  const current = entries[i];
  if (
    !current ||
    current.group !== old.group ||
    current.note !== old.note ||
    !sameAppearance(current.appearance, old.appearance) ||
    current.time !== old.time ||
    current.accountId !== old.accountId ||
    current.to !== old.to ||
    current.received !== old.received ||
    current.amount !== old.amount ||
    current.category !== old.category
  )
    throw new StaleEntry();
  if (change.type === "delete")
    return entries.filter((row) => row.id !== old.id);
  const { amount, category, accountId, to } = change.fields;
  const next = { ...current, amount, category, accountId, to };
  if (change.fields.appearance) next.appearance = change.fields.appearance;
  else delete next.appearance;
  if (change.fields.note) next.note = change.fields.note;
  else delete next.note;
  if (!to) delete next.to;
  if (change.fields.received !== undefined)
    next.received = change.fields.received;
  else delete next.received;
  validateCategory(next, labels);
  entrySchema.parse(next);
  return entries.map((row) => (row.id === old.id ? next : row));
}

export const accountListSchema = z
  .array(accountSchema)
  .refine(
    (accounts) =>
      new Set(accounts.map((item) => item.id)).size === accounts.length &&
      new Set(
        accounts.map(
          (item) => item.group + ":" + item.name.toLocaleLowerCase("ru"),
        ),
      ).size === accounts.length,
  );

export type Posting = Pick<Entry, "accountId" | "amount" | "to" | "received">;
export function balances(
  accounts: Account[],
  postings: (Posting & { principal?: boolean })[],
) {
  // A transfer is one record with two legs. Never persist derived balances.
  const currencies = new Map(accounts.map((a) => [a.id, a.currency]));
  const totals = new Map(accounts.map((a) => [a.id, BigInt(a.opening)]));
  const activity: Posting[] = [];
  for (const row of postings) {
    const from = totals.get(row.accountId);
    if (from === undefined || !Number.isSafeInteger(row.amount))
      throw new Error("Invalid posting");
    totals.set(row.accountId, from + BigInt(row.amount));
    if (row.to === undefined) {
      if (row.received !== undefined) throw new Error("Missing destination");
      if (!row.principal) activity.push(row);
      continue;
    }
    const target = totals.get(row.to);
    if (target === undefined || row.accountId === row.to || row.amount >= 0)
      throw new Error("Invalid transfer");
    const exchange = currencies.get(row.accountId) !== currencies.get(row.to);
    if (
      exchange
        ? row.received === undefined ||
          !Number.isSafeInteger(row.received) ||
          row.received <= 0
        : row.received !== undefined
    )
      throw new Error("Invalid exchange");
    totals.set(row.to, target + BigInt(row.received ?? -row.amount));
  }
  const wallets = accounts.map((account) => ({
    ...account,
    balance: Number(totals.get(account.id)),
  }));
  if (wallets.some((a) => !Number.isSafeInteger(a.balance)))
    throw new RangeError();
  const statements = Array.from(new Set(currencies.values()), (currency) => {
    const balance = Number(
      wallets
        .filter((a) => a.currency === currency)
        .reduce((sum, a) => sum + BigInt(a.balance), 0n),
    );
    if (!Number.isSafeInteger(balance)) throw new RangeError();
    const { income, expense } = summarize(
      0,
      activity.filter((row) => currencies.get(row.accountId) === currency),
    );
    return { currency, balance, income, expense };
  });
  return { wallets, statements };
}

const budgetAmount = z.int().positive().max(99999999999);
export const budgetSchema = z.object({
  id: z.uuid(),
  group: groupSchema,
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  currency: currencySchema,
  // An empty category means all expenses. Expense categories are never empty.
  category: z.string().max(32),
  amount: budgetAmount,
});
export type Budget = z.infer<typeof budgetSchema>;
export const budgetChangeSchema = z.object({
  type: z.literal("budget"),
  budget: budgetSchema,
  previous: budgetAmount.nullable(),
  remove: z.boolean(),
});
export type BudgetChange = z.infer<typeof budgetChangeSchema>;

function budgetKey(b: Budget) {
  return [b.group, b.month, b.currency, b.category].join(":");
}

export function readBudgets(
  raw: unknown,
  accounts: Account[],
  labels: Label[],
) {
  const budgets = z.array(budgetSchema).parse(raw);
  const keys = new Set<string>();
  const ids = new Set<string>();
  const currencies = new Set(accounts.map((a) => a.group + ":" + a.currency));
  const categories = {
    personal: new Set(categoryOptions(labels, "personal", "expense")),
    family: new Set(categoryOptions(labels, "family", "expense")),
  };
  for (const b of budgets) {
    const key = budgetKey(b);
    const id = b.group + ":" + b.id;
    if (
      keys.has(key) ||
      ids.has(id) ||
      !currencies.has(b.group + ":" + b.currency) ||
      (b.category && !categories[b.group].has(b.category))
    )
      throw new RangeError();
    keys.add(key);
    ids.add(id);
  }
  return budgets;
}

export function changeBudgets(
  book: { budgets: Budget[]; accounts: Account[]; labels: Label[] },
  change: BudgetChange,
) {
  const { budget, previous, remove } = budgetChangeSchema.parse(change);
  const index = book.budgets.findIndex(
    (b) => b.group === budget.group && b.id === budget.id,
  );
  const current = book.budgets[index];
  if (previous === null) {
    if (remove) throw new RangeError();
    if (current || book.budgets.some((b) => budgetKey(b) === budgetKey(budget)))
      throw new StaleEntry();
  } else if (
    !current ||
    previous !== current.amount ||
    budgetKey(current) !== budgetKey(budget)
  ) {
    throw new StaleEntry();
  }
  const next = [...book.budgets];
  if (remove) next.splice(index, 1);
  else if (current) next[index] = budget;
  else next.push(budget);
  return readBudgets(next, book.accounts, book.labels);
}
export * from "./phrase";

export const currencyCorrectionSchema = z.object({
  from: currencySchema,
  count: z.int().nonnegative(),
});
export type CurrencyCorrection = z.infer<typeof currencyCorrectionSchema>;

type CurrencyBook = {
  accounts: Account[];
  entries: Entry[];
  plans: { accountId: string }[];
  budgets: Budget[];
};

export function currencyEdit(book: CurrencyBook, account: Account) {
  const { id, group, currency } = account;
  const rows = book.entries.filter(
    (row) => row.accountId === id || row.to === id,
  );
  const transfers = rows.some((row) => !!row.to);
  const plans = book.plans.some((plan) => plan.accountId === id);
  const lastForBudget =
    !book.accounts.some(
      (a) => a.id !== id && a.group === group && a.currency === currency,
    ) && book.budgets.some((b) => b.group === group && b.currency === currency);
  const reason: "transfer" | "plan" | "budget" | null = transfers
    ? "transfer"
    : plans
      ? "plan"
      : lastForBudget
        ? "budget"
        : null;
  return {
    reason,
    count: rows.length,
    confirm: !!account.opening || rows.length > 0,
  };
}

// A correction changes the unit, never the number. Both channels check the
// current ledger inside the write lock, even when the form was opened earlier.
export function checkCurrencyEdit(
  book: CurrencyBook,
  current: Account,
  next: Account,
  correction?: CurrencyCorrection,
) {
  if (current.currency === next.currency) return;
  const { reason, count, confirm } = currencyEdit(book, current);
  if (
    reason ||
    (confirm &&
      (correction?.from !== current.currency || correction.count !== count))
  )
    throw new RangeError("Invalid currency correction");
}

export * from "./review";
