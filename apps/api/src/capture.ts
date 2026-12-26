import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { emptyJson, type Database, type Transaction } from "@finlad/database";
import {
  currencySchema,
  localSuggestion,
  suggestionSchema,
} from "@finlad/finance";
import { digest } from "./auth";
import { maxVoiceBytes, type BotCall } from "./bot";
import { answer, parseDraft, writeDraft } from "./draft";
import { reserveAI, type Assistant } from "./suggest";
import type { Stars } from "./stars";

export const aiHelp =
  "ИИ для личного бюджета. После /ai_on голосовые до 30 секунд передаются в OpenAI для распознавания. Для подбора категории туда же уходит описание из голосового, команды «/ai кофе 250» или быстрой команды с телефона. Не называй личные данные. Обычный текст разбирает FinLad. Для записи нужна кнопка подтверждения. Отключить — /ai_off.";
export const voiceSchema = z.object({
  file_id: z.string().min(1).max(512),
  duration: z.int().nonnegative(),
  file_size: z.int().nonnegative().optional(),
});
type Source =
  | {
      kind: "chat";
      telegramId: string;
      messageId: number;
      text: string;
      voice?: z.infer<typeof voiceSchema>;
    }
  | { kind: "shortcut"; shortcutDigest: string; text: string };

function lock(tx: Transaction, id: string) {
  return tx.$queryRaw`SELECT id FROM "Person" WHERE id=${id}::uuid FOR UPDATE`;
}

export async function shortcutKey(
  db: Database,
  personId: string,
  raw: unknown,
  available: boolean,
) {
  const { enable } = z.object({ enable: z.boolean() }).strict().parse(raw);
  if (enable && !available) throw new ConflictException();
  const key = enable ? "fl_" + randomBytes(32).toString("base64url") : null;
  const until = enable ? new Date(Date.now() + 90 * 86400000) : null;
  await db.$transaction(async (tx) => {
    const changed = await tx.person.updateMany({
      where: {
        id: personId,
        deletedAt: null,
        ...(enable && { botStarted: true }),
      },
      data: {
        shortcutDigest: key ? digest(key) : null,
        shortcutUntil: until,
        lastShortcut: null,
      },
    });
    if (!changed.count) throw new ConflictException();
    // Revoking or replacing a key also invalidates a pending confirmation.
    await tx.chatState.updateMany({
      where: { personId },
      data: { captureId: null, expires: null, draft: emptyJson },
    });
  });
  return { key, until };
}

export async function shortcut(
  db: Database,
  header: string | undefined,
  body: unknown,
  bot: BotCall,
  assistant?: Assistant,
  stars?: Stars,
) {
  const key = header?.match(/^Bearer (fl_[a-zA-Z0-9_-]{43})$/)?.[1];
  if (!key) throw new UnauthorizedException();
  const { text } = z
    .object({ text: z.string().trim().min(1).max(140) })
    .strict()
    .parse(body);
  const result = await capture(
    db,
    { kind: "shortcut", shortcutDigest: digest(key), text },
    assistant,
    stars,
  );
  if (!("method" in result)) throw new ConflictException();
  const { method, ...params } = result;
  if (!(await bot("sendMessage", params)))
    throw new ServiceUnavailableException();
  // Never return the confirmation code, wallet names, IDs or a Telegram response.
  return { message: "Проверь сообщение в Telegram." };
}

async function prepare(
  db: Database,
  source: Source,
  assistant?: Assistant,
  stars?: Stars,
) {
  return db.$transaction(async (tx) => {
    const identity =
      source.kind === "chat"
        ? { telegramId: source.telegramId }
        : { shortcutDigest: source.shortcutDigest };
    const owner = await tx.person.findUnique({
      where: identity,
      select: { id: true },
    });
    if (!owner) {
      if (source.kind === "shortcut") throw new UnauthorizedException();
      return {
        reply: answer(Number(source.telegramId), "Сначала отправь /start."),
      };
    }
    const personId = owner.id;
    await lock(tx, personId);
    const me = await tx.person.findUniqueOrThrow({ where: { id: personId } });
    const chatId = Number(me.telegramId);
    if (source.kind === "shortcut") {
      if (
        me.deletedAt ||
        !me.botStarted ||
        me.shortcutDigest !== source.shortcutDigest ||
        !me.shortcutUntil ||
        me.shortcutUntil <= new Date()
      )
        throw new UnauthorizedException();
      if (me.lastShortcut && Date.now() - me.lastShortcut.getTime() < 10000)
        throw new HttpException("Slow down", 429);
      await tx.person.update({
        where: { id: personId },
        data: { lastShortcut: new Date() },
      });
    } else {
      if (me.deletedAt || !me.botStarted)
        return { reply: answer(chatId, "Сначала отправь /start.") };
      const state = await tx.chatState.findUnique({ where: { personId } });
      if (state && state.lastMessage >= BigInt(source.messageId))
        return { reply: { ok: true } };
    }
    const captureId = randomUUID();
    const lastMessage = source.kind === "chat" ? source.messageId : undefined;
    await tx.chatState.upsert({
      where: { personId },
      create: { personId, lastMessage: lastMessage ?? 0, captureId },
      update: { lastMessage, captureId, expires: null, draft: emptyJson },
    });
    if (source.kind === "chat") {
      if (!me.aiConsent) return { reply: answer(chatId, aiHelp) };
      if (
        source.voice &&
        (source.voice.duration > 30 ||
          (source.voice.file_size ?? 0) > maxVoiceBytes)
      )
        return {
          reply: answer(
            chatId,
            "Нужно голосовое до 30 секунд и 1 МБ. Или напиши «кофе 250».",
          ),
        };
    }
    const { space } = await tx.membership.findUniqueOrThrow({
      where: { personId_kind: { personId, kind: "personal" } },
      select: {
        space: {
          select: {
            id: true,
            revision: true,
            accounts: {
              orderBy: [{ name: "asc" }, { id: "asc" }],
              select: { id: true, name: true, currency: true },
            },
          },
        },
      },
    });
    let ai = me.aiConsent ? assistant : undefined;
    if (ai) {
      try {
        await reserveAI(tx, personId, space.id, ai, stars);
      } catch (err) {
        if (
          !(err instanceof HttpException) ||
          ![403, 429].includes(err.getStatus())
        )
          throw err;
        if (source.kind === "chat")
          return {
            reply: answer(
              chatId,
              err instanceof ForbiddenException
                ? "Для ИИ нужен FinLad Plus. Подробности — /plus. Обычный ввод текстом бесплатный."
                : "Лимит ИИ на сегодня исчерпан. Напиши обычным текстом «кофе 250».",
            ),
          };
        ai = undefined;
      }
    }
    return { work: { chatId, personId, captureId, space, ai } };
  });
}

// Commit the high-water mark and reserve quota before any network I/O.
// A later message, revocation or deletion wins even if inference is still running.
export async function capture(
  db: Database,
  source: Source,
  assistant?: Assistant,
  stars?: Stars,
) {
  const job = await prepare(db, source, assistant, stars);
  if (!job.work) return job.reply;
  const { chatId, personId, captureId, space, ai } = job.work;
  let phrase = source.text;
  const active = () =>
    db.chatState.findFirst({
      where: { personId, captureId },
      select: { personId: true },
    });
  if (source.kind === "chat" && source.voice) {
    try {
      phrase = await ai!.voice!(source.voice.file_id);
    } catch {
      if (!(await active())) return { ok: true };
      return answer(
        chatId,
        "Не удалось разобрать голосовое. Напиши, например, «кофе 250». Ничего не записано.",
      );
    }
  }
  if (source.kind === "chat" && source.voice && !(await active()))
    return { ok: true };
  phrase = phrase.trim().replace(/\s+/gu, " ");
  if (/(?:^| )семья(?: |$)|\//iu.test(phrase))
    return answer(
      chatId,
      "Здесь доступна одна личная операция. Для общей напиши боту «семья продукты 500».",
    );
  const parsed = parseDraft(
    phrase,
    space.accounts.map((a) => ({
      ...a,
      currency: currencySchema.parse(a.currency),
    })),
    false,
  );
  if ("error" in parsed) return answer(chatId, parsed.error);
  let guess = localSuggestion(parsed.draft.description);
  if (ai) {
    if (!(await active())) return { ok: true };
    try {
      const suggestion = suggestionSchema.parse(
        await ai.classify(parsed.draft.description),
      );
      if (suggestion !== "unknown") guess = suggestion;
    } catch {
      /* Local category and the exact amount still make a usable draft. */
    }
  }
  return db.$transaction(async (tx) => {
    await lock(tx, personId);
    const state = await tx.chatState.findFirst({
      where: { personId, captureId, person: { deletedAt: null } },
    });
    if (!state) return { ok: true };
    const current = await tx.membership.findFirst({
      where: {
        personId,
        spaceId: space.id,
        kind: "personal",
        space: { revision: space.revision },
      },
    });
    if (!current)
      return answer(chatId, "Бюджет изменился. Отправь операцию снова.");
    const draft = await writeDraft(
      tx,
      personId,
      space.id,
      space.revision,
      false,
      parsed,
      guess,
    );
    return answer(chatId, draft.text, draft.code);
  });
}
