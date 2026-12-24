import { z } from "zod";
import { currencySchema } from "./currency";
import type { Account } from "./ledger";
import type { PlanChange } from "./planning";
import { StaleEntry } from "./shared";

export const setupSchema = z.object({
  type: z.literal("setup"),
  group: z.literal("personal"),
  accountId: z.string().min(1),
  currency: currencySchema,
  opening: z.int().min(-99999999999).max(99999999999),
  goal: z
    .object({
      id: z.uuid(),
      name: z.string().trim().min(1).max(48),
      amount: z.int().positive().max(99999999999),
    })
    .optional(),
});
export type Setup = z.infer<typeof setupSchema>;

// The account identity comes from the authenticated book. The opening
// balance is an account edit and must never create a transaction.
export function setupChanges(
  book: {
    accounts: Account[];
    entries: unknown[];
    plans: unknown[];
    budgets: unknown[];
  },
  input: Setup,
) {
  const { accountId, currency, opening, goal } = setupSchema.parse(input);
  const original = book.accounts[0];
  if (
    book.accounts.length !== 1 ||
    original.group !== "personal" ||
    original.id !== accountId ||
    original.opening !== 0 ||
    book.entries.length ||
    book.budgets.length ||
    book.plans.length
  )
    throw new StaleEntry();
  const account = {
    type: "account" as const,
    original,
    account: { ...original, currency, opening },
  };
  const plan: PlanChange | undefined = goal && {
    type: "plan",
    group: "personal",
    id: goal.id,
    revision: 0,
    command: {
      op: "create",
      kind: "goal",
      accountId,
      name: goal.name,
      amount: goal.amount,
      installment: 0,
      due: "",
      funded: false,
    },
  };
  return { account, plan };
}
