import { useState, type ReactNode } from "react";
import { ChartNoAxesColumn, ChevronDown } from "lucide-react";
import type { Currency } from "@finlad/finance";
import { cashFlow, type Period, type Rows } from "./analytics";
import { money } from "./money";

export function CashFlow({
  rows,
  period,
  date,
  currency,
  history,
}: {
  rows: Rows;
  period: Period;
  date: Date;
  currency: Currency;
  history: (rows: Rows) => ReactNode;
}) {
  const points = cashFlow(rows, period, date);
  const [selected, select] = useState<number>();
  const [expanded, toggle] = useState(false);
  const index =
    selected ?? points.map((p) => p.rows.length > 0).lastIndexOf(true);
  const peak = Math.max(...points.flatMap((p) => [p.expense, p.income]));
  const point = points[index];
  if (!peak || !point)
    return (
      <div className="report-card flow-empty">
        <ChartNoAxesColumn size={34} />
        <b>Пока нет данных для графика</b>
        <p className="helper">
          {period === "all"
            ? "За последние полгода нет операций с датой."
            : "За этот период нет доходов и расходов."}{" "}
          Добавь операцию через «+».
        </p>
      </div>
    );
  const net = point.income - point.expense;
  const show = (n: number) => money(n, false, currency);
  return (
    <>
      <div className="report-card flow">
        <div className="flow-caption">
          {period === "all"
            ? "Последние 6 месяцев"
            : period === "month"
              ? "По неделям"
              : "По месяцам"}
        </div>
        <div aria-live="polite">
          <div className="net">
            {net > 0 ? "+" : ""}
            {show(net)}
          </div>
          <span className="flow-title">Разница · {point.title}</span>
        </div>
        <div
          className="columns"
          role="group"
          aria-label="Динамика доходов и расходов"
        >
          {points.map((p, i) => (
            <button
              type="button"
              key={p.title}
              aria-pressed={i === index}
              aria-label={
                p.title +
                ", доходы " +
                show(p.income) +
                ", расходы " +
                show(p.expense)
              }
              onClick={() => {
                select(i);
                toggle(false);
              }}
            >
              <span className="bars" aria-hidden="true">
                <span
                  className="revenue"
                  style={{
                    height: (p.income / peak) * 100 + "%",
                    minHeight: p.income ? 3 : 0,
                  }}
                />
                <span
                  className="spending"
                  style={{
                    height: (p.expense / peak) * 100 + "%",
                    minHeight: p.expense ? 3 : 0,
                  }}
                />
              </span>
              {p.label}
            </button>
          ))}
        </div>
        <div className="legend">
          <span>
            Доходы<b>{show(point.income)}</b>
          </span>
          <span>
            Расходы<b>{show(point.expense)}</b>
          </span>
        </div>
        <button
          className="show-flow"
          disabled={!point.rows.length}
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {point.rows.length
            ? "Операции за период · " + point.rows.length
            : "Нет операций"}{" "}
          {!!point.rows.length && <ChevronDown size={16} />}
        </button>
      </div>
      {expanded && !!point.rows.length && (
        <div key={index}>{history(point.rows)}</div>
      )}
    </>
  );
}
