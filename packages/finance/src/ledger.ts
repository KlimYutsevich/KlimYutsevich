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
    group: z.enum(["personal", "family"]),
    amount: z.int().refine((value) => value !== 0),
    time: z.int().refine((time) => Number.isFinite(new Date(time).getTime())),
    category: z.string(),
  })
  .refine((row) =>
    categories[row.amount > 0 ? "income" : "expense"].includes(row.category),
  );

export type Entry = z.infer<typeof entrySchema>;
export type Group = Entry["group"];

const ledger = z.array(entrySchema);
export function readEntries(raw: string | null): Entry[] {
  return ledger.parse(JSON.parse(raw ?? "[]"));
}
