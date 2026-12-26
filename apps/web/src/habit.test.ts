import { test, expect } from "vitest";
import { habit } from "./streak";

test("Only distinct personal days earn a streak. Keep yesterday until local midnight", () => {
  const now = new Date(2027, 0, 2, 2);
  const rows = [0, 0, -1, -2].map((day) => ({
    group: "personal" as const,
    time: +new Date(2027, 0, day, 23, 59),
  }));
  expect(
    habit(
      [
        ...rows,
        { group: "family", time: +now },
        { group: "personal", time: +now, to: "card" },
      ],
      now,
    ).streak,
  ).toBe(0);
  rows.push({ group: "personal", time: +new Date(2027, 0, 1) });
  expect(habit(rows, now)).toMatchObject({ streak: 4, today: false, next: 7 });
  rows.push({ group: "personal", time: +now });
  const result = habit(rows, now);
  expect(result.streak).toBe(5);
  expect(result.week.filter((d) => d.active)).toHaveLength(5);
  expect(habit([], now).earned).toBe(false);
});
