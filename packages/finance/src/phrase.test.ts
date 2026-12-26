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
test("Dictation keeps one amount exact and rejects multiple operations or partial numerals", () => {
  expect(parsePhrase("Такси двести пятьдесят.", "RUB")).toEqual({
    description: "Такси",
    amount: 25000,
  });
  expect(
    parsePhrase("Я потратила сто двадцать рублей пять копеек на кофе.", "RUB"),
  ).toEqual({ description: "кофе", amount: 12005 });
  expect(parsePhrase("Зарплата сорок две тысячи триста", "KZT")?.amount).toBe(
    4230000,
  );
  expect(parsePhrase("Кофе за 25 BYN", "BYN")).toEqual({
    description: "Кофе",
    amount: 2500,
  });
  for (const input of [
    "такси 15 тысяч",
    "кофе 250 и такси сто",
    "сто сто такси",
    "два три кофе",
    "десять копеек кофе",
    "зарплата один миллион",
    "кофе сто рублей 123 копейки",
    "вчера такси 300",
    "кофе двести долларов",
  ])
    expect(parsePhrase(input, "RUB")).toBeNull();
});
test("Named currencies never silently change the ledger currency", () => {
  const units = [
    ["белорусских рублей", "BYN"],
    ["гривен", "UAH"],
    ["сумов", "UZS"],
    ["сомов", "KGS"],
    ["сомони", "TJS"],
    ["драмов", "AMD"],
    ["леев", "MDL"],
    ["лари", "GEL"],
    ["азербайджанских манатов", "AZN"],
    ["туркменских манатов", "TMT"],
  ] as const;
  for (const [name, code] of units) {
    expect(parsePhrase("метро двадцать " + name, code)).toEqual({
      description: "метро",
      amount: 2000,
    });
    expect(parsePhrase("метро двадцать " + name, "RUB")).toBeNull();
  }
  expect(
    parsePhrase("кофе пять белорусских рублей десять копеек", "BYN")?.amount,
  ).toBe(510);
});
