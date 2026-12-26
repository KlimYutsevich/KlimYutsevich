import { Check, Trophy } from "lucide-react";
import { habit } from "./streak";
import type { Entry } from "@finlad/finance";
import { useMemo } from "react";

export function Habit({
  entries,
  now,
  demo = false,
}: {
  entries: Entry[];
  now: Date;
  demo?: boolean;
}) {
  const { streak, next, week, badge, today, earned } = useMemo(
    () => habit(entries, now),
    [entries, now],
  );
  const familyFirst =
    demo && !earned && entries.some((e) => e.group === "family" && !e.to);
  return (
    <section className="habit" aria-label="Серия личного учёта">
      <div className="habit-info">
        <div className="habit-dial" aria-hidden="true">
          <svg viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="28" />
            <circle
              cx="32"
              cy="32"
              r="28"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - (100 * streak) / next}
            />
          </svg>
          <Trophy size={24} />
        </div>
        <div>
          <small>Дней подряд · {streak}</small>
          <b id="badge">{badge}</b>
          <span>
            {today
              ? "Следующая цель — " + next + " дн."
              : "Сегодня ещё нет записей"}
          </span>
        </div>
      </div>
      <div className="habit-days">
        {week.map((day) => (
          <div
            key={day.key}
            data-active={day.active}
            aria-label={
              day.key + (day.active ? " есть запись" : " без записей")
            }
          >
            {day.label}
            <span>
              {day.active ? <Check size={16} strokeWidth={3} /> : null}
            </span>
          </div>
        ))}
      </div>
      <span id="hint" className={familyFirst ? "demo-award" : "sr-only"}>
        {familyFirst
          ? "Получено достижение «Первая запись семьи»"
          : earned
            ? "Получено достижение «Первый шаг»"
            : "Добавь личную операцию для первой награды."}
      </span>
    </section>
  );
}
