import { useState, useEffect } from "react";
import { z } from "zod";
import {
  ArrowRight,
  Link2,
  RefreshCw,
  Search,
  Star,
  UsersRound,
} from "lucide-react";
import { type Request, ShareLink } from "./ShareLink";
import "./admin.css";

const overview = z.object({
  days: z.int(),
  total: z.int(),
  activeUsers: z.int(),
  buyers: z.int(),
  subscribers: z.int(),
  subscribed: z.int(),
  failed: z.int(),
  households: z.int(),
  orders: z.int(),
  pending: z.int(),
  price: z.int().nullable(),
  test: z.boolean(),
  free: z.int().nullable(),
  gross: z.int(),
  refunded: z.int(),
  net: z.int(),
  payments: z.int(),
  returns: z.int(),
  bot: z
    .string()
    .regex(/^https:\/\/t\.me\/[a-zA-Z0-9_]{5,32}$/)
    .nullable(),
  bySource: z.array(
    z.object({
      source: z.string(),
      people: z.int(),
      buyers: z.int(),
      paid: z.int(),
      net: z.int(),
    }),
  ),
  series: z.array(z.object({ day: z.iso.date(), people: z.int() })).nonempty(),
  people: z.array(
    z.object({
      telegramId: z.string(),
      source: z.string(),
      channel: z.string(),
      registered: z.string().nullable(),
      lastActive: z.string().nullable(),
      referrer: z.string().nullable(),
      plus: z.boolean(),
    }),
  ),
});
type Overview = z.infer<typeof overview>;
const pages = ["Обзор", "Источники", "Люди"] as const;
type Page = (typeof pages)[number];
const fmt = (n: number) => n.toLocaleString("ru-RU");
const rate = (a: number, b: number) =>
  b
    ? (a / b).toLocaleString("ru-RU", {
        style: "percent",
        maximumFractionDigits: 1,
      })
    : "—";
const shortDate = (value: string) =>
  new Date(value).toLocaleDateString("ru", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  });
const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString("ru", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
      })
    : "нет данных";

function Registrations({ series }: Pick<Overview, "series">) {
  const [index, setIndex] = useState(series.length - 1);
  const count = series.reduce((acc, row) => acc + row.people, 0);
  const max = Math.max(1, ...series.map((row) => row.people));
  const current = series[index];
  return (
    <div className="admin-block admin-chart">
      <div className="admin-row">
        <b>Новые пользователи</b>
        <strong>+{fmt(count)}</strong>
      </div>
      <div className="admin-plot" aria-hidden="true">
        {series.map((row, i) => (
          <div key={row.day} data-selected={i === index}>
            <span
              style={{
                height: Math.max(3, (100 * row.people) / max) + "%",
                opacity: row.people ? 1 : 0.22,
              }}
            />
          </div>
        ))}
        <input
          aria-label="День регистрации"
          type="range"
          min={0}
          max={series.length - 1}
          value={index}
          aria-valuetext={shortDate(current.day) + " · " + current.people}
          onChange={(e) => setIndex(+e.target.value)}
        />
      </div>
      <div className="admin-row admin-axis">
        <span>{shortDate(series[0].day)}</span>
        <output>
          {shortDate(current.day)} · {fmt(current.people)}
        </output>
        <span>{shortDate(series[series.length - 1].day)}</span>
      </div>
    </div>
  );
}
function Rows({
  heading,
  items,
}: {
  heading: string;
  items: [string, string | number][];
}) {
  return (
    <div className="admin-block">
      <h3>{heading}</h3>
      {items.map(([name, value]) => (
        <div key={name} className="admin-row info-line">
          <span>{name}</span>
          <b>{typeof value === "number" ? fmt(value) : value}</b>
        </div>
      ))}
    </div>
  );
}
function Summary({
  data: d,
  sources,
}: {
  data: Overview;
  sources: () => void;
}) {
  return (
    <>
      <div className="admin-hero">
        <div className="admin-row">
          <span>После возвратов</span>
          <small>
            {d.price === null
              ? "Продажи выключены"
              : d.test
                ? "Тест Stars"
                : "Plus · " + fmt(d.price) + " ★"}
          </small>
        </div>
        <div className="admin-total">
          {fmt(d.net)} <Star size={26} fill="currentColor" />
        </div>
        <div className="admin-row">
          <span>Платежи · {fmt(d.payments)}</span>
          <span>Возвраты · {fmt(d.returns)}</span>
        </div>
      </div>
      <div className="admin-stats">
        <div>
          <small>
            <UsersRound size={15} />
            Пользователи
          </small>
          <strong>{fmt(d.total)}</strong>
          <small>Заходили · {fmt(d.activeUsers)}</small>
        </div>
        <div>
          <small>
            <Star size={15} />
            Активный Plus
          </small>
          <strong>{fmt(d.subscribers)}</strong>
          <small>Доля · {rate(d.subscribers, d.total)}</small>
        </div>
      </div>
      <Registrations key={d.days} series={d.series} />
      <button className="admin-shortcut" onClick={sources}>
        Откуда приходят люди <ArrowRight size={17} />
      </button>
      <div className="admin-two">
        <Rows
          heading="Оплаты за период"
          items={[
            ["Счета выставлены", d.orders],
            ["Без подтверждения", d.pending],
            ["Покупатели", d.buyers],
            ["Начислено", fmt(d.gross) + " ★"],
            ["Из них вернули", fmt(d.refunded) + " ★"],
          ]}
        />
        <Rows
          heading="Сейчас"
          items={[
            ["Семейные бюджеты", d.households],
            ["Напоминания", d.subscribed],
            ["Ошибки доставки", d.failed],
            ["Базовый лимит", d.free ?? "—"],
          ]}
        />
      </div>
      <p>
        Период включает сегодня по UTC. Активность учитывает входы и команды.
        Stars показаны по полученным за период чекам с учётом их возвратов. Это
        сумма до комиссий и налогов.
      </p>
    </>
  );
}

function Sources({ data: d }: { data: Overview }) {
  const [code, setCode] = useState("");
  const [direct, setDirect] = useState(false);
  const valid = /^[a-zA-Z0-9_-]{1,48}$/.test(code);
  const total = d.series.reduce((a, b) => a + b.people, 0);
  const link = d.bot + (direct ? "?startapp=" : "?start=") + "src_" + code;
  return (
    <>
      <div className="admin-block maker">
        <h3>
          <Link2 size={19} />
          Ссылка для кампании
        </h3>
        {d.bot ? (
          <>
            <label>
              Метка источника
              <input
                placeholder="Например, reels_june"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value.trim())}
                maxLength={48}
              />
            </label>
            {code && !valid && (
              <p role="alert">
                Используй латиницу, цифры, дефис или подчёркивание.
              </p>
            )}
            <div className="switch">
              {["Чат бота", "Mini App"].map((item, i) => (
                <button
                  key={item}
                  aria-pressed={direct === !!i}
                  onClick={() => setDirect(!!i)}
                >
                  {item}
                </button>
              ))}
            </div>
            {direct && (
              <p>Для этой ссылки настрой Main Mini App в BotFather.</p>
            )}
            {valid ? (
              <ShareLink key={link} link={link} />
            ) : (
              <p>
                Дай каждому размещению свою метку. Она видна в ссылке, поэтому
                не добавляй личные данные.
              </p>
            )}
          </>
        ) : (
          <p>Для генерации ссылок подключи бота.</p>
        )}
      </div>
      <div className="admin-block">
        <div className="admin-row">
          <h3>Первый вход</h3>
          <b>{fmt(total)}</b>
        </div>
        {!d.bySource.length && (
          <p>За выбранный период новых пользователей нет.</p>
        )}
        {d.bySource.map((row) => (
          <div className="admin-source" key={row.source}>
            <div className="admin-row">
              <b>{row.source}</b>
              <b>{fmt(row.people)}</b>
            </div>
            <div className="source-track">
              <div
                style={{ width: (100 * row.people) / Math.max(1, total) + "%" }}
              />
            </div>
            <div className="admin-row">
              <span>
                Покупатели · {fmt(row.buyers)} · {rate(row.buyers, row.people)}
              </span>
              <b>{fmt(row.net)} ★</b>
            </div>
          </div>
        ))}
      </div>
      <p>
        До 100 источников по числу регистраций за период. Учитываются покупки
        этих людей за вычетом возвратов. Повторный запуск сохраняет первый
        источник.
      </p>
    </>
  );
}

function People({
  data: d,
  search,
  find,
}: {
  data: Overview;
  search: string;
  find: (value: string) => void;
}) {
  const [value, setValue] = useState(search);
  const valid = /^\d{0,16}$/.test(value);
  return (
    <>
      <div className="admin-block">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) find(value);
          }}
        >
          <label>
            Telegram ID
            <div className="admin-find">
              <input
                autoComplete="off"
                inputMode="numeric"
                placeholder="Поиск по ID"
                value={value}
                onChange={(e) => setValue(e.target.value.trim())}
              />
              <button aria-label="Найти" disabled={!valid}>
                <Search size={20} />
              </button>
            </div>
          </label>
        </form>
        {!valid && <p role="alert">Проверь ID. Нужно до 16 цифр.</p>}
        {search ? (
          <button
            className="text-button"
            onClick={() => {
              setValue("");
              find("");
            }}
          >
            Сбросить поиск
          </button>
        ) : (
          <p>
            Последние 30 регистраций за период. Поиск по ID работает за всё
            время.
          </p>
        )}
      </div>
      {!d.people.length && <p>Пользователи не найдены.</p>}
      {d.people.map((person) => (
        <div className="admin-block admin-person" key={person.telegramId}>
          <div className="admin-row">
            <b>ID {person.telegramId}</b>
            <span>{person.plus ? "Plus" : "Бесплатно"}</span>
          </div>
          <div className="admin-row">
            <span>{person.source}</span>
            <b>
              {person.channel === "app"
                ? "Mini App"
                : person.channel === "chat"
                  ? "Чат"
                  : "—"}
            </b>
          </div>
          {person.referrer && (
            <button
              className="text-button"
              onClick={() => find(person.referrer!)}
            >
              Пригласил ID {person.referrer}
              <ArrowRight size={14} />
            </button>
          )}
          <small>
            Регистрация · {date(person.registered)}
            <br />
            Активность · {date(person.lastActive)}
          </small>
        </div>
      ))}
    </>
  );
}
export default function Admin({ request }: { request: Request }) {
  const [page, setPage] = useState<Page>("Обзор");
  const [days, setDays] = useState(30);
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Overview>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stale = false;
    setFailed(false);
    setData(undefined);
    request("admin/overview", { days, ...(search ? { search } : {}) })
      .then((raw) => {
        if (!stale) setData(overview.parse(raw));
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [request, days, search, version]);
  function show(next: Page) {
    setPage(next);
    document.getElementById("settings-panel")?.scrollTo(0, 0);
  }
  const refresh = () => setVersion((v) => v + 1);
  return (
    <div className="admin">
      <div className="switch admin-switch">
        {pages.map((name) => (
          <button
            key={name}
            aria-pressed={name === page}
            onClick={() => show(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="admin-range">
        {[7, 30, 90].map((n) => (
          <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
            {n} дней
          </button>
        ))}
        <button
          aria-label="Обновить"
          disabled={!data && !failed}
          onClick={refresh}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {failed ? (
        <>
          <p role="alert">
            Панель недоступна. Проверь подключение и права доступа.
          </p>
          <button className="primary" onClick={refresh}>
            Повторить
          </button>
        </>
      ) : !data ? (
        <p role="status">Загружаем статистику…</p>
      ) : page === "Обзор" ? (
        <Summary data={data} sources={() => show("Источники")} />
      ) : page === "Источники" ? (
        <Sources data={data} />
      ) : (
        <People data={data} search={search} find={setSearch} />
      )}
    </div>
  );
}
