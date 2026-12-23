import { z } from "zod";
import type { Database } from "@finlad/database";
import type { BotCall } from "./bot";

const partner = z.object({
  type: z.string(),
  user: z.object({ id: z.int().positive() }).optional(),
  invoice_payload: z.string().optional(),
  transaction_type: z.string().optional(),
});
const page = z.object({
  transactions: z.array(
    z.object({
      id: z.string().min(1),
      date: z.int(),
      amount: z.int(),
      nanostar_amount: z.int().optional(),
      source: partner.optional(),
      receiver: partner.optional(),
    }),
  ),
});

// Read-only audit. Telegram's transaction feed does not carry an authoritative
// expiry for a missing subscription receipt. Never manufacture access from it.
export async function reconcile(db: Database, bot: BotCall, maxPages = 10) {
  const seen = new Set<string>(),
    refunds = new Set<string>();
  const issues: { kind: string; reference: string }[] = [];
  let scanned = 0,
    complete = false,
    oldest = Infinity;
  for (let index = 0; index < maxPages; index++) {
    const { transactions } = page.parse(
      await bot("getStarTransactions", { offset: index * 100, limit: 100 }),
    );
    const known = await db.starCharge.findMany({
      where: { id: { in: transactions.map((t) => t.id) } },
      include: { order: { include: { person: true } } },
    });
    const map = new Map(known.map((row) => [row.id, row]));
    for (const item of transactions) {
      scanned++;
      oldest = Math.min(oldest, item.date);
      const row = map.get(item.id);
      const who = item.source ?? item.receiver;
      if (!row) {
        if (
          who?.type === "user" &&
          who.invoice_payload &&
          z.uuid().safeParse(who.invoice_payload).success
        )
          issues.push({
            kind: "missing_receipt",
            reference: who.invoice_payload,
          });
        continue;
      }
      const reference = row.reference;
      const refund = !!item.receiver && !item.source;
      if (
        who?.type !== "user" ||
        String(who.user?.id) !== row.order.person.telegramId ||
        (who.invoice_payload !== undefined &&
          who.invoice_payload !== row.orderId) ||
        Math.abs(item.amount) !== row.order.price ||
        item.nanostar_amount
      ) {
        issues.push({ kind: "mismatch", reference });
        continue;
      }
      if (refund) {
        refunds.add(row.id);
        if (!row.refunded)
          issues.push({ kind: "refund_missing_locally", reference });
      } else seen.add(row.id);
    }
    if (transactions.length < 100) {
      complete = true;
      break;
    }
  }
  const charges = await db.starCharge.findMany({
    where: complete
      ? {}
      : { receivedAt: { gte: new Date((oldest + 300) * 1000) } },
  });
  for (const row of charges) {
    if (!seen.has(row.id))
      issues.push({ kind: "payment_not_in_feed", reference: row.reference });
    if (row.refunded && !refunds.has(row.id))
      issues.push({ kind: "refund_not_in_feed", reference: row.reference });
  }
  return { scanned, complete, issues };
}

// Deliberately available only to the operator through the server CLI.
export async function refund(
  db: Database,
  bot: BotCall,
  reference: string,
  confirm: boolean,
) {
  z.uuid().parse(reference);
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "StarCharge" WHERE reference=${reference}::uuid FOR UPDATE`;
      const row = await tx.starCharge.findUniqueOrThrow({
        where: { reference },
        include: { order: { include: { person: true } } },
      });
      if (row.refunded) return { reference, status: "already_refunded" };
      const amount = row.order.price;
      if (!confirm) return { reference, amount, status: "preview" };
      const ok = await bot("refundStarPayment", {
        user_id: Number(row.order.person.telegramId),
        telegram_payment_charge_id: row.id,
      });
      if (ok !== true) throw Error("Refund not confirmed");
      await tx.starCharge.update({
        where: { id: row.id },
        data: { refunded: true },
      });
      return { reference, amount, status: "refunded" };
    },
    { timeout: 10000 },
  );
}
