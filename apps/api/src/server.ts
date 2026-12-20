import "reflect-metadata";
import {
  Controller,
  Module,
  Get,
  Post,
  Body,
  Headers,
  Header,
  HttpException,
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

export async function createServer(db: Database, botToken: string) {
  if (!botToken) throw new Error("TELEGRAM_BOT_TOKEN is required");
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
      return login(db, telegramId(raw, botToken));
    }

    @Post("logout")
    async logout(@Headers("authorization") header: string) {
      const session = await authenticate(db, header);
      await db.session.deleteMany({ where: { digest: session.digest } });
      return { ok: true };
    }

    @Get("book")
    @Header("Cache-Control", "no-store")
    async book(@Headers("authorization") header: string) {
      return snapshot(db, (await authenticate(db, header)).personId);
    }

    @Post("changes")
    async change(
      @Headers("authorization") header: string,
      @Body() body: unknown,
    ) {
      return mutate(db, (await authenticate(db, header)).personId, body);
    }
  }
  @Module({ controllers: [ControllerV1] })
  class ApiModule {}
  const app = await NestFactory.create(ApiModule, {
    logger: false,
    abortOnError: false,
  });
  app.useGlobalFilters(new SafeErrors());
  return app;
}
