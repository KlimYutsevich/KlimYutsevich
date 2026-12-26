import { ConflictException, ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import type { Database, Transaction } from "@finlad/database";
import { lockSpace } from "./workspaces";
import { randomUUID } from "node:crypto";

const confirm = z
  .object({
    confirmation: z.literal("УДАЛИТЬ"),
    personalId: z.uuid(),
    revision: z.int().nonnegative(),
    family: z
      .object({
        id: z.uuid(),
        revision: z.int().nonnegative(),
        successor: z.uuid().nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();

async function removeSpace(tx: Transaction, spaceId: string) {
  // Explicit ordering handles the restrictive destination FK of transfers.
  await tx.operation.deleteMany({ where: { spaceId } });
  await tx.space.delete({ where: { id: spaceId } });
}

export async function erase(db: Database, personId: string, body: unknown) {
  const input = confirm.parse(body);
  return db.$transaction(
    async (tx) => {
      const user = await tx.person.findUniqueOrThrow({
        where: { id: personId },
      });
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${BigInt(user.telegramId)}::bigint)`;
      await tx.$queryRaw`SELECT id FROM "Person" WHERE id=${personId}::uuid FOR UPDATE`;
      const personal = await lockSpace(tx, input.personalId, personId);
      if (personal.kind !== "personal" || personal.role !== "owner")
        throw new ForbiddenException();
      if (personal.space.revision !== input.revision)
        throw new ConflictException();
      const shared = await tx.membership.findUnique({
        where: { personId_kind: { personId, kind: "family" } },
      });
      if (shared?.spaceId !== input.family?.id) throw new ConflictException();
      let remainingFamily: string | undefined;
      if (shared && input.family) {
        const spaceId = shared.spaceId;
        const current = await lockSpace(tx, spaceId, personId);
        if (current.space.revision !== input.family.revision)
          throw new ConflictException();
        const others = await tx.membership.findMany({
          where: { spaceId, personId: { not: personId } },
        });
        if (current.role === "owner" && !others.length) {
          if (input.family.successor) throw new ConflictException();
          await removeSpace(tx, spaceId);
        } else {
          // The unique owner index is immediate. The transaction rolls back on invalid successors.
          await tx.membership.delete({
            where: { personId_spaceId: { personId, spaceId } },
          });
          if (current.role === "owner") {
            const successor = others.find(
              (m) => m.personId === input.family!.successor,
            );
            if (!successor) throw new ConflictException();
            await tx.membership.update({
              where: {
                personId_spaceId: { spaceId, personId: successor.personId },
              },
              data: { role: "owner" },
            });
          } else if (input.family.successor) throw new ForbiddenException();
          await tx.space.update({
            where: { id: spaceId },
            data: {
              revision: { increment: 1 },
              inviteHash: null,
              inviteUntil: null,
            },
          });
          remainingFamily = spaceId;
        }
      }
      await removeSpace(tx, input.personalId);
      await tx.mutation.deleteMany({ where: { actorId: personId } });
      await tx.session.deleteMany({ where: { personId } });
      await tx.chatState.deleteMany({ where: { personId } });
      await tx.aiUsage.deleteMany({ where: { personId } });
      await tx.person.updateMany({
        where: { referrerId: personId },
        data: { referrerId: null },
      });
      await tx.starOrder.deleteMany({
        where: { personId, checkout: null, charges: { none: {} } },
      });
      if (await tx.starOrder.count({ where: { personId } })) {
        // Payment support must still be able to reconcile a refund or late receipt.
        await tx.person.update({
          where: { id: personId },
          data: {
            deletedAt: new Date(),
            lastActive: null,
            registered: null,
            tourDone: false,
            source: "legacy",
            channel: "unknown",
            referrerId: null,
            inviteCode: randomUUID(),
            botStarted: false,
            remind: false,
            remindFamily: false,
            lastDigest: null,
            daily: false,
            lastDaily: null,
            aiConsent: false,
            shortcutDigest: null,
            shortcutUntil: null,
            lastShortcut: null,
            delivery: null,
            zone: "UTC",
            remindHour: 9,
            remindLead: 1,
          },
        });
      } else await tx.person.delete({ where: { id: personId } });
      return remainingFamily;
    },
    { timeout: 10000 },
  );
}
