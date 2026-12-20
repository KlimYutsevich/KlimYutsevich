import { z } from "zod";

export const categories = {
  expense: ["Продукты", "Кафе", "Транспорт", "Дом", "Другое"],
  income: ["Зарплата", "Подарок", "Другое"],
};

export function parseAmount(input: string) {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  return (
    Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0")) || null
  );
}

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

const entrySchema = z
  .object({
    id: z.string().min(1).optional(),
    group: z.enum(["personal", "family"]),
    amount: z.int().refine((value) => value !== 0),
    time: z.int().refine((time) => Number.isFinite(new Date(time).getTime())),
    category: z.string(),
  })
  .refine((row) =>
    categories[row.amount > 0 ? "income" : "expense"].includes(row.category),
  );

export type Entry = z.infer<typeof entrySchema> & { id: string };
export type Group = Entry["group"];

const ledger = z.array(entrySchema);
export function readEntries(raw: string | null): Entry[] {
  // Legacy arrays have no IDs. Equal amounts and timestamps are valid.
  const entries = ledger.parse(JSON.parse(raw ?? "[]")).map((row, i) => ({
    ...row,
    id: row.id ?? `legacy-${i}`,
  }));
  if (new Set(entries.map((row) => row.id)).size !== entries.length)
    throw new Error("Duplicate entry id");
  return entries;
}

export type Change =
  | { type: "add"; entry: Entry }
  | {
      type: "edit";
      original: Entry;
      fields: Pick<Entry, "amount" | "category">;
    }
  | { type: "delete"; original: Entry };

export class StaleEntry extends Error {}

export function changeEntries(entries: Entry[], change: Change): Entry[] {
  if (change.type === "add") {
    if (entries.some((row) => row.id === change.entry.id))
      throw new StaleEntry();
    entrySchema.parse(change.entry);
    return [change.entry, ...entries];
  }
  const old = change.original;
  const i = entries.findIndex((row) => row.id === old.id);
  const current = entries[i];
  if (
    !current ||
    current.group !== old.group ||
    current.time !== old.time ||
    current.amount !== old.amount ||
    current.category !== old.category
  )
    throw new StaleEntry();
  if (change.type === "delete")
    return entries.filter((row) => row.id !== old.id);
  const { amount, category } = change.fields;
  const next = { ...current, amount, category };
  entrySchema.parse(next);
  return entries.map((row) => (row.id === old.id ? next : row));
}
