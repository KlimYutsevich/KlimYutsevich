import { botClient, type BotCall } from "./bot";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import type { Database, Transaction } from "@finlad/database";

const settings = z.object({
  price: z.coerce.number().int().min(1).max(10000),
  free: z.coerce.number().int().min(1).max(1000),
  secret: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
  terms: z.url({ protocol: /^https$/ }),
  support: z.string().regex(/^[A-Za-z0-9_]{5,32}$/),
});
type Options = z.infer<typeof settings>;
export type Stars = Options & {
  bot?: BotCall;
  base?: string;
  test?: boolean;
  invoice: (params: Record<string, unknown>) => Promise<unknown>;
};

export function starsFromEnv(token: string): Stars | undefined {
  if (process.env.FINLAD_STARS_ENABLED !== "1") return;
  const config = settings.safeParse({
    price: process.env.FINLAD_STARS_PRICE || 99,
    free: process.env.FINLAD_FREE_PLANS || 3,
    secret: process.env.TELEGRAM_WEBHOOK_SECRET,
    terms: process.env.FINLAD_TERMS_URL,
    support: process.env.FINLAD_SUPPORT,
  });
  if (!config.success)
    throw new Error("Missing or invalid Stars configuration");
  const test = process.env.FINLAD_TELEGRAM_TEST === "1";
  const bot = botClient(token, test);
  const base = process.env.FINLAD_PUBLIC_URL?.replace(/\/$/, "") || undefined;
  if (base && !/^https:\/\/[a-zA-Z0-9.-]+$/.test(base))
    throw Error("Invalid FINLAD_PUBLIC_URL");
  return {
    ...config.data,
    bot,
    base,
    test,
    invoice: (params) => bot("createInvoiceLink", params),
  };
}

const pendingWindow = 15 * 60 * 1000;
function pending(personId: string) {
  return {
    personId,
    accepted: { gt: new Date(Date.now() - pendingWindow) },
    charges: { none: {} },
  };
}

async function active(tx: Transaction, personId: string) {
  return tx.starCharge.findFirst({
    where: {
      order: { personId },
      refunded: false,
      expires: { gt: new Date() },
    },
    orderBy: { expires: "desc" },
    select: {
      expires: true,
      orderId: true,
      order: { select: { price: true, canceled: true } },
    },
  });
}

export async function planAccess(
  tx: Transaction,
  spaceId: string,
  viewerId: string,
  stars: Stars,
) {
  const owner = await tx.membership.findFirstOrThrow({
    where: { spaceId, role: "owner" },
    select: { personId: true },
  });
  const charge = await active(tx, owner.personId);
  const self = viewerId === owner.personId;
  const waiting =
    self && !charge
      ? await tx.starOrder.findFirst({
          where: pending(viewerId),
          select: { accepted: true },
        })
      : null;
  return {
    plus: !!charge,
    test: !!stars.test,
    pending: !!waiting,
    ...(self && charge
      ? { subscription: charge.orderId, canceled: charge.order.canceled }
      : {}),
    until: viewerId === owner.personId ? (charge?.expires ?? null) : null,
    price:
      viewerId === owner.personId && charge ? charge.order.price : stars.price,
    free: stars.free,
    terms: stars.terms,
    support: stars.support,
  };
}

export async function invoice(
  db: Database,
  personId: string,
  body: unknown,
  stars?: Stars,
) {
  if (!stars) throw new NotFoundException();
  const { price, terms } = z
    .object({
      price: z.int().positive(),
      terms: z.string(),
      consent: z.literal(true),
    })
    .strict()
    .parse(body);
  // A stale offer must never open a differently priced Telegram invoice.
  if (price !== stars.price || terms !== stars.terms)
    throw new ConflictException();
  const order = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Person" WHERE id=${personId}::uuid FOR UPDATE`;
    if (
      (await active(tx, personId)) ||
      (await tx.starOrder.findFirst({ where: pending(personId) }))
    )
      throw new ConflictException();
    const recent = await tx.starOrder.findFirst({
      where: { personId, created: { gt: new Date(Date.now() - 60000) } },
      orderBy: { created: "desc" },
    });
    if (
      recent &&
      !recent.checkout &&
      recent.price === stars.price &&
      recent.termsUrl === stars.terms
    )
      return recent;
    if (recent?.checkout) throw new ConflictException();
    return tx.starOrder.create({
      data: { personId, price: stars.price, termsUrl: stars.terms },
    });
  });
  const result = await stars.invoice({
    title: "FinLad Plus",
    description:
      "Больше активных планов в личном бюджете и семье владельца. Автопродление каждые 30 дней.",
    currency: "XTR",
    provider_token: "",
    payload: order.id,
    subscription_period: 2592000,
    prices: [{ label: "FinLad Plus на 30 дней", amount: order.price }],
  });
  if (
    typeof result !== "string" ||
    !/^https:\/\/t\.me\/(\$|invoice\/)[A-Za-z0-9_-]+$/.test(result)
  )
    throw new ServiceUnavailableException();
  return { url: result };
}

const payment = z.object({
  invoice_payload: z.uuid(),
  currency: z.literal("XTR"),
  total_amount: z.int().positive(),
});
const query = payment.extend({
  id: z.string().min(1),
  from: z.object({ id: z.int().positive() }),
});
const receipt = payment.extend({
  telegram_payment_charge_id: z.string().min(1),
});
const success = receipt.extend({
  subscription_expiration_date: z.int().positive().max(253402300799),
  is_recurring: z.literal(true),
  is_first_recurring: z.boolean().optional(),
});
const message = z.object({
  chat: z.object({ id: z.int() }),
  successful_payment: success.optional(),
  refunded_payment: receipt.optional(),
  text: z.string().optional(),
});

async function checkout(
  db: Database,
  stars: Stars,
  data: z.infer<typeof query>,
) {
  return db.$transaction(async (tx) => {
    const buyer = await tx.person.findUnique({
      where: { telegramId: String(data.from.id) },
    });
    if (!buyer) return false;
    await tx.$queryRaw`SELECT id FROM "Person" WHERE id=${buyer.id}::uuid FOR UPDATE`;
    const order = await tx.starOrder.findUnique({
      where: { id: data.invoice_payload },
    });
    if (
      !order ||
      order.personId !== buyer.id ||
      order.price !== data.total_amount ||
      order.price !== stars.price ||
      order.termsUrl !== stars.terms ||
      Date.now() - order.created.getTime() > pendingWindow
    )
      return false;
    if (order.checkout) return order.checkout === data.id;
    if (await active(tx, buyer.id)) return false;
    if (await tx.starOrder.findFirst({ where: pending(buyer.id) }))
      return false;
    await tx.starOrder.update({
      where: { id: order.id },
      data: { checkout: data.id, accepted: new Date() },
    });
    return true;
  });
}

// Never grant access based on openInvoice or pre_checkout_query. A refund arriving
// first leaves a tombstone so a delayed success cannot reopen that charge.
export async function telegramUpdate(
  db: Database,
  secret: string | undefined,
  body: unknown,
  stars?: Stars,
  notify?: (id: string) => Promise<void>,
) {
  if (!stars) throw new NotFoundException();
  if (secret !== stars.secret) throw new ForbiddenException();
  const update = z
    .object({
      pre_checkout_query: z.unknown().optional(),
      message: z.unknown().optional(),
    })
    .parse(body);
  if (update.pre_checkout_query) {
    const data = query.safeParse(update.pre_checkout_query);
    const ok = data.success && (await checkout(db, stars, data.data));
    const { id } = z
      .object({ id: z.string() })
      .parse(update.pre_checkout_query);
    return {
      method: "answerPreCheckoutQuery",
      pre_checkout_query_id: id,
      ok,
      ...(!ok && {
        error_message: "Открой FinLad и проверь условия подписки заново.",
      }),
    };
  }
  if (!update.message) return { ok: true };
  const m = message.parse(update.message);
  if (m.chat.id <= 0) return { ok: true };
  const command = m.text?.split(/[@\s]/)[0] ?? "";
  if (
    [
      "/start",
      "/help",
      "/support",
      "/paysupport",
      "/terms",
      "/privacy",
    ].includes(command)
  )
    return {
      method: "sendMessage",
      chat_id: m.chat.id,
      text:
        (command === "/start"
          ? "FinLad · Личный и семейный бюджет\nЗаписывай расходы, планируй платежи и смотри, сколько осталось на день.\n\n"
          : "") +
        "FinLad Plus · " +
        stars.price +
        " ⭐ за 30 дней с автопродлением. Отмена в разделе «План» или в Telegram.\nПоддержка платежей @" +
        stars.support +
        "\nУсловия " +
        stars.terms +
        (stars.base ? "\nКонфиденциальность " + stars.base + "/privacy" : ""),
      ...(stars.base
        ? {
            reply_markup: {
              inline_keyboard: [
                [{ text: "Открыть FinLad", web_app: { url: stars.base } }],
              ],
            },
          }
        : {}),
    };
  const paid = m.successful_payment;
  const event = paid ?? m.refunded_payment;
  if (!event) return { ok: true };
  if (paid && m.refunded_payment) throw new BadRequestException();
  const buyerId = await db.$transaction(async (tx) => {
    const order = await tx.starOrder.findUnique({
      where: { id: event.invoice_payload },
      include: { person: true },
    });
    if (
      !order?.checkout ||
      order.person.telegramId !== String(m.chat.id) ||
      order.price !== event.total_amount
    )
      throw new BadRequestException();
    const row = await tx.starCharge.upsert({
      where: { id: event.telegram_payment_charge_id },
      create: {
        id: event.telegram_payment_charge_id,
        orderId: order.id,
        expires: paid
          ? new Date(paid.subscription_expiration_date * 1000)
          : null,
        refunded: !paid,
        first: !!paid?.is_first_recurring,
      },
      update: paid ? {} : { refunded: true },
    });
    if (row.orderId !== order.id) throw new ConflictException();
    if (
      paid &&
      row.expires &&
      row.expires.getTime() !== paid.subscription_expiration_date * 1000
    )
      throw new ConflictException();
    return order.personId;
  });
  await notify?.(buyerId);
  return { ok: true };
}

export async function receipts(db: Database, personId: string) {
  const rows = await db.starCharge.findMany({
    where: { order: { personId } },
    orderBy: [{ receivedAt: "desc" }, { reference: "desc" }],
    take: 20,
    select: {
      reference: true,
      expires: true,
      receivedAt: true,
      refunded: true,
      order: { select: { price: true } },
    },
  });
  return {
    items: rows.map(({ order, ...row }) => ({ ...row, price: order.price })),
  };
}

export async function changeRenewal(
  db: Database,
  personId: string,
  body: unknown,
  stars?: Stars,
) {
  const bot = stars?.bot;
  if (!bot) throw new NotFoundException();
  const { subscription, cancel } = z
    .object({ subscription: z.uuid(), cancel: z.boolean() })
    .strict()
    .parse(body);
  return db.$transaction(
    async (tx) => {
      // Serialise competing requests. Telegram, not the UI, confirms the change.
      await tx.$queryRaw`SELECT id FROM "Person" WHERE id=${personId}::uuid FOR UPDATE`;
      const current = await active(tx, personId);
      if (!current || current.orderId !== subscription)
        throw new NotFoundException();
      if (current.order.canceled === cancel) return { canceled: cancel };
      const first = await tx.starCharge.findFirstOrThrow({
        where: { orderId: subscription, expires: { not: null } },
        orderBy: [{ first: "desc" }, { expires: "asc" }],
        select: {
          id: true,
          order: { select: { person: { select: { telegramId: true } } } },
        },
      });
      const done = await bot("editUserStarSubscription", {
        user_id: Number(first.order.person.telegramId),
        telegram_payment_charge_id: first.id,
        is_canceled: cancel,
      });
      if (done !== true) throw new ServiceUnavailableException();
      await tx.starOrder.update({
        where: { id: subscription },
        data: { canceled: cancel },
      });
      return { canceled: cancel };
    },
    { timeout: 10000 },
  );
}
