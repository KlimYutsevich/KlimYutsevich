import { createHmac, randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import { telegramId } from "./auth";

const key = randomBytes(32).toString("hex");
const now = 1800000000;
function signed(
  date: number,
  user = JSON.stringify({ id: 42, first_name: "Иван + И" }),
) {
  const body = "auth_date=" + date + "\nquery_id=abc\nuser=" + user;
  const secret = createHmac("sha256", Buffer.from("WebAppData"))
    .update(key)
    .digest();
  const hash = createHmac("sha256", secret).update(body).digest("hex");
  return new URLSearchParams({
    user,
    query_id: "abc",
    auth_date: String(date),
    hash,
  }).toString();
}
test("Проверяет подписанные поля после декодирования и сортировки", () => {
  expect(telegramId(signed(now), key, now)).toBe("42");
});
test("Отклоняет подмену, повтор поля и чужой ключ", () => {
  const data = signed(now);
  for (const value of [
    data.replace("abc", "xyz"),
    data + "&query_id=abc",
    undefined,
    "hash=FF",
  ])
    expect(() => telegramId(value, key, now)).toThrow();
  expect(() => telegramId(data, key + "x", now)).toThrow();
});
test("Отклоняет просроченные данные, время из будущего и отсутствующего пользователя", () => {
  for (const data of [signed(now - 301), signed(now + 31), signed(now, "{}")])
    expect(() => telegramId(data, key, now)).toThrow();
});
