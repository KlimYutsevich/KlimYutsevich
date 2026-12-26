import { ConflictException, ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import type { Database, Transaction } from "@finlad/database";
import type { Stars } from "./stars";
import type { ChatOptions } from "./chat";

export const maxBonus = 5;
export async function bonusCount(
  tx: Transaction | Database,
  referrerId: string,
) {
  return tx.person.count({
    where: {
      referrerId,
      deletedAt: null,
      orders: {
        some: {
          charges: { some: { expires: { not: null }, refunded: false } },
        },
      },
    },
  });
}
export function botLink() {
  const username = process.env.FINLAD_BOT_USERNAME;
  return username && /^[A-Za-z0-9_]{5,32}$/.test(username)
    ? "https://t.me/" + username
    : null;
}
export function administrator(id: string) {
  return (process.env.FINLAD_ADMIN_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .includes(id);
}

export async function profile(
  db: Database,
  personId: string,
  chat?: ChatOptions,
  stars?: Stars,
  voice = false,
) {
  const me = await db.person.findUniqueOrThrow({ where: { id: personId } });
  const [invites, paid] = await Promise.all([
    db.person.count({ where: { referrerId: personId, deletedAt: null } }),
    bonusCount(db, personId),
  ]);
  const bot = chat && botLink();
  return {
    admin: administrator(me.telegramId),
    support: chat?.support ?? null,
    bot: bot || null,
    link: bot ? bot + "?start=ref_" + me.inviteCode : null,
    invites,
    paid,
    bonus: Math.min(paid, maxBonus),
    maxBonus,
    stars: !!stars,
    started: me.botStarted,
    voice,
    aiConsent: me.aiConsent,
    shortcutUrl: chat?.base ? new URL("/api/shortcut", chat.base).href : null,
    shortcutUntil:
      me.shortcutUntil && me.shortcutUntil > new Date()
        ? me.shortcutUntil
        : null,
    available: !!chat?.base,
    remind: me.remind,
    daily: me.daily,
    hour: me.remindHour,
    lead: me.remindLead,
    zone: me.zone,
    family: me.remindFamily,
    delivery: me.delivery,
  };
}

export const preferences = z
  .object({
    remind: z.boolean(),
    daily: z.boolean().optional(),
    family: z.boolean(),
    hour: z.int().min(0).max(23),
    lead: z.union([z.literal(0), z.literal(1), z.literal(3)]),
    zone: z
      .string()
      .min(1)
      .max(80)
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      }),
  })
  .strict();

export async function setPreferences(
  db: Database,
  personId: string,
  raw: unknown,
  chat?: ChatOptions,
) {
  const p = preferences.parse(raw);
  const enabled = p.remind || p.daily;
  if (enabled && !chat?.base) throw new ConflictException();
  const result = await db.person.updateMany({
    where: {
      id: personId,
      deletedAt: null,
      ...(enabled ? { botStarted: true } : {}),
      ...(p.remind && p.family
        ? { memberships: { some: { kind: "family" as const } } }
        : {}),
    },
    data: {
      remind: p.remind,
      daily: p.daily,
      remindFamily: p.remind && p.family,
      remindHour: p.hour,
      remindLead: p.lead,
      zone: p.zone,
      delivery: null,
    },
  });
  if (!result.count) throw new ConflictException();
  return { ok: true };
}
export function publicSource(value: string) {
  if (value === "referral") return "Реферальная ссылка";
  if (value === "legacy") return "До внедрения меток";
  if (value === "direct") return "Без метки";
  if (value === "unknown") return "Неизвестная метка";
  return value.replace(/^src_/, "");
}

type Cohort = {
  source: string;
  people: number;
  buyers: number;
  paid: number;
  net: number;
};
export async function dashboard(
  db: Database,
  personId: string,
  body: unknown,
  stars?: Stars,
) {
  const me = await db.person.findUniqueOrThrow({ where: { id: personId } });
  if (!administrator(me.telegramId)) throw new ForbiddenException();
  const { days, search } = z
    .object({
      days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
      search: z
        .string()
        .regex(/^\d{1,16}$/)
        .optional(),
    })
    .strict()
    .parse(body);
  const midnight = new Date();
  midnight.setUTCHours(0, 0, 0, 0);
  const since = new Date(midnight.getTime() - (days - 1) * 86400000);
  const active = { deletedAt: null };
  const [
    total,
    activeUsers,
    buyers,
    subscribers,
    subscribed,
    failed,
    households,
    orders,
    pending,
    series,
    bySource,
    people,
    totals,
  ] = await Promise.all([
    db.person.count({ where: active }),
    db.person.count({ where: { ...active, lastActive: { gte: since } } }),
    db.person.count({
      where: {
        ...active,
        orders: {
          some: {
            charges: { some: { refunded: false, receivedAt: { gte: since } } },
          },
        },
      },
    }),
    db.person.count({
      where: {
        ...active,
        orders: {
          some: {
            charges: { some: { refunded: false, expires: { gt: new Date() } } },
          },
        },
      },
    }),
    db.person.count({
      where: { ...active, OR: [{ remind: true }, { daily: true }] },
    }),
    db.person.count({ where: { ...active, delivery: "failed" } }),
    db.space.count({ where: { kind: "family" } }),
    db.starOrder.count({ where: { created: { gte: since } } }),
    db.starOrder.count({
      where: { accepted: { gte: since }, charges: { none: {} } },
    }),
    db.$queryRaw<
      { day: string; people: number }[]
    >`SELECT to_char(registered AT TIME ZONE 'UTC','YYYY-MM-DD') AS day, count(*)::int AS people FROM "Person" WHERE registered>=${since} AND "deletedAt" IS NULL GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<Cohort[]>`WITH revenue AS (
     SELECT o."personId", sum(o.price) AS net, count(*) AS paid FROM "StarOrder" o JOIN "StarCharge" c ON c."orderId"=o.id
     WHERE c.refunded=false GROUP BY o."personId"
   ) SELECT p.source, count(*)::int AS people,count(r.net)::int AS buyers,coalesce(sum(r.net),0)::float8 AS net,coalesce(sum(r.paid),0)::int AS paid
   FROM "Person" p LEFT JOIN revenue r ON p.id=r."personId" WHERE p.registered>=${since} AND p."deletedAt" IS NULL
   GROUP BY p.source ORDER BY people DESC,source ASC LIMIT 100`,
    db.person.findMany({
      where: search
        ? { ...active, telegramId: search }
        : { ...active, registered: { gte: since } },
      orderBy: { registered: "desc" },
      take: 30,
      select: {
        telegramId: true,
        source: true,
        channel: true,
        registered: true,
        lastActive: true,
        referrer: { select: { telegramId: true } },
        orders: {
          where: {
            charges: { some: { refunded: false, expires: { gt: new Date() } } },
          },
          take: 1,
          select: { price: true },
        },
      },
    }),
    db.$queryRaw<
      { gross: number; refunded: number; payments: number; returns: number }[]
    >`SELECT coalesce(sum(o.price),0)::float8 AS gross,coalesce(sum(o.price) FILTER(WHERE c.refunded),0)::float8 AS refunded,
     count(*)::int AS payments,(count(*) FILTER(WHERE c.refunded))::int AS returns FROM "StarOrder" o JOIN "StarCharge" c ON c."orderId"=o.id WHERE c."receivedAt">=${since}`,
  ]);
  const { gross, refunded, payments, returns } = totals[0];
  return {
    days,
    total,
    activeUsers,
    buyers,
    subscribers,
    subscribed,
    failed,
    households,
    orders,
    pending,
    price: stars?.price ?? null,
    test: !!stars?.test,
    free: stars?.free ?? null,
    gross,
    refunded,
    net: gross - refunded,
    payments,
    returns,
    bot: botLink(),
    bySource: bySource.map((row) => ({
      ...row,
      source: publicSource(row.source),
    })),
    series: Array.from({ length: days }, (_, index) => {
      const day = new Date(since.getTime() + index * 86400000)
        .toISOString()
        .slice(0, 10);
      return { day, people: series.find((s) => s.day === day)?.people ?? 0 };
    }),
    people: people.map(({ orders, referrer, ...p }) => ({
      ...p,
      source: publicSource(p.source),
      referrer: referrer?.telegramId ?? null,
      plus: !!orders.length,
    })),
  };
}
