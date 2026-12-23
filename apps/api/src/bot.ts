import { ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";

export type BotMethod =
  | "createInvoiceLink"
  | "editUserStarSubscription"
  | "refundStarPayment"
  | "getStarTransactions"
  | "getWebhookInfo"
  | "sendMessage"
  | "getMe";
export type BotCall = (
  method: BotMethod,
  body: Record<string, unknown>,
) => Promise<unknown>;

export function botClient(
  token: string,
  test = false,
  request: typeof fetch = fetch,
): BotCall {
  return async (method, body) => {
    try {
      const result = await request(
        "https://api.telegram.org/bot" +
          token +
          (test ? "/test/" : "/") +
          method,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          redirect: "error",
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!result.ok) throw Error();
      return z
        .object({ ok: z.literal(true), result: z.unknown() })
        .parse(await result.json()).result;
    } catch {
      // Transport errors can contain the bot URL. Do not retain or print them.
      throw new ServiceUnavailableException();
    }
  };
}
