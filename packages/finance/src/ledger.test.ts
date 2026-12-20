import { test, assert } from "vitest";
import { parseAmount, readEntries, summarize } from "./ledger";

test("Десятичные суммы переводятся в целые копейки", () => {
  assert.equal(parseAmount("0,01"), 1);
  assert.equal(parseAmount("1.1"), 110);
  assert.equal(parseAmount(" 100 "), 10000);
  assert.equal(parseAmount("999999999,99"), 99999999999);
});

test("Отклоняет ноль, знаки, лишнюю точность и переполнение поля", () => {
  for (const invalid of [
    "",
    "0.00",
    "-5",
    "+1",
    "1e3",
    "2.001",
    "1000000000",
    "NaN",
  ]) {
    assert.equal(parseAmount(invalid), null);
  }
});

test("Баланс включает начальный остаток и каждую запись ровно один раз", () => {
  const entries = [
    { group: "family", category: "Продукты", amount: -2551, time: 100 },
    { group: "family", category: "Подарок", amount: 30000, time: 200 },
  ];
  assert.deepEqual(summarize(850000, readEntries(JSON.stringify(entries))), {
    income: 30000,
    expense: 2551,
    balance: 877449,
  });
});

test("Отклоняет неточные и выходящие за допустимый диапазон суммы", () => {
  assert.throws(() => summarize(0, [{ amount: 0.1 }]));
  assert.throws(() => summarize(Number.MAX_SAFE_INTEGER, [{ amount: 1 }]));
});

test("Повреждённые записи не включаются в баланс", () => {
  assert.throws(() => readEntries("{"));
  assert.throws(() =>
    readEntries(
      '[{"group":"family","amount":0.1,"time":1,"category":"Подарок"}]',
    ),
  );
  assert.deepEqual(readEntries(null), []);
});

import { changeEntries, StaleEntry } from "./ledger";

const oldRow = { group: "personal", amount: -200, category: "Кафе", time: 100 };
const twins = readEntries(JSON.stringify([oldRow, oldRow]));
test("У одинаковых старых записей разные стабильные идентификаторы", () => {
  const remaining = changeEntries(twins, {
    type: "delete",
    original: twins[0],
  });
  assert.deepEqual(readEntries(JSON.stringify(remaining)), [twins[1]]);
  assert.notEqual(twins[0].id, twins[1].id);
  assert.throws(() => readEntries(JSON.stringify([twins[0], twins[0]])));
});
test("Исправление сохраняет дату, пространство и порядок, устаревшие правки отклоняются", () => {
  const edit = {
    type: "edit",
    original: twins[1],
    fields: { accountId: twins[1].accountId, amount: 450, category: "Подарок" },
  } as const;
  const updated = changeEntries(twins, edit);
  assert.deepEqual(updated, [twins[0], { ...twins[1], ...edit.fields }]);
  assert.throws(() => changeEntries(updated, edit), StaleEntry);
  assert.throws(
    () => changeEntries(updated, { type: "delete", original: twins[1] }),
    StaleEntry,
  );
  assert.throws(
    () =>
      changeEntries(twins, {
        type: "delete",
        original: { ...twins[1], group: "family" },
      }),
    StaleEntry,
  );
  assert.throws(() =>
    changeEntries(twins, {
      ...edit,
      fields: { accountId: twins[1].accountId, amount: 10, category: "Кафе" },
    }),
  );
});
