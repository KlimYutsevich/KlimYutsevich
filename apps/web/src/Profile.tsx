import { useState, useRef, lazy, Suspense } from "react";
import {
  UserRound,
  Mic,
  CirclePlay,
  ChevronRight,
  ChevronLeft,
  Bell,
  ChartNoAxesCombined,
  MessageCircle,
  Gift,
  ShieldCheck,
  FileText,
  Trash2,
  ArrowUpRight,
} from "lucide-react";
import type { Entry } from "@finlad/finance";
import { Habit } from "./Habit";
import { z } from "zod";
import { haptic } from "./telegram";
import { type Request, ShareLink } from "./ShareLink";
import type { familySchema } from "./Family";
import "./profile.css";

const Shortcut = lazy(() => import("./Shortcut"));
const Admin = lazy(() => import("./Admin"));
const bot = z.string().regex(/^https:\/\/t\.me\/[a-zA-Z0-9_]{5,32}$/);
const profileSchema = z.object({
  admin: z.boolean(),
  voice: z.boolean().default(false),
  aiConsent: z.boolean().default(false),
  shortcutUrl: z
    .string()
    .regex(/^https:\/\/[a-zA-Z0-9.-]+\/api\/shortcut$/)
    .nullable()
    .default(null),
  shortcutUntil: z.iso.datetime().nullable().default(null),
  bot: bot.nullable(),
  support: z
    .string()
    .regex(/^[A-Za-z0-9_]{5,32}$/)
    .nullable(),
  link: z
    .string()
    .regex(/^https:\/\/t\.me\/[a-zA-Z0-9_]{5,32}\?start=ref_[a-f0-9-]+$/)
    .nullable(),
  invites: z.int(),
  paid: z.int(),
  bonus: z.int(),
  maxBonus: z.int(),
  stars: z.boolean(),
  started: z.boolean(),
  available: z.boolean(),
  remind: z.boolean(),
  daily: z.boolean().default(false),
  hour: z.int(),
  lead: z.int(),
  zone: z.string(),
  family: z.boolean(),
  delivery: z.string().nullable(),
});
type SettingsData = z.infer<typeof profileSchema>;
type Space = { id: string; revision: number };
type Props = {
  entries: Entry[];
  replay: () => void;
  request: Request;
  personal: Space & {
    access?: {
      plus: boolean;
      terms: string;
      pending: boolean;
      canceled: boolean;
    };
  };
  family?: Space & z.infer<typeof familySchema>;
  onDeleted: () => void;
};
const titles = {
  main: "Профиль",
  shortcut: "Голос и команды",
  invite: "Пригласить друзей",
  reminders: "Напоминания",
  delete: "Удаление профиля",
  admin: "Админ-панель",
};
const hourLabel = (hour: number) => String(hour).padStart(2, "0") + ":00";
function Reminders({
  data,
  hasFamily,
  refresh,
  save,
  busy,
}: {
  data: SettingsData;
  hasFamily: boolean;
  refresh: () => void;
  save: (value: unknown) => void;
  busy: boolean;
}) {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const [daily, setDaily] = useState(data.daily);
  const [remind, setRemind] = useState(data.remind);
  const [hour, setHour] = useState(data.hour);
  const [lead, setLead] = useState(data.lead);
  const [zone, setZone] = useState(
    data.remind || data.daily ? data.zone : local,
  );
  const [family, setFamily] = useState(data.family && hasFamily);
  const zones = Array.from(
    new Set([
      local,
      data.zone,
      "UTC",
      ...(Intl.supportedValuesOf?.("timeZone") ?? []),
    ]),
  );
  const available = data.available && data.started;
  return (
    <>
      <p>
        Вечером бот напомнит внести траты. Для платежей можно выбрать своё
        время. Суммы и названия останутся в приложении.
      </p>
      {data.delivery === "failed" && (
        <p role="alert">
          Последнее сообщение не доставлено. Открой чат с ботом и отправь
          /start.
        </p>
      )}
      {!available && (
        <div className="pref-box">
          {data.available ? (
            <>
              <p>
                Открой личный чат с ботом и отправь /start. Затем вернись сюда и
                проверь подключение.
              </p>
              {data.bot && (
                <a
                  className="text-button"
                  href={data.bot + "?start=reminders"}
                  target="_blank"
                  rel="noreferrer"
                >
                  Открыть чат <ArrowUpRight size={16} />
                </a>
              )}
              <button
                type="button"
                className="primary"
                onClick={refresh}
                disabled={busy}
              >
                Проверить подключение
              </button>
            </>
          ) : (
            <p>Бот для напоминаний пока не подключён.</p>
          )}
        </div>
      )}
      {(available || data.remind || data.daily) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save({ hour, lead, family, remind, daily, zone });
          }}
        >
          <label className="pref-toggle">
            Каждый день в 20:00
            <input
              type="checkbox"
              checked={daily}
              disabled={busy || (!available && !daily)}
              onChange={(e) => setDaily(e.target.checked)}
            />
          </label>
          <label className="pref-toggle">
            Сроки по плану
            <input
              type="checkbox"
              checked={remind}
              disabled={busy || (!available && !remind)}
              onChange={(e) => setRemind(e.target.checked)}
            />
          </label>
          {remind && (
            <>
              <label>
                Когда напомнить
                <select value={lead} onChange={(e) => setLead(+e.target.value)}>
                  <option value="0">Только в день срока</option>
                  <option value="1">За день и в день срока</option>
                  <option value="3">За 3 дня и в день срока</option>
                </select>
              </label>
            </>
          )}
          {(remind || daily) && (
            <>
              <div className={remind ? "pref-schedule" : undefined}>
                {remind && (
                  <label>
                    Время
                    <select
                      value={hour}
                      onChange={(e) => setHour(+e.target.value)}
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option value={h} key={h}>
                          {hourLabel(h)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Часовой пояс
                  <select
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                  >
                    {zones.map((name) => (
                      <option key={name} value={name}>
                        {name.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {remind && hasFamily && (
                <label className="pref-toggle">
                  Включить семейный план
                  <input
                    type="checkbox"
                    checked={family}
                    onChange={(e) => setFamily(e.target.checked)}
                  />
                </label>
              )}
              <p>Отключить можно здесь или командой /stop в чате.</p>
            </>
          )}
          <button
            className="primary"
            disabled={busy || (!available && (remind || daily))}
          >
            {busy ? "Сохраняем…" : "Сохранить"}
          </button>
        </form>
      )}
    </>
  );
}
function Invite({ data }: { data: SettingsData }) {
  return (
    <>
      <div className="invite-panel">
        <Gift size={28} />
        <strong>Ещё одно место в плане</strong>
        <p>
          Друг впервые открывает FinLad по твоей ссылке и оплачивает Plus. За
          каждого такого друга твой бесплатный лимит увеличивается на одно
          место.
        </p>
        <div className="invite-totals">
          <span>
            <b>{data.invites}</b>Вступили
          </span>
          <span>
            <b>{data.paid}</b>Оплатили
          </span>
          <span>
            <b>
              +{data.bonus} из {data.maxBonus}
            </b>
            Бонус
          </span>
        </div>
      </div>
      <p>
        После полного возврата или удаления профиля друга бонус снимается. Ранее
        созданные планы сохраняются.
      </p>
      {data.link ? (
        <ShareLink link={data.link} share />
      ) : (
        <p>Ссылки появятся после подключения бота.</p>
      )}
      {!data.stars && <p>Оплата Plus пока недоступна.</p>}
      <p>Ссылка не даёт доступ к семейному бюджету.</p>
    </>
  );
}
function DeleteAccount({
  personal,
  family,
  onDelete,
  busy,
}: Pick<Props, "personal" | "family"> & {
  onDelete: (value: unknown) => void;
  busy: boolean;
}) {
  const [confirmation, setConfirmation] = useState("");
  const [successor, setSuccessor] = useState("");
  const others =
    family?.role === "owner" ? family.members.filter((m) => !m.self) : [];
  const solo = family?.role === "owner" && !others.length;
  return (
    <>
      <p>
        Личный бюджет, счета, настройки и сеансы будут удалены без возможности
        восстановления.{" "}
        {solo
          ? "Твой семейный бюджет тоже будет удалён."
          : family
            ? "Общие записи сохранятся у других участников."
            : ""}
      </p>
      <p>
        Удаление не отменяет подписку. Отключи продление в «План → FinLad Plus»
        или в Telegram. Данные начатых оплат и чеков сохраняются для поддержки.
        Сообщения в чате можно удалить в Telegram.
      </p>
      {personal.access?.pending && (
        <p role="alert">Платёж ещё обрабатывается. Дождись подтверждения.</p>
      )}
      {!!others.length && (
        <label>
          Новый владелец семьи
          <select
            value={successor}
            onChange={(e) => setSuccessor(e.target.value)}
          >
            <option value="">Выбери участника</option>
            {others.map((m) => (
              <option value={m.id} key={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Введи УДАЛИТЬ для подтверждения
        <input
          autoComplete="off"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
        />
      </label>
      <button
        className="primary danger"
        disabled={
          busy ||
          personal.access?.pending ||
          confirmation !== "УДАЛИТЬ" ||
          (!!others.length && !successor)
        }
        onClick={() =>
          onDelete({
            confirmation,
            personalId: personal.id,
            revision: personal.revision,
            family: family
              ? {
                  id: family.id,
                  revision: family.revision,
                  successor: successor || null,
                }
              : null,
          })
        }
      >
        Удалить навсегда
      </button>
    </>
  );
}

export function Profile({
  entries,
  replay,
  request,
  personal,
  family,
  onDeleted,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<SettingsData>();
  const [page, setPage] = useState<keyof typeof titles>("main");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  function go(to: keyof typeof titles) {
    setPage(to);
    setError("");
    setNotice("");
    if (ref.current) ref.current.scrollTop = 0;
  }
  async function load() {
    setError("");
    setBusy(true);
    try {
      setData(profileSchema.parse(await request("profile")));
    } catch {
      setError("Не удалось загрузить настройки. Проверь соединение.");
    } finally {
      setBusy(false);
    }
  }
  async function save(value: unknown, erase = false) {
    setBusy(true);
    setError("");
    try {
      const response = await request(
        erase ? "account/delete" : "reminders",
        value,
      );
      if (erase) {
        z.object({ deleted: z.literal(true) }).parse(response);
        haptic("success");
        onDeleted();
        return;
      }
      z.object({ ok: z.literal(true) }).parse(response);
      setData(profileSchema.parse(await request("profile")));
      go("main");
      setNotice("Настройки напоминаний сохранены");
      haptic("success");
    } catch {
      setError(
        erase
          ? "Удаление не подтверждено. Открой бюджет заново и проверь состав семьи."
          : "Не удалось подтвердить настройки. Проверь подключение и открой их снова.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        id="settings"
        aria-label="Профиль"
        onClick={() => {
          go("main");
          setData(undefined);
          ref.current?.showModal();
          void load();
        }}
      >
        <UserRound size={22} />
      </button>
      <dialog
        id="settings-panel"
        aria-labelledby="prefs-title"
        ref={ref}
        data-page={page}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          setData(undefined);
          go("main");
        }}
      >
        <div className="heading">
          {page !== "main" && (
            <button
              className="close"
              disabled={busy}
              aria-label="Назад"
              onClick={() => go("main")}
            >
              <ChevronLeft size={21} />
            </button>
          )}
          <h2 id="prefs-title">{titles[page]}</h2>
          <button
            className="close"
            disabled={busy}
            aria-label="Закрыть"
            onClick={() => ref.current?.close()}
          >
            ×
          </button>
        </div>
        {!data && busy && <p role="status">Загружаем настройки…</p>}
        {notice && <p role="status">{notice}</p>}
        {data && page === "main" && (
          <>
            <div className="profile-identity">
              <b>
                {window.Telegram?.WebApp.initDataUnsafe?.user?.first_name
                  ?.trim()
                  .slice(0, 40) || "Мой бюджет"}
              </b>
              {personal.access &&
              !personal.access.plus &&
              !personal.access.pending ? (
                <button
                  className="profile-buy"
                  onClick={() => {
                    ref.current?.close();
                    document
                      .querySelector<HTMLButtonElement>(".plus-chip")
                      ?.click();
                  }}
                >
                  Купить Plus
                </button>
              ) : (
                <span>
                  {personal.access?.plus
                    ? "FinLad Plus"
                    : personal.access?.pending
                      ? "Проверяем оплату"
                      : "Бесплатный тариф"}
                </span>
              )}
            </div>
            <Habit entries={entries} now={new Date()} />
            <div className="pref-list">
              <button onClick={() => go("shortcut")}>
                <Mic />
                Голос и команды
                <span>
                  {data.shortcutUntil
                    ? "Ключ активен"
                    : data.voice
                      ? data.aiConsent
                        ? "Вкл."
                        : "Настроить"
                      : "Диктовка"}
                </span>
                <ChevronRight />
              </button>
              <button onClick={() => go("invite")}>
                <Gift />
                Пригласить друзей
                <span>{data.bonus > 0 ? "+" + data.bonus : "+1 в плане"}</span>
                <ChevronRight />
              </button>
              <button
                onClick={() => {
                  ref.current?.close();
                  replay();
                }}
              >
                <CirclePlay />
                Как пользоваться
                <span />
                <ChevronRight />
              </button>
              <button onClick={() => go("reminders")}>
                <Bell />
                Напоминания
                <span>
                  {data.remind
                    ? hourLabel(data.hour)
                    : data.daily
                      ? "20:00"
                      : "Выкл."}
                </span>
                <ChevronRight />
              </button>

              {data.admin && (
                <button onClick={() => go("admin")}>
                  <ChartNoAxesCombined />
                  Админ-панель
                  <span />
                  <ChevronRight />
                </button>
              )}
            </div>
            <div className="pref-list">
              {data.support && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={"https://t.me/" + data.support}
                >
                  <MessageCircle />
                  Поддержка
                  <span />
                  <ArrowUpRight />
                </a>
              )}
              <a
                target="_blank"
                rel="noreferrer"
                href={personal.access?.terms ?? "/terms"}
              >
                <FileText />
                Условия
                <span />
                <ArrowUpRight />
              </a>
              <a target="_blank" rel="noreferrer" href="/privacy">
                <ShieldCheck />
                Конфиденциальность
                <span />
                <ArrowUpRight />
              </a>
            </div>
            <button className="remove" onClick={() => go("delete")}>
              <Trash2 size={16} />
              Удалить профиль
            </button>
          </>
        )}
        {data && page === "shortcut" && (
          <Suspense fallback={<p role="status">Загружаем…</p>}>
            <Shortcut
              data={data}
              busy={busy}
              setBusy={setBusy}
              request={request}
              update={(until) => setData({ ...data, shortcutUntil: until })}
              refresh={load}
              plus={!!personal.access?.plus}
            />
          </Suspense>
        )}
        {data && page === "reminders" && (
          <Reminders
            data={data}
            hasFamily={!!family}
            refresh={load}
            busy={busy}
            save={(value) => save(value)}
          />
        )}
        {data && page === "invite" && <Invite data={data} />}
        {data && page === "delete" && (
          <DeleteAccount
            personal={personal}
            family={family}
            busy={busy}
            onDelete={(value) => save(value, true)}
          />
        )}
        {data?.admin && page === "admin" && (
          <Suspense fallback={<p role="status">Загружаем панель…</p>}>
            <Admin request={request} />
          </Suspense>
        )}
        {error && <p role="alert">{error}</p>}
        {!data && !busy && (
          <button className="primary" onClick={load}>
            Повторить
          </button>
        )}
      </dialog>
    </>
  );
}
