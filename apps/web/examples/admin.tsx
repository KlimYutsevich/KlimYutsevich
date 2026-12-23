// Isolated preview entry. It is not imported from the Mini App or included in Docker.
import { createRoot } from "react-dom/client";
import { z } from "zod";
import "../src/style.css";
import "../src/profile.css";
import Admin from "../src/Admin";
import type { Request } from "../src/ShareLink";

const date = (offset: number) =>
  new Date(Date.UTC(2026, 11, 23 - offset)).toISOString();
const channels = ["reels_dec", "Реферальная ссылка", "tg_finance", "Без метки"];
const users = Array.from({ length: 30 }, (_, i) => ({
  telegramId: String(7001 + i),
  registered: date(Math.floor(i / 5)),
  lastActive: date(i % 2),
  referrer: i % 4 === 1 ? "7001" : null,
  plus: i % 3 === 0,
  channel: i % 3 ? "chat" : "app",
  source: channels[i % 4],
}));

const preview: Request = async (path, body) => {
  if (path !== "admin/overview") throw Error("Preview only");
  const { days, search } = z
    .object({
      days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
      search: z.string().optional(),
    })
    .parse(body);
  const series = Array.from({ length: days }, (_, i) => {
    const offset = days - i - 1;
    return {
      day: date(offset).slice(0, 10),
      people: 18 - Math.floor(offset / 8) + ((offset * 7 + 2) % 11),
    };
  });
  const total = series.reduce((a, b) => a + b.people, 0);
  let remaining = total;
  const bySource = channels.map((source, i) => {
    const people =
      i === 3 ? remaining : Math.round(total * [0.43, 0.27, 0.19][i]);
    remaining -= people;
    const buyers = Math.round(people * [0.08, 0.14, 0.065, 0.035][i]);
    return { source, people, buyers, paid: buyers, net: 99 * buyers };
  });
  const buyers = bySource.reduce((a, b) => a + b.buyers, 0) + days;
  const returns = Math.ceil(days / 10);
  const payments = buyers + returns + Math.floor(days / 6);
  return {
    days,
    price: 99,
    free: 3,
    test: true,
    bot: "https://t.me/finlad_demo_placeholder_bot",
    total: 2456,
    activeUsers: total + 340,
    subscribers: 153,
    subscribed: 527,
    failed: 1,
    households: 216,
    orders: payments + 24,
    pending: 1,
    buyers,
    payments,
    returns,
    gross: 99 * payments,
    refunded: 99 * returns,
    net: 99 * (payments - returns),
    series,
    bySource,
    people: search ? users.filter((row) => row.telegramId === search) : users,
  };
};

createRoot(document.getElementById("root")!).render(
  <div
    id="settings-panel"
    data-page="admin"
    style={{
      margin: "auto",
      height: "100dvh",
      overflow: "auto",
      padding: "22px 16px 38px",
    }}
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <strong>FinLad</strong>
      <b style={{ color: "#185bea", fontSize: 13 }}>Демо · 23 декабря 2026</b>
    </div>
    <h2 style={{ marginTop: 20 }}>Админ-панель</h2>
    <p>
      Все данные вымышлены. Для примера найди ID 7002. Ссылки учебные, бот и
      платежи не подключены.
    </p>
    <Admin request={preview} />
  </div>,
);
