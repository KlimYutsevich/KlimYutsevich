import { MonthReview } from "./MonthReview";
import { CashFlow } from "./CashFlow";
import { useState } from "react";
import { PieChart, Pie } from "recharts";
import {
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";
import {
  summarize,
  type ReviewMonth,
  type Account,
  type Currency,
} from "@finlad/finance";
import { activity, monthKey, split, type Period, type Rows } from "./analytics";
import { Budgets, type BudgetProps } from "./Budgets";
import { money } from "./money";

const colors = [
  "#326af5",
  "#775ae0",
  "#fa9951",
  "#0d997d",
  "#e75584",
  "#458dc8",
  "#b7983f",
];
const periods = { month: "Месяц", year: "Год", all: "Всё время" };
interface Props {
  rows: Rows;
  wallets: Account[];
  currency: Currency;
  masked: boolean;
  calendar: boolean;
  budgetProps: BudgetProps;
  review?: ReviewMonth;
  history: (rows: Rows) => React.ReactNode;
}

function Calendar({
  date,
  rows,
  history,
}: Pick<Props, "rows" | "history"> & { date: Date }) {
  const today = new Date();
  const month = date.getMonth();
  const year = date.getFullYear();
  const length = new Date(year, month + 1, 0).getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const [day, setDay] = useState(
    month === today.getMonth() && year === today.getFullYear()
      ? today.getDate()
      : 1,
  );
  const days = Array.from({ length }, () => [] as Rows);
  for (const row of rows)
    if (row.time !== null) days[new Date(row.time).getDate() - 1].push(row);
  return (
    <>
      <div className="calendar">
        {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((label) => (
          <small key={label}>{label}</small>
        ))}
        {days.map((items, i) => (
          <button
            key={i}
            style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
            aria-pressed={day === i + 1}
            onClick={() => setDay(i + 1)}
            data-day={i + 1}
          >
            {i + 1}
            <span>
              {items.some((row) => row.amount < 0) && <em />}
              {items.some((row) => row.amount > 0) && <em className="gain" />}
            </span>
          </button>
        ))}
      </div>
      <div className="heading">
        <h2>
          {new Date(year, month, day).toLocaleDateString("ru-RU", {
            day: "numeric",
            month: "long",
          })}
        </h2>
      </div>
      {days[day - 1].length ? (
        <div key={day}>{history(days[day - 1])}</div>
      ) : (
        <p className="helper">За этот день доходов и расходов нет.</p>
      )}
    </>
  );
}

export function Insights({
  rows,
  wallets,
  currency,
  masked,
  calendar,
  budgetProps,
  review,
  history,
}: Props) {
  const [date, setDate] = useState(() => new Date());
  const [period, setPeriod] = useState<Period>(calendar ? "month" : "all");
  const [view, setView] = useState(0);
  const income = view === 1;
  const [selected, setSelected] = useState("");
  const filtered = activity(rows, wallets, currency, period, date);
  const data = split(filtered, income).map((part, i) => ({
    ...part,
    fill: colors[i % colors.length],
  }));
  const totals = summarize(0, filtered);
  const limit = budgetProps.budgets.find(
    (b) =>
      b.group === budgetProps.group &&
      b.currency === currency &&
      !b.category &&
      b.month === monthKey(date),
  )?.amount;
  const largest =
    period === "month" && review ? split(filtered, false)[0] : undefined;
  const current = data.find((item) => item.name === selected);
  const total = income ? totals.income : totals.expense;
  const year = date.getFullYear();
  const month = date.getMonth();
  const now = new Date();
  const latest =
    year === now.getFullYear() &&
    (period === "year" || month === now.getMonth());
  function move(step: number) {
    setSelected("");
    setDate(
      period === "year"
        ? new Date(year + step, 0, 1)
        : new Date(year, month + step, 1),
    );
  }
  return (
    <section className="insights">
      <h2>{calendar ? "Календарь" : "Аналитика"}</h2>
      {!calendar && (
        <div className="switch kinds">
          {(Object.keys(periods) as Period[]).map((value) => (
            <button
              key={value}
              data-period={value}
              aria-pressed={value === period}
              onClick={() => {
                setPeriod(value);
                setSelected("");
                setDate(new Date());
              }}
            >
              {periods[value]}
            </button>
          ))}
        </div>
      )}
      {period !== "all" && (
        <div className="month-bar">
          <button aria-label="Назад" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <b>
            {period === "year"
              ? year
              : date.toLocaleDateString("ru-RU", {
                  month: "long",
                  year: "numeric",
                })}
          </b>
          <button aria-label="Вперёд" disabled={latest} onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
      )}
      <div className="stats">
        <div>
          <span className="out">
            <ArrowUpRight size={14} />
          </span>
          Расходы
          <b id="out-total">{money(totals.expense, masked, currency)}</b>
        </div>
        <div>
          <span className="in">
            <ArrowDownLeft size={14} />
          </span>
          Доходы
          <b id="in-total">{money(totals.income, masked, currency)}</b>
        </div>
      </div>
      {calendar ? (
        <Calendar
          key={year + "-" + month}
          rows={filtered}
          date={date}
          history={history}
        />
      ) : (
        <>
          {period === "month" && (
            <Budgets
              {...budgetProps}
              date={date}
              monthRows={filtered}
              key={year + "-" + month}
            />
          )}
          <div className="switch kinds">
            {["Расходы", "Доходы", "Динамика"].map((label, i) => (
              <button
                key={label}
                aria-pressed={view === i}
                onClick={() => {
                  setSelected("");
                  setView(i);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {view === 2 ? (
            masked ? (
              <p className="helper">Покажи суммы, чтобы увидеть график.</p>
            ) : (
              <CashFlow
                key={period + year + "-" + month}
                rows={filtered}
                date={date}
                period={period}
                currency={currency}
                history={history}
              />
            )
          ) : !total ? (
            <p className="helper">
              Нет операций этого типа за выбранный период.
            </p>
          ) : (
            <div className="report-card">
              <div className="category-chart">
                {!masked && (
                  <PieChart width={224} height={224}>
                    <Pie
                      data={data}
                      dataKey="value"
                      innerRadius={79}
                      outerRadius={104}
                      paddingAngle={2}
                      cornerRadius={5}
                      isAnimationActive={false}
                      onClick={(_, index) =>
                        setSelected(
                          selected === data[index].name ? "" : data[index].name,
                        )
                      }
                    />
                  </PieChart>
                )}
                <div>
                  <small>
                    {current?.name ?? (income ? "Все доходы" : "Все расходы")}
                  </small>
                  <b>{money(current?.value ?? total, masked, currency)}</b>
                </div>
              </div>
              {data.map((item) => (
                <button
                  className="part"
                  key={item.name}
                  aria-pressed={current?.name === item.name}
                  onClick={() =>
                    setSelected(selected === item.name ? "" : item.name)
                  }
                >
                  <em style={{ background: item.fill }} />
                  <span>{item.name}</span>
                  {!masked && (
                    <small>{Math.round((item.value / total) * 100)}%</small>
                  )}
                  <b>{money(item.value, masked, currency)}</b>
                </button>
              ))}
            </div>
          )}
          {current && (
            <div key={current.name}>
              {history(
                filtered.filter(
                  (row) =>
                    row.category === current.name && row.amount > 0 === income,
                ),
              )}
            </div>
          )}
        </>
      )}
      {!calendar && period === "month" && !masked && (
        <MonthReview
          key={JSON.stringify([year, month, limit, totals, largest, !!review])}
          review={review}
          income={totals.income}
          expense={totals.expense}
          largest={largest}
          limit={limit}
        />
      )}
      <p className="helper">
        Переводы между счетами исключены.{" "}
        {rows.some((row) => row.time === null) &&
          "Примеры без даты видны только за всё время."}
      </p>
    </section>
  );
}
