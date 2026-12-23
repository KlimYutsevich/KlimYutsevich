import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database, Transaction } from "@finlad/database";
import { digest } from "./auth";
import { lockSpace } from "./workspaces";

const nickname = z.string().trim().min(1).max(32);
const command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create"), nickname }),
  z.object({
    type: z.literal("join"),
    nickname,
    code: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
  z.object({ type: z.enum(["invite", "cancel", "leave"]), spaceId: z.uuid() }),
  z.object({
    type: z.literal("remove"),
    spaceId: z.uuid(),
    memberId: z.uuid(),
  }),
]);
const clear = { inviteHash: null, inviteUntil: null };

async function ensureAvailable(tx: Transaction, personId: string) {
  await tx.$queryRaw`SELECT id FROM "Person" WHERE id=${personId}::uuid FOR UPDATE`;
  if (
    await tx.membership.findUnique({
      where: { personId_kind: { personId, kind: "family" } },
    })
  )
    throw new ConflictException();
}

export function family(db: Database, personId: string, body: unknown) {
  const action = command.parse(body);
  return db.$transaction(async (tx) => {
    if (action.type === "create") {
      await ensureAvailable(tx, personId);
      const space = await tx.space.create({ data: { kind: "family" } });
      await tx.membership.create({
        data: {
          spaceId: space.id,
          kind: "family",
          personId,
          nickname: action.nickname,
          role: "owner",
        },
      });
      await tx.account.create({
        data: {
          spaceId: space.id,
          id: randomUUID(),
          name: "Общая карта",
          opening: 0,
          kind: "Карта",
          currency: "RUB",
        },
      });
      return { spaceId: space.id };
    }
    if (action.type === "join") {
      await ensureAvailable(tx, personId);
      const inviteHash = digest(action.code);
      const space = await tx.space.findUnique({ where: { inviteHash } });
      if (!space) throw new NotFoundException();
      const spaceId = space.id;
      await tx.$queryRaw`SELECT id FROM "Space" WHERE id=${spaceId}::uuid FOR UPDATE`;
      const used = await tx.space.updateMany({
        where: {
          id: spaceId,
          kind: "family",
          inviteHash,
          inviteUntil: { gt: new Date() },
        },
        data: clear,
      });
      if (!used.count) throw new NotFoundException();
      if (
        await tx.membership.count({
          where: {
            spaceId,
            nickname: { equals: action.nickname, mode: "insensitive" },
          },
        })
      )
        throw new ConflictException();
      await tx.membership.create({
        data: {
          spaceId,
          kind: "family",
          personId,
          nickname: action.nickname,
          role: "member",
        },
      });
      return { spaceId };
    }
    const { spaceId } = action;
    // Keep the same Person → Space lock order as account deletion and the chat.
    if (action.type === "remove" || action.type === "leave") {
      const affected = action.type === "remove" ? action.memberId : personId;
      await tx.$queryRaw`SELECT id FROM "Person" WHERE id=${affected}::uuid FOR UPDATE`;
    }
    const current = await lockSpace(tx, spaceId, personId);
    if (
      current.kind !== "family" ||
      (action.type === "leave"
        ? current.role !== "member"
        : current.role !== "owner")
    )
      throw new ForbiddenException();
    if (action.type === "invite") {
      const code = randomBytes(16).toString("base64url");
      const expires = new Date(Date.now() + 30 * 60_000);
      await tx.space.update({
        where: { id: spaceId },
        data: { inviteHash: digest(code), inviteUntil: expires },
      });
      return { spaceId, code, expires };
    }
    await tx.space.update({ where: { id: spaceId }, data: clear });
    if (action.type === "cancel") return { spaceId };
    const removed = action.type === "remove" ? action.memberId : personId;
    const result = await tx.membership.deleteMany({
      where: { spaceId, personId: removed, role: "member" },
    });
    if (!result.count) throw new NotFoundException();
    await tx.person.update({
      where: { id: removed },
      data: { remindFamily: false },
    });
    return { spaceId, removed };
  });
}
