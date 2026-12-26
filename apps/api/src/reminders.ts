import { finished, nextDue, readPlans } from "@finlad/finance";
import { emptyJson, type Database } from "@finlad/database";
import type { BotCall } from "./bot";

function localTime(zone: string, now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  return {
    day: [part("year"), part("month"), part("day")].join("-"),
    hour: Number(part("hour")),
  };
}

export async function sendReminders(
  db: Database,
  bot: BotCall,
  base: string,
  now = new Date(),
) {
  const clocks = new Map<string, ReturnType<typeof localTime>>();
  let cursor: string | undefined;
  let sent = 0,
    failed = 0;
  for (;;) {
    const people = await db.person.findMany({
      where: {
        OR: [{ daily: true }, { remind: true }],
        botStarted: true,
        deletedAt: null,
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      select: {
        id: true,
        telegramId: true,
        zone: true,
        remind: true,
        daily: true,
        lastDaily: true,
        lastDigest: true,
        remindFamily: true,
        remindHour: true,
        remindLead: true,
      },
      take: 100,
      orderBy: { id: "asc" },
    });
    if (!people.length) break;
    for (const p of people) {
      cursor = p.id;
      if (!clocks.has(p.zone)) clocks.set(p.zone, localTime(p.zone, now));
      const { day, hour } = clocks.get(p.zone)!;
      const daily = p.daily && hour === 20 && p.lastDaily !== day;
      const schedule =
        p.remind && p.remindHour === hour && p.lastDigest !== day;
      if (!daily && !schedule) continue;
      const future = new Date(Date.parse(day) + p.remindLead * 86400000)
        .toISOString()
        .slice(0, 10);
      const memberships = !schedule
        ? []
        : await db.membership.findMany({
            where: {
              personId: p.id,
              ...(!p.remindFamily ? { kind: "personal" as const } : {}),
            },
          });
      let today = 0,
        soon = 0;
      for (const { spaceId, kind } of memberships) {
        const [accounts, plans] = await Promise.all([
          db.account.findMany({ where: { spaceId }, select: { id: true } }),
          db.planItem.findMany({
            where: { spaceId, archived: false, due: { not: "" } },
          }),
        ]);
        const items = readPlans(
          plans.map((row) => ({
            ...row,
            group: kind,
            amount: Number(row.amount),
            installment: Number(row.installment),
            created: Number(row.created),
            appearance: row.appearance ?? undefined,
          })),
          accounts.map((a) => ({ ...a, group: kind })),
        );
        for (const item of items) {
          if (finished(item)) continue;
          const due = nextDue(item);
          if (due === day) today++;
          else if (p.remindLead && due === future) soon++;
        }
      }
      const digest = !!(today || soon);
      if (!daily && !digest) continue;
      const dates = {
        ...(daily && { lastDaily: day }),
        ...(digest && { lastDigest: day }),
      };
      const current = {
        id: p.id,
        botStarted: true,
        deletedAt: null,
        daily: p.daily,
        remind: p.remind,
        zone: p.zone,
      };
      // Claim a local date before contacting Telegram. An ambiguous timeout must not cause duplicates.
      const claimed = await db.person.updateMany({
        where: {
          ...current,
          remindFamily: p.remindFamily,
          remindHour: p.remindHour,
          remindLead: p.remindLead,
          lastDigest: p.lastDigest,
          lastDaily: p.lastDaily,
        },
        data: { ...dates, delivery: "sending" },
      });
      if (!claimed.count) continue;
      try {
        const result = await bot("sendMessage", {
          chat_id: Number(p.telegramId),
          protect_content: true,
          text: [
            daily ? "Были траты сегодня? Запиши их, пока помнишь." : "",
            digest ? "FinLad · Сроки по плану" : "",
            today ? "Сегодня — " + today : "",
            soon
              ? (p.remindLead === 1 ? "Завтра" : "Через 3 дня") + " — " + soon
              : "",
            "Отключить — /stop",
          ]
            .filter(Boolean)
            .join("\n"),
          reply_markup: {
            inline_keyboard: [
              [
                ...(daily
                  ? [
                      {
                        text: "Записать",
                        web_app: { url: base + "/?view=quick" },
                      },
                    ]
                  : []),
                ...(digest
                  ? [
                      {
                        text: "Открыть план",
                        web_app: { url: base + "/?view=plan" },
                      },
                    ]
                  : []),
              ],
            ],
          },
        });
        if (!result) throw Error();
        await db.person.updateMany({
          where: { ...current, ...dates },
          data: { delivery: "sent" },
        });
        sent++;
      } catch {
        await db.person.updateMany({
          where: { ...current, ...dates },
          data: { delivery: "failed" },
        });
        failed++;
      }
    }
    if (people.length < 100) break;
  }
  return { sent, failed };
}

export function startMaintenance(db: Database, bot: BotCall, base?: string) {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      await db.chatState.updateMany({
        where: { expires: { lte: new Date() } },
        data: { expires: null, draft: emptyJson },
      });
      await db.session.deleteMany({ where: { expires: { lte: new Date() } } });
      if (base) await sendReminders(db, bot, base);
    } catch {
      console.error("Background maintenance failed");
    } finally {
      running = false;
    }
  }
  void tick();
  const timer = setInterval(tick, 60000);
  timer.unref();
  return () => clearInterval(timer);
}
