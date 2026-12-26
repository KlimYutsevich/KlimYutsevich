import { dayKey, type Entry } from "@finlad/finance";

export function habit(
  entries: Pick<Entry, "time" | "group" | "to">[],
  now: Date,
) {
  const active = new Set(
    entries
      .filter((row) => row.group === "personal" && !row.to)
      .map((row) => dayKey(new Date(row.time))),
  );
  function date(offset: number) {
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - offset,
      12,
    );
  }
  const today = active.has(dayKey(now));
  let streak = 0;
  while (active.has(dayKey(date(streak + (today ? 0 : 1))))) streak++;
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = date(6 - i);
    return {
      key: dayKey(day),
      label: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"][day.getDay()],
      active: active.has(dayKey(day)),
    };
  });
  const targets = [1, 3, 7, 14, 30, 60, 90, 180, 365];
  const next =
    targets.find((n) => n > streak) ?? Math.ceil((streak + 1) / 365) * 365;
  const badge =
    streak >= 30
      ? "Мастер учёта"
      : streak >= 7
        ? "В ритме"
        : streak >= 3
          ? "Хороший старт"
          : active.size
            ? "Первый шаг"
            : "Начни серию";
  return { streak, next, week, badge, today, earned: active.size > 0 };
}
