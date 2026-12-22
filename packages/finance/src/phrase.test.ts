import { test, expect } from "vitest";
import { parsePhrase, localSuggestion } from "./phrase";

test("One exact amount and matching currency are required", () => {
  expect(parsePhrase("Такси 1200,07 ₽", "RUB")).toEqual({
    description: "Такси",
    amount: 120007,
  });
  expect(parsePhrase("USD 40.1 кофе", "USD")).toEqual({
    description: "кофе",
    amount: 4010,
  });
  for (const s of [
    "кофе 10 и такси 300",
    "кредит 10",
    "200",
    "зарплата 50к",
    "кофе 2 USD",
    "490 тенге обед",
    "такси 3.005",
    "обед 0",
    "кофе -550",
    "кофе 300 или 500",
    "карта 3030 магазин 400",
  ])
    expect(parsePhrase(s, "RUB")).toBeNull();
});
test("Local draft suggests only a single unambiguous category", () => {
  expect(localSuggestion("Капучино")).toBe("cafe");
  expect(localSuggestion("зарплата")).toBe("salary");
  expect(localSuggestion("кофе и такси")).toBe("unknown");
});
