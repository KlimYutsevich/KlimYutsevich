import { ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";

export type BotMethod =
  | "createInvoiceLink"
  | "editUserStarSubscription"
  | "refundStarPayment"
  | "getStarTransactions"
  | "getWebhookInfo"
  | "sendMessage"
  | "getFile"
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

export const maxVoiceBytes = 1_048_576;
export async function voiceFile(
  token: string,
  fileId: string,
  test = false,
  request: typeof fetch = fetch,
) {
  try {
    const file = z
      .object({
        file_path: z.string().regex(/^voice\/[A-Za-z0-9_-]+\.(?:oga|ogg)$/i),
        file_size: z.int().positive().max(maxVoiceBytes).optional(),
      })
      .parse(
        await botClient(token, test, request)("getFile", { file_id: fileId }),
      );
    const result = await request(
      "https://api.telegram.org/file/bot" +
        token +
        (test ? "/test/" : "/") +
        file.file_path,
      {
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      },
    );
    if (
      !result.ok ||
      !result.body ||
      Number(result.headers.get("content-length")) > maxVoiceBytes
    )
      throw Error();
    const reader = result.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxVoiceBytes) {
        await reader.cancel();
        throw Error();
      }
      parts.push(value);
    }
    const audio = Buffer.concat(parts);
    if (
      audio.toString("ascii", 0, 4) !== "OggS" ||
      !audio.subarray(0, 128).includes("OpusHead")
    )
      throw Error();
    return new Blob([audio], { type: "audio/ogg" });
  } catch {
    throw new ServiceUnavailableException();
  }
}
