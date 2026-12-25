import { emptyJson } from "@finlad/database";
import { planAccess, type Stars } from "./stars";
import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import {
  accountListSchema,
  currencyCorrectionSchema,
  checkCurrencyEdit,
  finished,
  accountSchema,
  appearanceSchema,
  balances,
  changeEntries,
  budgetChangeSchema,
  planChangeSchema,
  shoppingSchema,
  shoppingChangeSchema,
  changeShopping,
  setupSchema,
  setupChanges,
  checkReservation,
  changePlans,
  readPlans,
  planRows,
  changeBudgets,
  readBudgets,
  labelsSchema,
  readEntries,
  type Group,
  type Entry,
} from "@finlad/finance";
import type { Database, Transaction } from "@finlad/database";
import { digest } from "./auth";

const limit = 99999999999;
const identity = z.object({ id: z.uuid() });
const label = z.object({
  group: z.enum(["personal", "family"]),
  kind: z.enum(["expense", "income"]),
  name: z.string().trim().min(1).max(32),
});
const fields = z.object({
  appearance: appearanceSchema.optional(),
  amount: z
    .int()
    .min(-limit)
    .max(limit)
    .refine((n) => n !== 0),
  category: z.string().trim().min(1).max(32),
  accountId: z.uuid(),
  to: z.uuid().optional(),
  received: z.int().min(1).max(limit).optional(),
  note: z.string().trim().max(120).optional(),
});
const changeSchema = z.object({
  spaceId: z.uuid(),
  revision: z.int().nonnegative(),
  requestId: z.uuid(),
  action: z.discriminatedUnion("type", [
    shoppingChangeSchema,
    budgetChangeSchema,
    setupSchema.extend({ accountId: z.uuid() }),
    planChangeSchema,
    z.object({
      type: z.literal("add"),
      entry: fields.extend({ id: z.uuid() }),
      newLabel: label.optional(),
    }),
    z.object({
      type: z.literal("edit"),
      original: identity,
      fields,
      newLabel: label.optional(),
    }),
    z.object({ type: z.literal("delete"), original: identity }),
    z.object({
      type: z.literal("account"),
      account: accountSchema.extend({
        id: z.uuid(),
        opening: z.int().min(-limit).max(limit),
      }),
      original: identity.nullable(),
      correction: currencyCorrectionSchema.optional(),
    }),
  ]),
});

export async function readSpace(
  tx: Transaction,
  spaceId: string,
  group: Group,
) {
  const accounts = accountListSchema.parse(
    (
      await tx.account.findMany({
        where: { spaceId },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      })
    ).map((a) => ({
      ...a,
      group,
      appearance: a.appearance ?? undefined,
      opening: Number(a.opening),
    })),
  );
  const labels = labelsSchema.parse(
    (
      await tx.label.findMany({ where: { spaceId }, orderBy: { name: "asc" } })
    ).map((a) => ({ ...a, group })),
  );
  const rows = await tx.operation.findMany({
    where: { spaceId },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
  });
  const entries = readEntries(
    JSON.stringify(
      rows.map((row) => ({
        group,
        id: row.id,
        accountId: row.accountId,
        time: row.occurredAt.getTime(),
        category: row.category,
        amount: Number(row.amount),
        appearance: row.appearance ?? undefined,
        note: row.note ?? undefined,
        to: row.targetId ?? undefined,
        received: row.received === null ? undefined : Number(row.received),
      })),
    ),
    labels,
  );
  const budgets = readBudgets(
    (
      await tx.budget.findMany({
        where: { spaceId },
        orderBy: [{ month: "desc" }, { category: "asc" }],
      })
    ).map((b) => ({ ...b, group, amount: Number(b.amount) })),
    accounts,
    labels,
  );
  const plans = readPlans(
    (
      await tx.planItem.findMany({
        where: { spaceId },
        orderBy: { created: "desc" },
      })
    ).map((row) => ({
      ...row,
      group,
      amount: Number(row.amount),
      appearance: row.appearance ?? undefined,
      installment: Number(row.installment),
      created: Number(row.created),
    })),
    accounts,
  );
  return { accounts, labels, entries, budgets, plans };
}

export function snapshot(db: Database, personId: string, stars?: Stars) {
  return db.$transaction(
    async (tx) => {
      const memberships = await tx.membership.findMany({
        where: { personId },
        include: { space: true },
      });
      const spaces = [];
      for (const { spaceId, kind, role, space } of memberships) {
        const book = await readSpace(tx, spaceId, kind);
        spaces.push({
          id: spaceId,
          kind,
          role,
          revision: space.revision,
          shopping: shoppingSchema.parse(space.shopping),
          ...book,
          access: stars
            ? await planAccess(tx, spaceId, personId, stars)
            : undefined,
          ...(kind === "family"
            ? {
                members: (
                  await tx.membership.findMany({
                    where: { spaceId },
                    orderBy: { role: "asc" },
                    select: { personId: true, nickname: true, role: true },
                  })
                ).map((m) => ({
                  id: m.personId,
                  name: m.nickname ?? "Участник",
                  role: m.role,
                  self: m.personId === personId,
                })),
                invitation: role === "owner" ? space.inviteUntil : null,
              }
            : {}),
        });
      }
      return { spaces };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function lockSpace(
  tx: Transaction,
  spaceId: string,
  personId: string,
) {
  const member = await tx.membership.findUnique({
    where: { personId_spaceId: { spaceId, personId } },
  });
  if (!member) throw new NotFoundException();
  await tx.$queryRaw`SELECT id FROM "Space" WHERE id=${spaceId}::uuid FOR UPDATE`;
  const current = await tx.membership.findUnique({
    where: { personId_spaceId: { spaceId, personId } },
    include: { space: true },
  });
  if (!current) throw new NotFoundException();
  return current;
}

type Action = z.infer<typeof changeSchema>["action"];
async function write(
  tx: Transaction,
  spaceId: string,
  kind: Group,
  action: Exclude<Action, { type: "setup" | "shopping" }>,
  actorId: string,
  book: Awaited<ReturnType<typeof readSpace>>,
  stars?: Stars,
) {
  if (action.type === "plan") {
    const { id, group, command } = action;
    if (group !== kind) throw new BadRequestException();
    const plans = changePlans(book, action);
    if (stars && command.op === "create") {
      const count = book.plans.filter((p) => !finished(p)).length;
      if (count >= stars.free) {
        const access = await planAccess(tx, spaceId, actorId, stars);
        if (!access.plus && count >= access.free)
          throw new ForbiddenException();
      }
    }
    const { wallets } = balances(book.accounts, [
      ...book.entries,
      ...planRows(plans, kind),
    ]);
    checkReservation(action, plans, wallets);
    const where = { spaceId_id: { spaceId, id } };
    if (command.op === "delete") await tx.planItem.delete({ where });
    else {
      const current = plans.find((p) => p.id === id)!;
      const {
        revision,
        payments,
        archived,
        amount,
        installment,
        due,
        funded,
        accountId,
        name,
        created,
      } = current;
      if (command.op === "create") {
        await tx.planItem.create({
          data: {
            id,
            spaceId,
            accountId,
            name,
            kind: current.kind,
            appearance: current.appearance,
            amount,
            installment,
            due,
            funded,
            created,
            revision,
            payments,
            archived,
          },
        });
      } else
        await tx.planItem.update({
          where,
          data: { revision, payments, archived },
        });
    }
    return id;
  }
  if (action.type === "budget") {
    const { id, group, ...data } = action.budget;
    if (group !== kind) throw new BadRequestException();
    changeBudgets(book, action);
    const where = { spaceId_id: { spaceId, id } };
    if (action.remove) await tx.budget.delete({ where });
    else if (action.previous === null)
      await tx.budget.create({ data: { ...data, spaceId, id } });
    else await tx.budget.update({ where, data: { amount: data.amount } });
    return id;
  }
  if (action.type === "account") {
    const { account, original } = action;
    const { id, group, ...data } = account;
    const current = book.accounts.find((a) => a.id === id);
    if (
      group !== kind ||
      (original ? original.id !== id || !current : !!current)
    )
      throw new BadRequestException();
    if (current) checkCurrencyEdit(book, current, account, action.correction);
    const accounts = original
      ? book.accounts.map((a) => (a.id === id ? account : a))
      : [...book.accounts, account];
    balances(accountListSchema.parse(accounts), [
      ...book.entries,
      ...planRows(book.plans, kind),
    ]);
    if (original)
      await tx.account.update({
        where: { spaceId_id: { spaceId, id } },
        data: { ...data, appearance: data.appearance ?? emptyJson },
      });
    else await tx.account.create({ data: { ...data, spaceId, id } });
    return id;
  }
  const newLabel = action.type === "delete" ? undefined : action.newLabel;
  if (newLabel) {
    const row =
      action.type === "add"
        ? action.entry
        : action.type === "edit"
          ? action.fields
          : null;
    if (
      !row ||
      row.to ||
      row.category !== newLabel.name ||
      newLabel.group !== kind ||
      newLabel.kind !== (row.amount > 0 ? "income" : "expense")
    )
      throw new BadRequestException();
    book.labels = labelsSchema.parse([...book.labels, newLabel]);
    await tx.label.create({
      data: { spaceId, kind: newLabel.kind, name: newLabel.name },
    });
  }
  const id = action.type === "add" ? action.entry.id : action.original.id;
  const original = book.entries.find((row) => row.id === id);
  const where = { spaceId_id: { spaceId, id } };
  if (action.type === "delete") {
    if (!original) throw new NotFoundException();
    balances(book.accounts, [
      ...book.entries.filter((row) => row.id !== id),
      ...planRows(book.plans, kind),
    ]);
    await tx.operation.delete({ where });
    return id;
  }
  if (action.type === "edit" && !original) throw new NotFoundException();
  const next = changeEntries(
    book.entries,
    action.type === "add"
      ? {
          type: "add",
          entry: { ...action.entry, group: kind, time: Date.now() },
        }
      : { type: "edit", original: original!, fields: action.fields },
    book.labels,
  );
  balances(book.accounts, [...next, ...planRows(book.plans, kind)]);
  const entry: Entry = next.find((item) => item.id === id)!;
  const data = {
    accountId: entry.accountId,
    amount: entry.amount,
    category: entry.category,
    appearance: entry.appearance ?? emptyJson,
    note: entry.note ?? null,
    targetId: entry.to ?? null,
    received: entry.received ?? null,
  };
  if (action.type === "add")
    await tx.operation.create({
      data: { ...data, id, spaceId, occurredAt: new Date(entry.time) },
    });
  else await tx.operation.update({ where, data });
  return id;
}

export async function mutate(
  db: Database,
  actorId: string,
  body: unknown,
  stars?: Stars,
) {
  return db.$transaction((tx) => mutateInside(tx, actorId, body, stars));
}

export async function mutateInside(
  tx: Transaction,
  actorId: string,
  body: unknown,
  stars?: Stars,
) {
  const parsed = changeSchema.safeParse(body);
  if (!parsed.success) throw new BadRequestException();
  const { spaceId, revision, requestId, action } = parsed.data;
  const fingerprint = digest(JSON.stringify(parsed.data));
  const { space } = await lockSpace(tx, spaceId, actorId);
  const previous = await tx.mutation.findUnique({
    where: { spaceId_actorId_requestId: { spaceId, actorId, requestId } },
  });
  if (previous) {
    if (previous.fingerprint !== fingerprint) throw new ConflictException();
    return { duplicate: true, spaceId };
  }
  let targetId: string;
  // List commands merge against the locked space without changing the
  // financial revision or invalidating an open transaction editor.
  if (action.type === "shopping") {
    if (action.group !== space.kind) throw new BadRequestException();
    const shopping = changeShopping(
      shoppingSchema.parse(space.shopping),
      action.command,
    );
    targetId = action.command.op === "clear" ? spaceId : action.command.id;
    await tx.space.update({ where: { id: spaceId }, data: { shopping } });
  } else {
    if (space.revision !== revision) throw new ConflictException();
    if (
      action.type === "setup" &&
      (space.kind !== "personal" || revision !== 0)
    )
      throw new ConflictException();
    const book = await readSpace(tx, spaceId, space.kind);
    // One lock, request id and revision for the account and optional goal.
    if (action.type === "setup") {
      const { account, plan } = setupChanges(book, action);
      targetId = await write(
        tx,
        spaceId,
        space.kind,
        account,
        actorId,
        book,
        stars,
      );
      if (plan)
        await write(
          tx,
          spaceId,
          space.kind,
          plan,
          actorId,
          { ...book, accounts: [account.account] },
          stars,
        );
    } else {
      targetId = await write(
        tx,
        spaceId,
        space.kind,
        action,
        actorId,
        book,
        stars,
      );
    }
    await tx.space.update({
      where: { id: spaceId },
      data: { revision: { increment: 1 } },
    });
  }
  await tx.mutation.create({
    data: {
      actorId,
      spaceId,
      requestId,
      fingerprint,
      action: action.type,
      targetId,
    },
  });
  return { duplicate: false, spaceId };
}
