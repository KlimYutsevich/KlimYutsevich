import { botClient } from "./bot";
import { shortcut, shortcutKey } from "./capture";
import { information } from "./legal";
import { security } from "./protection";
import { erase } from "./privacy";
import { profile, setPreferences, dashboard } from "./audience";
import { chatReply, type ChatOptions } from "./chat";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { type Assistant, suggest } from "./suggest";
import "reflect-metadata";
import {
  receipts,
  changeRenewal,
  invoice,
  telegramUpdate,
  type Stars,
} from "./stars";
import { family } from "./family";
import { liveUpdates } from "./live";
import {
  Controller,
  Module,
  Get,
  Post,
  Body,
  Headers,
  Header,
  HttpCode,
  HttpException,
  ForbiddenException,
  Catch,
  type ExceptionFilter,
  type ArgumentsHost,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { Database } from "@finlad/database";
import { StaleEntry } from "@finlad/finance";
import { ZodError } from "zod";
import { authenticate, login, telegramId } from "./auth";
import { mutate, snapshot } from "./workspaces";

@Catch()
class SafeErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const code =
      error instanceof HttpException
        ? error.getStatus()
        : error instanceof StaleEntry
          ? 409
          : error instanceof ZodError ||
              error instanceof RangeError ||
              (error instanceof Error &&
                [
                  "Unknown category",
                  "Invalid posting",
                  "Invalid transfer",
                  "Invalid exchange",
                  "Missing destination",
                ].includes(error.message))
            ? 400
            : 500;
    host.switchToHttp().getResponse().status(code).json({ status: code });
  }
}

export async function createServer(
  db: Database,
  botToken: string,
  stars?: Stars,
  assistant?: Assistant,
  chat: ChatOptions | undefined = stars,
) {
  const bot =
    stars?.bot ?? botClient(botToken, process.env.FINLAD_TELEGRAM_TEST === "1");
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is required");
  const { protect, socket } = security(chat?.secret ?? stars?.secret);
  const { io, notify } = liveUpdates(db, socket);
  async function billingChanged(personId: string) {
    io.to(personId).emit("refresh");
    const buyer = await db.person.findUnique({
      where: { id: personId },
      select: { referrerId: true },
    });
    if (buyer?.referrerId) io.to(buyer.referrerId).emit("refresh");
    const family = await db.membership.findFirst({
      where: { personId, kind: "family", role: "owner" },
    });
    if (family) await notify(family.spaceId);
  }
  @Controller("api")
  class ControllerV1 {
    @Get("health")
    async health() {
      await db.$queryRaw`SELECT 1`;
      return { ok: true };
    }

    @Post("session")
    @Header("Cache-Control", "no-store")
    start(@Body("initData") raw: unknown) {
      const id = telegramId(raw, botToken);
      // Use the signed field only. Never accept query-string campaign overrides.
      return login(
        db,
        id,
        new URLSearchParams(raw as string).get("start_param") ?? undefined,
      );
    }

    @Post("tour/finish")
    async finishTour(@Headers("authorization") header: string) {
      const { personId } = await authenticate(db, header);
      await db.person.updateMany({
        where: { id: personId, deletedAt: null, tourDone: false },
        data: { tourDone: true },
      });
      return { ok: true };
    }

    @Get("profile")
    async preferences(@Headers("authorization") header: string) {
      return profile(
        db,
        (await authenticate(db, header)).personId,
        chat,
        stars,
        !!assistant?.voice,
      );
    }
    @Post("shortcut/key")
    async key(@Headers("authorization") header: string, @Body() body: unknown) {
      return shortcutKey(
        db,
        (await authenticate(db, header)).personId,
        body,
        !!chat?.base,
      );
    }
    @Post("shortcut")
    async dictation(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      if (!chat?.base) throw new ForbiddenException();
      return shortcut(db, header, body, bot, assistant, stars);
    }
    @Post("reminders")
    async reminders(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      return setPreferences(
        db,
        (await authenticate(db, header)).personId,
        body,
        chat,
      );
    }
    @Post("admin/overview")
    async overview(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      return dashboard(
        db,
        (await authenticate(db, header)).personId,
        body,
        stars,
      );
    }
    @Post("account/delete")
    async remove(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      const { personId } = await authenticate(db, header);
      const familyId = await erase(db, personId, body);
      io.in(personId).disconnectSockets(true);
      if (familyId) await notify(familyId);
      return { deleted: true };
    }
    @Post("logout")
    async logout(@Headers("authorization") header: string) {
      const session = await authenticate(db, header);
      await db.session.deleteMany({ where: { digest: session.digest } });
      io.in(session.digest).disconnectSockets(true);
      return { ok: true };
    }

    @Post("family")
    @Header("Cache-Control", "no-store")
    async household(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      const result = await family(
        db,
        (await authenticate(db, header)).personId,
        body,
      );
      await notify(result.spaceId, result.removed);
      return { code: result.code, expires: result.expires };
    }

    @Get("book")
    @Header("Cache-Control", "no-store")
    async book(@Headers("authorization") header: string) {
      const book = await snapshot(
        db,
        (await authenticate(db, header)).personId,
        stars,
      );
      return { ...book, ai: !!assistant, review: !!assistant?.review };
    }

    @Post("suggest")
    @Header("Cache-Control", "no-store")
    async suggestion(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      return suggest(
        db,
        (await authenticate(db, header)).personId,
        body,
        assistant,
        stars,
      );
    }
    @Post("billing/invoice")
    @Header("Cache-Control", "no-store")
    async buy(@Headers("authorization") header: string, @Body() body: unknown) {
      return invoice(
        db,
        (await authenticate(db, header)).personId,
        body,
        stars,
      );
    }
    @Get("billing/receipts")
    @Header("Cache-Control", "no-store")
    async payments(@Headers("authorization") header: string) {
      return receipts(db, (await authenticate(db, header)).personId);
    }
    @Post("billing/renewal")
    @Header("Cache-Control", "no-store")
    async renewal(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      const session = await authenticate(db, header);
      const result = await changeRenewal(db, session.personId, body, stars);
      await billingChanged(session.personId);
      return result;
    }
    @Post("telegram")
    @HttpCode(200)
    async update(
      @Headers("x-telegram-bot-api-secret-token") secret: string | undefined,
      @Body() body: unknown,
    ) {
      if (chat && body && typeof body === "object" && "message" in body) {
        const m = body.message;
        if (
          m &&
          typeof m === "object" &&
          ("text" in m || "voice" in m) &&
          !("successful_payment" in m) &&
          !("refunded_payment" in m)
        ) {
          if (secret !== chat.secret) throw new ForbiddenException();
          const response = await chatReply(
            db,
            m,
            chat,
            stars,
            notify,
            assistant,
          );
          // Voice recognition can outlive Telegram's webhook connection. Deliver
          // directly in that case, never both directly and as a webhook answer.
          if ("voice" in m && "method" in response) {
            const { method, ...params } = response;
            await bot("sendMessage", params);
            return { ok: true };
          }
          return response;
        }
      }
      if (!stars && chat && secret === chat.secret) return { ok: true };
      return telegramUpdate(db, secret, body, stars, billingChanged);
    }

    @Post("changes")
    async change(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      const { spaceId, duplicate } = await mutate(
        db,
        (await authenticate(db, header)).personId,
        body,
        stars,
      );
      if (!duplicate) await notify(spaceId);
      return { duplicate };
    }
  }
  @Controller()
  class PublicPages {
    @Get("privacy")
    @Header("Content-Type", "text/html; charset=utf-8")
    privacy() {
      return information("privacy", chat, stars);
    }
    @Get("terms")
    @Header("Content-Type", "text/html; charset=utf-8")
    terms() {
      return information("terms", chat, stars);
    }
  }
  @Module({ controllers: [ControllerV1, PublicPages] })
  class ApiModule {}
  const app = await NestFactory.create<NestExpressApplication>(ApiModule, {
    logger: false,
    abortOnError: false,
  });
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  app.use(protect);
  app.useBodyParser("json", { limit: "64kb", inflate: false });
  io.attach(app.getHttpServer());
  app.useGlobalFilters(new SafeErrors());
  return app;
}
