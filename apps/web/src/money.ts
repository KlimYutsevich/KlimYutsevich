import { decimal, type Currency } from "@finlad/finance";

export function money(value: number, masked: boolean, currency: Currency) {
  if (masked) return "•••••";
  // Keep the full integer amount even at the edge of Number's safe range.
  const [whole, fraction] = decimal(Math.abs(value), currency).split(",");
  const amount =
    BigInt(whole).toLocaleString("ru-RU") +
    (Number(fraction) ? "," + fraction : "");
  return (
    (value < 0 ? "−" : "") +
    amount +
    "\u00a0" +
    (currency === "RUB" ? "₽" : currency)
  );
}
