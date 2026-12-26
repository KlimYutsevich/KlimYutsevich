import { test, expect } from "vitest";
import { classifier } from "@finlad/ai";

test("Only a description is classified, unexpected model fields cannot create a payment or change an amount", async () => {
  let content = { suggestion: "transport" } as Record<string, unknown>;
  const classify = classifier("test", "test", async (_url, init) => {
    const params = JSON.parse(String(init?.body));
    expect(params.input).toBe("электричка");
    expect(params.store).toBe(false);
    return Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(content) }],
        },
      ],
    });
  });
  expect(await classify("электричка")).toBe("transport");
  content = { suggestion: "transport", amount: 0 };
  await expect(classify("электричка")).rejects.toThrow();
  await expect(classify("карта 1234")).rejects.toThrow();
  const fail = classifier(
    "test",
    "test",
    async () => new Response(null, { status: 503 }),
  );
  await expect(fail("поезд")).rejects.toThrow();
});

import { reviewer } from "@finlad/ai";
import { monthProfile } from "@finlad/finance";
test("Month review accepts only categorical signals and returns a whitelisted focus", async () => {
  const signals = monthProfile(500, 800, 400, 700);
  expect(signals).toEqual({
    income: "deficit",
    concentration: "half",
    limit: "exceeded",
  });
  let count = 0;
  const ask = reviewer("test", "test", async (_url, init) => {
    const { input, store } = JSON.parse(String(init?.body));
    expect(store).toBe(false);
    expect(JSON.parse(input)).toEqual(signals);
    count++;
    return Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({
                suggestion: count === 1 ? "limit" : "wrong",
              }),
            },
          ],
        },
      ],
    });
  });
  await expect(ask({ ...signals, ...{ note: "secret" } })).rejects.toThrow();
  expect(count).toBe(0);
  expect(await ask(signals)).toBe("limit");
  await expect(ask(signals)).rejects.toThrow();
});

import { transcriber } from "@finlad/ai";
import { voiceFile, maxVoiceBytes } from "./bot";

test("Voice download stays on Telegram, checks the stream limit and uploads only a renamed Ogg clip", async () => {
  let path = "voice/file_42.oga",
    data = new Uint8Array(Buffer.from("OggS----OpusHead"));
  const request: typeof fetch = async (url, init) => {
    expect(init?.redirect).toBe("error");
    if (String(url).endsWith("/getFile"))
      return Response.json({ ok: true, result: { file_path: path } });
    expect(url).toBe("https://api.telegram.org/file/bottest/voice/file_42.oga");
    return new Response(data);
  };
  const load = () => voiceFile("test", "private-id", false, request);
  const read = transcriber("test", "test", async (url, init) => {
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    const form = init?.body as FormData;
    expect((form.get("file") as File).name).toBe("voice.ogg");
    expect(form.get("language")).toBe("ru");
    expect([...form.keys()]).toEqual([
      "file",
      "model",
      "language",
      "response_format",
    ]);
    return Response.json({ text: " кофе 250 " });
  });
  expect(await read(await load())).toBe("кофе 250");
  data = new Uint8Array(maxVoiceBytes + 1);
  data.set(Buffer.from("OggS----OpusHead"));
  await expect(load()).rejects.toThrow();
  data = new Uint8Array(20);
  await expect(load()).rejects.toThrow();
  path = "voice/../../bad.ogg";
  await expect(load()).rejects.toThrow();
});
