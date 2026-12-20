import {
  readEntries,
  summarize,
  type Group,
  type Entry,
} from "@finlad/finance";

export const groups = {
  personal: {
    name: "Личное",
    opening: 4250000,
    examples: [
      ["Кафе", -32000],
      ["Продукты", -185050],
      ["Зарплата", 8500000],
      ["Транспорт", -19000],
    ],
  },
  family: {
    name: "Семья",
    opening: 850000,
    examples: [
      ["Дом", -340000],
      ["Продукты", -290000],
      ["Другое", 4200000],
    ],
  },
} as const;

const key = "finlad.demo.v1";

export function loadDemo() {
  try {
    const entries = readEntries(localStorage.getItem(key));
    for (const group of ["personal", "family"] as const)
      overview(group, entries);
    return { entries, blocked: false };
  } catch {
    return { entries: [], blocked: true };
  }
}

export function overview(group: Group, entries: Entry[]) {
  const { opening, examples } = groups[group];
  const rows = [
    ...entries.filter((entry) => entry.group === group),
    ...examples.map(([category, amount]) => ({ category, amount, time: null })),
  ];
  return { rows, ...summarize(opening, rows) };
}

export function saveEntry(entry: Entry) {
  const next = [entry, ...readEntries(localStorage.getItem(key))];
  overview(entry.group, next);
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}
