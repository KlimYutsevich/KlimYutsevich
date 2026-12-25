import { expect, test } from "vitest";
import {
  changeShopping,
  shoppingChangeSchema,
  shoppingSchema,
  shoppingLimit,
} from "./shopping";
import { StaleEntry } from "./shared";

test("Shopping actions are scoped to one item and never clear someone else's check", () => {
  const milk = crypto.randomUUID(),
    bread = crypto.randomUUID();
  let items = changeShopping([], {
    op: "add",
    id: milk,
    name: " Молоко   1 л ",
  });
  expect(items[0].name).toBe("Молоко 1 л");
  expect(() =>
    changeShopping(items, { op: "add", id: bread, name: "молоко 1 л" }),
  ).toThrow(StaleEntry);
  items = changeShopping(items, { op: "add", id: bread, name: "Хлеб" });
  items = changeShopping(items, { op: "set", id: milk, done: true });
  expect(changeShopping(items, { op: "set", id: milk, done: true })).toEqual(
    items,
  );
  expect(() =>
    changeShopping(items, { op: "remove", id: milk, done: false }),
  ).toThrow(StaleEntry);
  expect(() =>
    changeShopping(items, { op: "clear", ids: [milk, bread] }),
  ).toThrow(StaleEntry);
  items = changeShopping(items, { op: "set", id: bread, done: true });
  expect(changeShopping(items, { op: "clear", ids: [milk] })).toEqual([
    items[1],
  ]);
  expect(() =>
    changeShopping([], { op: "set", id: bread, done: false }),
  ).toThrow(StaleEntry);
});
test("Shopping input is bounded and rejects malformed data", () => {
  const id = crypto.randomUUID();
  for (const name of ["   ", "a".repeat(81), "a\nB", "a\u202eB"])
    expect(
      shoppingChangeSchema.safeParse({
        type: "shopping",
        group: "family",
        command: { op: "add", name, id },
      }).success,
    ).toBe(false);
  const items = Array.from({ length: shoppingLimit }, (_, n) => ({
    id: crypto.randomUUID(),
    name: String(n),
    done: false,
  }));
  expect(() => changeShopping(items, { op: "add", id, name: "Хлеб" })).toThrow(
    StaleEntry,
  );
  expect(() => shoppingSchema.parse([items[0], items[0]])).toThrow();
});
