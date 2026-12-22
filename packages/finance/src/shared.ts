import { z } from "zod";

export const groupSchema = z.enum(["personal", "family"]);
export class StaleEntry extends Error {}

export const appearanceSchema = z
  .object({
    icon: z.enum([
      "auto",
      "card",
      "bag",
      "coffee",
      "home",
      "car",
      "plane",
      "gift",
      "heart",
      "pig",
      "wallet",
      "game",
      "book",
    ]),
    color: z.enum(["blue", "mint", "violet", "orange", "rose", "slate"]),
  })
  .strict();
export type Appearance = z.infer<typeof appearanceSchema>;
export function sameAppearance(a?: Appearance, b?: Appearance) {
  return a?.icon === b?.icon && a?.color === b?.color;
}
