import { dayKey, decimal, type Account, type Group } from "@finlad/finance";
import type { Rows } from "./analytics";

function quote(value: string) {
  return '"' + value.replaceAll('"', '""') + '"';
}

// Treat user input as text even if a spreadsheet would interpret a formula.
function label(value: string | undefined) {
  const text = (value ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ").trim();
  return quote(/^[=+@\-＝＋＠－]/u.test(text) ? "'" + text : text);
}

export function ledgerCsv(group: Group, wallets: Account[], rows: Rows) {
  const accounts = new Map(
    wallets.filter((a) => a.group === group).map((a) => [a.id, a]),
  );
  const lines = [
    "Дата и время;Тип;Категория;Счёт;Сумма;Валюта;Куда;Получено;Валюта получения;Комментарий",
  ];
  for (const row of rows) {
    if (row.time === null || row.group !== group) continue;
    const source = accounts.get(row.accountId);
    const target = row.to ? accounts.get(row.to) : undefined;
    if (!source || (row.to && !target)) throw new RangeError();
    const date = new Date(row.time);
    const type = row.to
      ? "Перевод"
      : "principal" in row && row.principal
        ? "Основной долг"
        : row.amount < 0
          ? "Расход"
          : "Доход";
    lines.push(
      [
        quote(dayKey(date) + " " + date.toTimeString().slice(0, 8)),
        type,
        label(row.category),
        label(source.name),
        decimal(row.amount, source.currency),
        source.currency,
        label(target?.name),
        target ? decimal(row.received ?? -row.amount, target.currency) : "",
        target?.currency ?? "",
        label(row.note),
      ].join(";"),
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function downloadHistory(group: Group, wallets: Account[], rows: Rows) {
  const file = new Blob([ledgerCsv(group, wallets, rows)], {
    type: "text/csv;charset=utf-8",
  });
  const link = document.createElement("a");
  link.download = "FinLad-" + group + "-" + dayKey(new Date()) + ".csv";
  link.href = URL.createObjectURL(file);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
