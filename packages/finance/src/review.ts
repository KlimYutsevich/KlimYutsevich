import { z } from "zod";

// No amounts, user labels, IDs or free-form input cross the provider boundary.
export const profileSchema = z
  .object({
    income: z.enum(["missing", "deficit", "covered"]),
    concentration: z.enum(["half", "spread"]),
    limit: z.enum(["none", "within", "exceeded"]),
  })
  .strict();
export type MonthProfile = z.infer<typeof profileSchema>;
export const focusSchema = z.enum(["income", "category", "limit"]);
export type ReviewFocus = z.infer<typeof focusSchema>;
export type ReviewMonth = (profile: MonthProfile) => Promise<ReviewFocus>;
export function monthProfile(
  income: number,
  expense: number,
  largest: number,
  limit?: number,
): MonthProfile {
  return {
    income: income === 0 ? "missing" : expense > income ? "deficit" : "covered",
    concentration: largest >= Math.ceil(expense / 2) ? "half" : "spread",
    limit:
      limit === undefined ? "none" : expense > limit ? "exceeded" : "within",
  };
}
