import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { UnauthorizedException } from "@nestjs/common";
import { z } from "zod";
import type { Database, Transaction } from "@finlad/database";

const userSchema = z.object({ id: z.int().positive() });
const ttl = 300;
export function telegramId(
  raw: unknown,
  token: string,
  now = Math.floor(Date.now() / 1000),
) {
  const invalid = new UnauthorizedException();
  if (!token || typeof raw !== "string" || !raw || raw.length > 16384)
    throw invalid;
  const fields = new URLSearchParams(raw);
  if (new Set(fields.keys()).size !== fields.size) throw invalid;
  const hash = fields.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) throw invalid;
  fields.delete("hash");
  fields.sort();
  const check = Array.from(fields, ([key, value]) => key + "=" + value).join(
    "\n",
  );
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) throw invalid;
  const date = Number(fields.get("auth_date"));
  if (!Number.isSafeInteger(date) || now - date > ttl || date > now + 30)
    throw invalid;
  try {
    return userSchema
      .parse(JSON.parse(fields.get("user") ?? "null"))
      .id.toString();
  } catch {
    throw invalid;
  }
}

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function login(db: Database, id: string, source?: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 3600_000);
  const tour = await db.$transaction(async (tx) => {
    const person = await ensurePerson(tx, id, source);
    await tx.session.deleteMany({ where: { expires: { lte: new Date() } } });
    await tx.session.create({
      data: { digest: digest(token), personId: person.id, expires },
    });
    return !person.tourDone;
  });
  return { token, expires, tour };
}

export async function authenticate(db: Database, header?: string) {
  const token = header?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!token) throw new UnauthorizedException();
  const session = await db.session.findUnique({
    where: { digest: digest(token) },
  });
  if (!session || session.expires.getTime() <= Date.now())
    throw new UnauthorizedException();
  return session;
}

export async function ensurePerson(
  tx: Transaction,
  id: string,
  parameter?: string,
  chat = false,
) {
  // Serialise first login for this user, including creation of the default wallet.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${BigInt(id)}::bigint)`;
  const existing = await tx.person.findUnique({ where: { telegramId: id } });
  const now = new Date();
  const updates = {
    lastActive: now,
    deletedAt: null,
    ...(chat ? { botStarted: true } : {}),
  };
  let person;
  if (existing)
    person = await tx.person.update({
      where: { id: existing.id },
      data: updates,
    });
  else {
    const code = parameter?.startsWith("ref_") ? parameter.slice(4) : "";
    const referrer = z.uuid().safeParse(code).success
      ? await tx.person.findUnique({
          where: { inviteCode: code, deletedAt: null },
          select: { id: true },
        })
      : null;
    const source = referrer
      ? "referral"
      : !parameter
        ? "direct"
        : /^src_[A-Za-z0-9_-]{1,48}$/.test(parameter)
          ? parameter
          : "unknown";
    person = await tx.person.create({
      data: {
        ...updates,
        telegramId: id,
        registered: now,
        source,
        channel: chat ? "chat" : "app",
        referrerId: referrer?.id,
      },
    });
  }
  const member = await tx.membership.findUnique({
    where: { personId_kind: { personId: person.id, kind: "personal" } },
  });
  if (!member) {
    const space = await tx.space.create({ data: { kind: "personal" } });
    await tx.membership.create({
      data: {
        role: "owner",
        personId: person.id,
        kind: "personal",
        spaceId: space.id,
      },
    });
    await tx.account.create({
      data: {
        spaceId: space.id,
        id: crypto.randomUUID(),
        name: "Основная карта",
        opening: 0,
        kind: "Карта",
        currency: "RUB",
      },
    });
  }
  return person;
}
