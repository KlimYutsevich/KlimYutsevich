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
