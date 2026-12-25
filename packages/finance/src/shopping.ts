import { z } from "zod";
import { groupSchema, StaleEntry } from "./shared";

export const shoppingLimit = 150;
const name = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (text) => !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text),
  )
  .transform((text) => text.replace(/\s+/gu, " "));
const item = z.object({ id: z.uuid(), name, done: z.boolean() });
export type ShoppingItem = z.infer<typeof item>;
const uniqueIds = (ids: string[]) => new Set(ids).size === ids.length;
export const shoppingSchema = z
  .array(item)
  .max(shoppingLimit)
  .refine((list) => uniqueIds(list.map((i) => i.id)));
export const shoppingChangeSchema = z.object({
  type: z.literal("shopping"),
  group: groupSchema,
  command: z.discriminatedUnion("op", [
    z.object({ op: z.literal("add"), id: z.uuid(), name }),
    z.object({ op: z.literal("set"), id: z.uuid(), done: z.boolean() }),
    z.object({ op: z.literal("remove"), id: z.uuid(), done: z.boolean() }),
    z.object({
      op: z.literal("clear"),
      ids: z.array(z.uuid()).min(1).max(shoppingLimit).refine(uniqueIds),
    }),
  ]),
});
export type ShoppingChange = z.infer<typeof shoppingChangeSchema>;
export type ShoppingCommand = ShoppingChange["command"];
export function shoppingKey(text: string) {
  return text.trim().replace(/\s+/gu, " ").toLocaleLowerCase("ru");
}

// Apply commands to the latest locked list. Setting a desired state is
// idempotent. Clearing can only remove the checked IDs the user confirmed.
export function changeShopping(
  items: ShoppingItem[],
  command: ShoppingCommand,
): ShoppingItem[] {
  if (command.op === "add") {
    if (
      items.length >= shoppingLimit ||
      items.some(
        (i) =>
          i.id === command.id ||
          shoppingKey(i.name) === shoppingKey(command.name),
      )
    )
      throw new StaleEntry();
    return shoppingSchema.parse([
      ...items,
      { id: command.id, name: command.name, done: false },
    ]);
  }
  if (command.op === "clear") {
    const selected = new Set(command.ids);
    if (
      !selected.size ||
      items.filter((i) => i.done && selected.has(i.id)).length !== selected.size
    )
      throw new StaleEntry();
    return items.filter((i) => !selected.has(i.id));
  }
  const current = items.find((i) => i.id === command.id);
  if (!current) throw new StaleEntry();
  if (command.op === "remove") {
    if (current.done !== command.done) throw new StaleEntry();
    return items.filter((i) => i.id !== current.id);
  }
  return items.map((i) =>
    i.id === current.id ? { ...i, done: command.done } : i,
  );
}
