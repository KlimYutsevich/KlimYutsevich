import { z } from "zod";

// The supported ISO 4217 currencies all use two decimal places.
export const currencySchema = z.enum([
  "RUB",
  "BYN",
  "KZT",
  "UZS",
  "KGS",
  "AMD",
  "AZN",
  "TJS",
  "MDL",
  "TMT",
  "UAH",
  "GEL",
  "USD",
  "EUR",
]);
export type Currency = z.infer<typeof currencySchema>;
export const scale: Record<Currency, number> = {
  RUB: 2,
  BYN: 2,
  KZT: 2,
  UZS: 2,
  KGS: 2,
  AMD: 2,
  AZN: 2,
  TJS: 2,
  MDL: 2,
  TMT: 2,
  UAH: 2,
  GEL: 2,
  USD: 2,
  EUR: 2,
};

export function parseAmount(input: string, currency: Currency = "RUB") {
  const digits = scale[currency];
  const match =
    /^(\d{1,9}|\d{1,3}(?:[ \u00a0\u202f]\d{3}){1,2})(?:[.,](\d{1,2}))?$/.exec(
      input.trim(),
    );
  if (!match || (match[2]?.length ?? 0) > digits) return null;
  return (
    Number(match[1].replace(/\s/g, "")) * 10 ** digits +
      Number((match[2] ?? "").padEnd(digits, "0")) || null
  );
}

export function parseOpening(input: string, currency: Currency) {
  const value = input.trim().replace(/^−/, "-");
  if (/^-?0{1,9}([.,]0{1,2})?$/.test(value)) return 0;
  const amount = parseAmount(value.replace(/^-/, ""), currency);
  if (amount === null || /^-\s/.test(value)) return null;
  return value.startsWith("-") ? -amount : amount;
}

export function decimal(value: number, currency: Currency) {
  if (!Number.isSafeInteger(value)) throw new RangeError();
  const digits = scale[currency];
  const raw = Math.abs(value)
    .toString()
    .padStart(digits + 1, "0");
  return (
    (value < 0 ? "-" : "") + raw.slice(0, -digits) + "," + raw.slice(-digits)
  );
}

// The displayed quote is rounded only here. Never use it to reconstruct either posting.
export function quote(
  spent: number,
  source: Currency,
  received: number,
  target: Currency,
) {
  if (
    !Number.isSafeInteger(spent) ||
    !Number.isSafeInteger(received) ||
    spent <= 0 ||
    received <= 0
  )
    throw new RangeError();
  const denominator = BigInt(spent) * 10n ** BigInt(scale[target]);
  const numerator = BigInt(received) * 10n ** BigInt(scale[source]);
  const ratio = (numerator * 100000000n + denominator / 2n) / denominator;
  const value =
    ratio === 0n
      ? "< 0,00000001"
      : "≈ " +
        (ratio / 100000000n).toString() +
        ("," + (ratio % 100000000n).toString().padStart(8, "0")).replace(
          /,?0+$/,
          "",
        );
  return "1 " + source + " " + value + " " + target;
}
