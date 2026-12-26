import { spokenWords } from "./spoken";
import { z } from "zod";
import { currencySchema, parseAmount, type Currency } from "./currency";

export const suggestionSchema = z.enum([
  "groceries",
  "cafe",
  "transport",
  "home",
  "expense",
  "salary",
  "gift",
  "income",
  "unknown",
]);
export type Suggestion = z.infer<typeof suggestionSchema>;
export const suggestionFields = {
  groceries: ["expense", "Продукты"],
  cafe: ["expense", "Кафе"],
  transport: ["expense", "Транспорт"],
  home: ["expense", "Дом"],
  expense: ["expense", "Другое"],
  salary: ["income", "Зарплата"],
  gift: ["income", "Подарок"],
  income: ["income", "Другое"],
} as const;

// Only this value is eligible to leave the app with explicit consent.
export const descriptionSchema = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[\p{L} -]+$/u);

const rules: [Suggestion, RegExp][] = [
  ["groceries", /^(продукт|магазин|супермаркет|хлеб|молок|фрукт|овощ)/u],
  ["cafe", /^(кафе|кофе|латте|капучино|ресторан|обед|ужин|завтрак|пицц)/u],
  ["transport", /^(такси|метро|бензин|автобус|проезд|транспорт|парковк)/u],
  ["home", /^(дом|аренд|квартир|ремонт|коммунал|жкх|электричеств)/u],
  ["salary", /^(зарплат|аванс|преми)/u],
];
export function localSuggestion(description: string): Suggestion {
  const words = description.toLowerCase().split(/\s+/);
  const hits = rules.filter(([, test]) => words.some((w) => test.test(w)));
  return hits.length === 1 ? hits[0][0] : "unknown";
}

const symbols: Record<string, Currency> = {
  "₽": "RUB",
  $: "USD",
  "€": "EUR",
  "₸": "KZT",
  "₴": "UAH",
  "₾": "GEL",
  "₼": "AZN",
  "֏": "AMD",
};
const unitNames: [RegExp, Currency][] = [
  [/^руб(ль|ли|лей|ля)?$/iu, "RUB"],
  [/^доллар(а|ов)?$/iu, "USD"],
  [/^евро$/iu, "EUR"],
  [/^тенге$/iu, "KZT"],
  [/^сом(а|ов)?$/iu, "KGS"],
  [/^сум(а|ов)?$/iu, "UZS"],
  [/^сомони$/iu, "TJS"],
  [/^грив(на|ны|ен|ну)$/iu, "UAH"],
  [/^драм(а|ов)?$/iu, "AMD"],
  [/^ле(й|я|ев)$/iu, "MDL"],
  [/^лари$/iu, "GEL"],
];
export function parsePhrase(raw: string, currency: Currency) {
  const words = spokenWords(raw);
  if (!words) return null;
  const numbers = words.match(/\d+(?:[.,]\d+)?/g);
  if (
    numbers?.length !== 1 ||
    /[-+.,]\s*\d|\d\s*(тыс|миллион|млн|[кk](?!\p{L}))/iu.test(
      words.replace(numbers[0], "0"),
    )
  )
    return null;
  const amount = parseAmount(numbers[0], currency);
  if (!amount) return null;
  let mismatch = false;
  const description = words
    .replace(numbers[0], " ")
    .replace(/\p{L}+|[₽$€₸₴₾₼֏]/gu, (word) => {
      const code = currencySchema.safeParse(word.toUpperCase());
      const unit = code.success
        ? code.data
        : (symbols[word] ?? unitNames.find(([rule]) => rule.test(word))?.[1]);
      if (/^манат(а|ов)?$/iu.test(word)) {
        if (currency !== "AZN" && currency !== "TMT") mismatch = true;
        return " ";
      }
      if (!unit) return word;
      if (unit !== currency) mismatch = true;
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /^(?:я )?(?:потратил(?:а)?|заплатил(?:а)?|купил(?:а)?) (?:на |за )?/iu,
      "",
    )
    .replace(/^на /iu, "")
    .replace(/ (?:за|на)$/iu, "")
    .trim();
  if (
    mismatch ||
    !descriptionSchema.safeParse(description).success ||
    /перевод|долг|взаймы|кредит|(?:^| )(?:вчера|завтра|позавчера|послезавтра)(?: |$)/iu.test(
      description,
    )
  )
    return null;
  return { description, amount };
}
