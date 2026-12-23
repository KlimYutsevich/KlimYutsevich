import { test, expect } from "vitest";
import { limiter } from "./protection";
test("Buckets isolate clients, have a hard bound and recover after their window", () => {
  const allow = limiter(2);
  expect(allow("one", 1, 0)).toBe(true);
  expect(allow("one", 1, 1)).toBe(false);
  expect(allow("two", 1, 1)).toBe(true);
  expect(allow("three", 1, 2)).toBe(false);
  expect(allow("three", 1, 60000)).toBe(true);
  expect(allow("two", 1, 60001)).toBe(true);
});
