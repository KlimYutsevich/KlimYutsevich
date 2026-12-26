import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { connect } from "@finlad/database";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { sendReminders } from "../src/reminders";
import { createServer } from "../src/server";

const db = connect(process.env.DATABASE_URL ?? "");
const key = randomBytes(32).toString("hex");
let app: Awaited<ReturnType<typeof createServer>>;
let origin: string;
const invoices: Record<string, unknown>[] = [];
const commands: { method: string; params: Record<string, unknown> }[] = [];
let allowRenewal = true;
const transcribe = vi.fn(
  async (_id: string) => "электричка двести пятьдесят рублей",
);
const descriptions: string[] = [];
const stars = {
  async bot(method: string, params: Record<string, unknown>) {
    commands.push({ method, params });
    return allowRenewal;
  },
  free: 1,
  price: 50,
  secret: randomBytes(32).toString("hex"),
  terms: "https://example.org/terms",
  support: "test_support",
  base: "https://example.org",
  async invoice(params: Record<string, unknown>) {
    invoices.push(params);
    return "https://t.me/$test_invoice";
  },
};

beforeAll(async () => {
  app = await createServer(db, key, stars, {
    daily: 1,
    voice: transcribe,
    review: async () => "category",
    classify: async (description) => {
      descriptions.push(description);
      if (description !== "электричка") throw new Error("Unexpected input");
      return "transport";
    },
  });
  await app.listen(0, "127.0.0.1");
  origin = await app.getUrl();
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
});

function call(endpoint: string, token?: string, data?: unknown) {
  return fetch(origin + "/api/" + endpoint, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
  });
}

async function start(id: number, parameter?: string) {
  const fields = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id }),
  });
  if (parameter) {
    fields.set("start_param", parameter);
    fields.sort();
  }
  const secret = createHmac("sha256", "WebAppData").update(key).digest();
  const check = Array.from(fields, ([k, v]) => k + "=" + v).join("\n");
  fields.append(
    "hash",
    createHmac("sha256", secret).update(check).digest("hex"),
  );
  const response = await call("session", undefined, {
    initData: fields.toString(),
  });
  expect(response.status).toBe(201);
  return (await response.json()).token as string;
}

async function personal(token: string) {
  const response = await call("book", token);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  return body.spaces[0];
}

test("API rejects unsigned access and revokes sessions", async () => {
  expect((await call("health")).status).toBe(200);
  expect((await call("book")).status).toBe(401);
  expect(
    (await call("session", undefined, { initData: "invalid" })).status,
  ).toBe(401);
  const token = await start(501);
  expect((await call("logout", token, {})).status).toBe(201);
  expect((await call("book", token)).status).toBe(401);
});

test("Concurrent writes, scope, rollback and request replay", async () => {
  const token = await start(502);
  const foreign = await start(503);
  const one = await personal(token);
  const other = await personal(foreign);
  expect(one.accounts[0].opening).toBe(0);
  expect(one.entries).toHaveLength(0);
  const entry = {
    id: randomUUID(),
    accountId: one.accounts[0].id,
    category: "Кафе",
    amount: -100,
  };
  const request = {
    requestId: randomUUID(),
    spaceId: one.id,
    revision: 0,
    action: { type: "add", entry },
  };
  expect((await call("changes", foreign, request)).status).toBe(404);
  const responses = await Promise.all([
    call("changes", token, request),
    call("changes", token, request),
  ]);
  expect(responses.map((r) => r.status)).toEqual([201, 201]);
  expect(
    (await Promise.all(responses.map((r) => r.json())))
      .map((x) => x.duplicate)
      .sort(),
  ).toEqual([false, true]);
  expect((await personal(token)).entries).toHaveLength(1);
  expect((await personal(foreign)).entries).toHaveLength(0);
  expect(
    (await call("changes", token, { ...request, requestId: randomUUID() }))
      .status,
  ).toBe(409);
  expect(
    (
      await call("changes", token, {
        ...request,
        action: { type: "add", entry: { ...entry, amount: -4 } },
      })
    ).status,
  ).toBe(409);

  const invalid = {
    type: "add",
    entry: {
      ...entry,
      id: randomUUID(),
      accountId: other.accounts[0].id,
      category: "Спорт",
    },
    newLabel: { kind: "expense", group: "personal", name: "Спорт" },
  };
  const update = (revision: number, action: unknown) =>
    call("changes", token, {
      spaceId: one.id,
      revision,
      action,
      requestId: randomUUID(),
    });
  expect((await update(1, invalid)).status).toBe(400);
  expect((await personal(token)).labels).toHaveLength(0);
  const fix = {
    type: "edit",
    original: { id: entry.id },
    fields: { ...entry, amount: -150 },
  };
  const race = await Promise.all([update(1, fix), update(1, fix)]);
  expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
  expect((await personal(await start(502))).entries[0].amount).toBe(-150);
  const account = {
    ...one.accounts[0],
    name: "USD",
    currency: "USD",
    id: randomUUID(),
  };
  expect(
    (await update(2, { type: "account", account, original: null })).status,
  ).toBe(201);
  const transfer = {
    ...entry,
    id: randomUUID(),
    category: "Перевод",
    to: account.id,
    amount: -91000,
    received: 1000,
  };
  expect((await update(3, { type: "add", entry: transfer })).status).toBe(201);
  expect((await personal(token)).entries[0]).toMatchObject(transfer);
  expect(
    (await update(4, { type: "delete", original: { id: entry.id } })).status,
  ).toBe(201);
  expect((await personal(token)).entries).toHaveLength(1);
}, 15000);

test("Family invitation is single-use, private accounts stay separate and revocation is immediate", async () => {
  const [owner, a, b] = await Promise.all([start(801), start(802), start(803)]);
  const book = async (token: string) =>
    (await (await call("book", token)).json()).spaces;
  const familySpace = async (token: string) =>
    (await book(token)).find((s: { kind: string }) => s.kind === "family");
  const create = await call("family", owner, { type: "create", nickname: "А" });
  expect(create.status).toBe(201);
  const spaceId = (await familySpace(owner)).id;
  const invite = async () =>
    (await (await call("family", owner, { type: "invite", spaceId })).json())
      .code;
  const join = (token: string, code: string) =>
    call("family", token, { type: "join", nickname: "Б", code });
  const stale = await invite();
  const code = await invite();
  expect((await join(a, stale)).status).toBe(404);
  const attempts = await Promise.all([join(a, code), join(b, code)]);
  expect(attempts.map((x) => x.status).sort()).toEqual([201, 404]);
  const member = attempts[0].ok ? a : b;
  const shared = await familySpace(member);
  expect(shared.members.length).toBe(2);
  expect(
    (await call("family", member, { type: "invite", spaceId })).status,
  ).toBe(403);
  const request = {
    requestId: randomUUID(),
    spaceId,
    revision: 0,
    action: {
      type: "add",
      entry: {
        accountId: shared.accounts[0].id,
        id: randomUUID(),
        category: "Кафе",
        amount: -421,
      },
    },
  };
  expect((await call("changes", member, request)).status).toBe(201);
  expect((await familySpace(owner)).entries[0].amount).toBe(-421);
  const memberTelegramId = member === a ? 802 : 803;
  await telegramText(memberTelegramId, "/start", 1);
  const reminder = {
    remind: true,
    family: true,
    zone: "Europe/Minsk",
    hour: 10,
    lead: 3,
  };
  expect((await call("reminders", member, reminder)).status).toBe(201);
  const memberId = shared.members.find((m: { self: boolean }) => m.self).id;
  expect(
    (await call("family", owner, { type: "remove", memberId, spaceId })).status,
  ).toBe(201);
  expect(await familySpace(member)).toBeUndefined();
  expect(await (await call("profile", member)).json()).toMatchObject({
    family: false,
    remind: true,
  });
  expect((await call("reminders", member, reminder)).status).toBe(409);
  await telegramText(memberTelegramId, "/stop", 2);
  expect((await call("changes", member, request)).status).toBe(404);
  expect((await join(member, code)).status).toBe(404);
  const expired = await invite();
  await db.space.update({
    where: { id: spaceId },
    data: { inviteUntil: new Date(0) },
  });
  expect((await join(member, expired)).status).toBe(404);
  const canceled = await invite();
  await call("family", owner, { type: "cancel", spaceId });
  expect((await join(member, canceled)).status).toBe(404);
  expect((await join(member, await invite())).status).toBe(201);
  expect(
    (await call("family", member, { type: "leave", spaceId })).status,
  ).toBe(201);
  expect(await familySpace(member)).toBeUndefined();
}, 20000);

test("Monthly limits enforce membership, validation, uniqueness, revision and persistence", async () => {
  const token = await start(631);
  const other = await start(632);
  const { id: spaceId } = await personal(token);
  const budget = {
    id: randomUUID(),
    group: "personal",
    category: "",
    currency: "RUB",
    amount: 230050,
    month: "2026-03",
  };
  const action = { type: "budget", budget, previous: null, remove: false };
  const create = { requestId: randomUUID(), revision: 0, spaceId, action };
  function send(revision: number, patch: object) {
    return call("changes", token, {
      spaceId,
      requestId: randomUUID(),
      revision,
      action: { ...action, ...patch },
    });
  }
  expect((await call("changes", other, create)).status).toBe(404);
  for (const patch of [
    { group: "family" },
    { category: "Зарплата" },
    { amount: 0 },
    { currency: "EUR" },
    { month: "2026-13" },
  ]) {
    expect((await send(0, { budget: { ...budget, ...patch } })).status).toBe(
      400,
    );
  }
  expect((await call("changes", token, create)).status).toBe(201);
  expect((await (await call("changes", token, create)).json()).duplicate).toBe(
    true,
  );
  expect((await personal(other)).budgets).toEqual([]);
  expect((await personal(await start(631))).budgets).toEqual([budget]);
  expect(
    (await send(1, { budget: { ...budget, id: randomUUID() } })).status,
  ).toBe(409);
  expect((await send(1, { previous: 1, remove: true })).status).toBe(409);
  const updated = { ...budget, amount: 10001 };
  expect(
    (await send(1, { previous: budget.amount, budget: updated })).status,
  ).toBe(201);
  expect(
    (await send(1, { previous: budget.amount, remove: true })).status,
  ).toBe(409);
  expect((await personal(token)).budgets).toEqual([updated]);
  expect(
    (await send(2, { previous: updated.amount, budget: updated, remove: true }))
      .status,
  ).toBe(201);
  expect((await personal(token)).budgets).toEqual([]);
}, 20000);

test("Only members can create or settle a plan, payments survive retries and a fresh session", async () => {
  const token = await start(640),
    other = await start(641);
  const a = await personal(token),
    b = await personal(other);
  const id = randomUUID();
  const base = { type: "plan", group: "personal", id };
  const command = {
    op: "create",
    kind: "borrow",
    appearance: { icon: "wallet", color: "blue" },
    accountId: a.accounts[0].id,
    amount: 4000,
    installment: 0,
    due: "2027-01-30",
    name: "Заём",
    funded: true,
  };
  const request = (revision: number, command: object) => ({
    spaceId: a.id,
    requestId: randomUUID(),
    revision,
    action: { ...base, revision, command },
  });
  expect(
    (
      await call(
        "changes",
        token,
        request(0, { ...command, accountId: b.accounts[0].id }),
      )
    ).status,
  ).toBe(400);
  expect((await call("changes", token, request(0, command))).status).toBe(201);
  expect((await personal(other)).plans).toEqual([]);
  const pay = { op: "pay", amount: 1500, interest: 0 };
  const body = request(1, pay);
  body.action.revision = 0;
  expect((await call("changes", other, body)).status).toBe(404);
  expect((await call("changes", token, body)).status).toBe(201);
  expect((await (await call("changes", token, body)).json()).duplicate).toBe(
    true,
  );
  const wrong = request(2, { ...pay, amount: 2501 });
  wrong.action.revision = 1;
  expect((await call("changes", token, wrong)).status).toBe(400);
  const newBook = await personal(await start(640));
  expect(newBook.plans[0].appearance).toEqual(command.appearance);
  expect(newBook.plans[0].payments).toEqual([
    expect.objectContaining({ amount: 1500, interest: 0 }),
  ]);
  const undo = request(2, { op: "undo" });
  undo.action.revision = 1;
  expect((await call("changes", token, undo)).status).toBe(201);
  expect((await personal(token)).plans[0].payments).toEqual([]);
  const cancel = request(3, { op: "delete" });
  cancel.action.revision = 2;
  expect((await call("changes", token, cancel)).status).toBe(201);
  expect((await personal(token)).plans).toEqual([]);
});

test("Only a confirmed Stars receipt grants Plus. Renewals, replay, refunds and expiry preserve existing records", async () => {
  const id = 917;
  const token = await start(id);
  const own = await personal(token);
  const chargeId = randomUUID();
  const post = (body: unknown, secret = stars.secret) =>
    fetch(origin + "/api/telegram", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-telegram-bot-api-secret-token": secret,
      },
      body: JSON.stringify(body),
    });
  const active = async () => (await personal(token)).access.plus;
  const create = (revision: number) =>
    call("changes", token, {
      spaceId: own.id,
      revision,
      requestId: randomUUID(),
      action: {
        type: "plan",
        id: randomUUID(),
        group: "personal",
        revision: 0,
        command: {
          op: "create",
          name: "Музыка",
          accountId: own.accounts[0].id,
          kind: "bill",
          amount: 100,
          due: "2027-01-30",
          funded: false,
          installment: 0,
        },
      },
    });
  const phrase = { spaceId: own.id, consent: true, description: "электричка" };
  const review = {
    spaceId: own.id,
    consent: true,
    profile: { income: "covered", concentration: "spread", limit: "none" },
  };
  expect((await call("suggest", token, review)).status).toBe(403);
  expect((await call("suggest", token, phrase)).status).toBe(403);
  expect((await create(0)).status).toBe(201);
  expect((await create(1)).status).toBe(403);
  expect((await call("billing/invoice", undefined, {})).status).toBe(401);
  expect(
    (
      await call("billing/invoice", token, {
        price: 1,
        terms: stars.terms,
        consent: true,
      })
    ).status,
  ).toBe(409);
  expect((await call("billing/invoice", token, { price: 50 })).status).toBe(
    400,
  );
  expect(
    (
      await call("billing/invoice", token, {
        price: 50,
        terms: "https://other.example/",
        consent: true,
      })
    ).status,
  ).toBe(409);
  expect(invoices).toHaveLength(0);
  expect(
    (
      await call("billing/invoice", token, {
        price: 50,
        terms: stars.terms,
        consent: true,
      })
    ).status,
  ).toBe(201);
  expect(invoices[0]).toMatchObject({
    currency: "XTR",
    prices: [{ amount: 50 }],
    subscription_period: 2592000,
  });
  const data = {
    invoice_payload: invoices[0].payload,
    total_amount: 50,
    currency: "XTR",
  };
  const checkout = { ...data, id: "preview", from: { id } };
  expect((await post({ pre_checkout_query: checkout }, "bad")).status).toBe(
    403,
  );
  for (const patch of [
    { from: { id: 123 } },
    { total_amount: 1 },
    { currency: "USD" },
  ]) {
    expect(
      (
        await (
          await post({ pre_checkout_query: { ...checkout, ...patch } })
        ).json()
      ).ok,
    ).toBe(false);
  }
  expect(
    await (await post({ pre_checkout_query: checkout })).json(),
  ).toMatchObject({ ok: true, method: "answerPreCheckoutQuery" });
  expect(await active()).toBe(false);
  expect((await personal(token)).access.pending).toBe(true);
  const now = Math.floor(Date.now() / 1000);
  const receipt = {
    ...data,
    telegram_payment_charge_id: chargeId,
    subscription_expiration_date: now + 2592000,
    is_recurring: true,
  };
  const notify = (payment: object, refund = false, actor = id) =>
    post({
      message: {
        chat: { id: actor },
        [refund ? "refunded_payment" : "successful_payment"]: payment,
      },
    });
  expect((await notify(receipt, false, id + 1)).status).toBe(400);
  expect((await notify({ ...receipt, total_amount: 51 })).status).toBe(400);
  expect(await active()).toBe(false);
  expect((await notify(receipt)).status).toBe(200);
  expect((await notify(receipt)).status).toBe(200);
  expect(await active()).toBe(true);
  expect(
    (
      await call("billing/invoice", token, {
        price: 50,
        terms: stars.terms,
        consent: true,
      })
    ).status,
  ).toBe(409);
  stars.price = 99;
  try {
    expect((await personal(token)).access.price).toBe(50);
    expect((await personal(await start(898))).access.price).toBe(99);
  } finally {
    stars.price = 50;
  }
  expect(
    (await call("suggest", token, { ...phrase, consent: false })).status,
  ).toBe(400);
  expect(
    (await call("suggest", token, { ...phrase, description: "карта 123" }))
      .status,
  ).toBe(400);
  expect(
    (await call("suggest", token, { ...phrase, amount: 123 })).status,
  ).toBe(400);
  expect((await call("suggest", await start(918), phrase)).status).toBe(404);
  expect(await (await call("suggest", token, phrase)).json()).toEqual({
    suggestion: "transport",
  });
  expect((await call("suggest", token, phrase)).status).toBe(429);
  expect((await call("suggest", token, review)).status).toBe(429);
  expect((await personal(token)).entries).toHaveLength(0);
  expect((await create(1)).status).toBe(201);
  expect(
    await db.starCharge.count({
      where: { orderId: data.invoice_payload as string },
    }),
  ).toBe(1);
  const second = {
    ...receipt,
    telegram_payment_charge_id: randomUUID(),
    subscription_expiration_date: now + 5184000,
  };
  expect((await notify(second)).status).toBe(200);
  const renew = { subscription: data.invoice_payload, cancel: true };
  const stranger = await start(11998);
  expect((await call("billing/renewal", stranger, renew)).status).toBe(404);
  expect(
    (await (await call("billing/receipts", stranger)).json()).items,
  ).toHaveLength(0);
  const history = await (await call("billing/receipts", token)).json();
  expect(history.items).toHaveLength(2);
  expect(JSON.stringify(history)).not.toContain(chargeId);
  allowRenewal = false;
  expect((await call("billing/renewal", token, renew)).status).toBe(503);
  expect((await personal(token)).access.canceled).toBe(false);
  allowRenewal = true;
  expect((await call("billing/renewal", token, renew)).status).toBe(201);
  expect((await call("billing/renewal", token, renew)).status).toBe(201);
  expect(commands).toHaveLength(2);
  expect(commands.at(-1)).toEqual({
    method: "editUserStarSubscription",
    params: {
      user_id: id,
      telegram_payment_charge_id: chargeId,
      is_canceled: true,
    },
  });
  expect((await personal(token)).access).toMatchObject({
    plus: true,
    canceled: true,
  });
  expect(
    (await call("billing/renewal", token, { ...renew, cancel: false })).status,
  ).toBe(201);
  expect((await personal(token)).access.canceled).toBe(false);
  expect((await notify(receipt, true)).status).toBe(200);
  expect(await active()).toBe(true);
  expect((await notify(second, true)).status).toBe(200);
  expect((await notify(second)).status).toBe(200);
  expect(await active()).toBe(false);
  const late = { ...receipt, telegram_payment_charge_id: randomUUID() };
  expect((await notify(late, true)).status).toBe(200);
  expect((await notify(late)).status).toBe(200);
  expect(await active()).toBe(false);
  expect(
    (
      await notify({
        ...receipt,
        telegram_payment_charge_id: randomUUID(),
        subscription_expiration_date: now - 1,
      })
    ).status,
  ).toBe(200);
  expect(await active()).toBe(false);
  expect((await create(2)).status).toBe(403);
  const book = await personal(token);
  expect(book.plans).toHaveLength(2);
  expect(
    (
      await call("changes", token, {
        spaceId: own.id,
        revision: 2,
        requestId: randomUUID(),
        action: {
          type: "plan",
          group: "personal",
          id: book.plans[0].id,
          revision: 0,
          command: { op: "pay", amount: 100, interest: 0 },
        },
      })
    ).status,
  ).toBe(201);
}, 30000);

test("Currency corrections require explicit confirmation and preserve minor units", async () => {
  const token = await start(761);
  const space = await personal(token);
  const original = space.accounts[0];
  const change = async (revision: number, action: unknown) =>
    (
      await call("changes", token, {
        spaceId: space.id,
        requestId: randomUUID(),
        revision,
        action,
      })
    ).status;
  const usd = { ...original, currency: "USD" };
  expect(await change(0, { type: "account", original, account: usd })).toBe(
    201,
  );
  expect(
    await change(1, {
      type: "add",
      entry: {
        id: randomUUID(),
        accountId: original.id,
        category: "Кафе",
        amount: -213,
      },
    }),
  ).toBe(201);
  const correction = { type: "account", original: usd, account: original };
  expect(await change(2, correction)).toBe(400);
  expect(
    await change(2, { ...correction, correction: { from: "USD", count: 0 } }),
  ).toBe(400);
  expect(
    await change(2, { ...correction, correction: { from: "USD", count: 1 } }),
  ).toBe(201);
  const book = await personal(token);
  expect(book.entries[0].amount).toBe(-213);
  expect(book.accounts[0].currency).toBe("RUB");
});

test("Only approved icons and tints survive database reads, reset removes both", async () => {
  const token = await start(762),
    space = await personal(token),
    original = space.accounts[0];
  const change = async (revision: number, action: unknown) =>
    (
      await call("changes", token, {
        spaceId: space.id,
        requestId: randomUUID(),
        revision,
        action,
      })
    ).status;
  const appearance = { icon: "plane", color: "violet" };
  const entry = {
    id: randomUUID(),
    accountId: original.id,
    category: "Кафе",
    amount: -400,
  };
  expect(
    await change(0, {
      type: "add",
      entry: { ...entry, appearance: { icon: "<script>", color: "red" } },
    }),
  ).toBe(400);
  expect(
    await change(0, { type: "add", entry: { ...entry, appearance } }),
  ).toBe(201);
  expect(
    await change(1, {
      type: "account",
      original,
      account: { ...original, appearance },
    }),
  ).toBe(201);
  const next = await personal(token);
  expect(next.accounts[0].appearance).toEqual(appearance);
  expect(next.entries[0].appearance).toEqual(appearance);
  expect(
    await change(2, { type: "account", original, account: original }),
  ).toBe(201);
  expect(
    await change(3, { type: "edit", original: entry, fields: entry }),
  ).toBe(201);
  const clean = await personal(token);
  expect(clean.accounts[0].appearance).toBeUndefined();
  expect(clean.entries[0].appearance).toBeUndefined();
});

import { reconcile, refund } from "../src/billingAdmin";
test("Operator preview never charges, audit is read only and a refund is idempotent", async () => {
  const token = await start(8091);
  const user = await db.person.findUniqueOrThrow({
    where: { telegramId: "8091" },
  });
  const order = await db.starOrder.create({
    data: { personId: user.id, price: 50, checkout: randomUUID() },
  });
  const charge = await db.starCharge.create({
    data: {
      orderId: order.id,
      id: randomUUID(),
      expires: new Date(Date.now() + 3600000),
    },
  });
  let calls = 0;
  const bot = async (method: string, body: Record<string, unknown>) => {
    expect(method).toBe("refundStarPayment");
    expect(body).toEqual({
      user_id: 8091,
      telegram_payment_charge_id: charge.id,
    });
    calls++;
    return true;
  };
  expect((await refund(db, bot, charge.reference, false)).status).toBe(
    "preview",
  );
  expect(calls).toBe(0);
  const who = { type: "user", user: { id: 8091 }, invoice_payload: order.id };
  const item = {
    id: charge.id,
    date: Math.floor(Date.now() / 1000),
    amount: 50,
  };
  const feed = async () => ({
    transactions: [
      { ...item, source: who },
      { ...item, receiver: who, amount: -50 },
    ],
  });
  const audit = async () =>
    (await reconcile(db, feed)).issues.filter(
      (i) => i.reference === charge.reference,
    );
  expect(await audit()).toEqual([
    { kind: "refund_missing_locally", reference: charge.reference },
  ]);
  expect((await personal(token)).access.plus).toBe(true);
  await expect(
    refund(db, async () => false, charge.reference, true),
  ).rejects.toThrow();
  expect((await personal(token)).access.plus).toBe(true);
  await Promise.all([
    refund(db, bot, charge.reference, true),
    refund(db, bot, charge.reference, true),
  ]);
  expect(calls).toBe(1);
  expect((await personal(token)).access.plus).toBe(false);
  expect(await audit()).toEqual([]);
});

test("Private chat drafts are scoped, confirmed once, expire and respect live revocation", async () => {
  const id = 8154,
    other = 8155;
  let counter = 50;
  const send = async (
    text: string,
    actor = id,
    seq = ++counter,
    type = "private",
    secret = stars.secret,
  ) => {
    const response = await fetch(origin + "/api/telegram", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-telegram-bot-api-secret-token": secret,
      },
      body: JSON.stringify({
        update_id: seq,
        message: {
          message_id: seq,
          date: Math.floor(Date.now() / 1000),
          from: { id: actor, is_bot: false },
          chat: { id: actor, type },
          text,
        },
      }),
    });
    return response.json();
  };
  expect(await send("/balance", id, ++counter, "group")).toEqual({ ok: true });
  expect(
    (await send("кофе 250", id, ++counter, "private", "invalid")).status,
  ).toBe(403);
  expect((await send("/start")).text).toContain("/balance");
  const token = await start(id),
    guest = await start(other);
  const draft = await send("кофе 250,11");
  expect(draft.text).toContain("−250,11 RUB");
  const save = draft.reply_markup.keyboard[0][0].text;
  expect((await personal(token)).entries).toHaveLength(0);
  expect((await send(save, other)).text).toContain("Нет активного");
  const n = ++counter;
  const results = await Promise.all([send(save, id, n), send(save, id, n)]);
  expect(results.filter((x) => x.text?.includes("Записано"))).toHaveLength(1);
  expect((await personal(token)).entries[0]).toMatchObject({
    amount: -25011,
    category: "Кафе",
  });
  expect((await send("/balance")).text).toContain("−250,11 RUB");
  expect((await send("/history")).text).toContain("Кафе");
  expect((await send("/today")).text).toContain("На день");
  expect((await send("/plan")).text).toContain("пока нет");
  expect((await send("/ai")).text).toContain("/ai_on");
  const offer = await send("/plus");
  expect(offer.reply_markup.inline_keyboard[0][0].web_app.url).toBe(
    "https://example.org/?view=plus",
  );
  expect((await send("кофе 20 USD")).text).toContain("валюте");
  expect((await send("кофе 20 такси 30")).text).not.toContain("Черновик");
  const plus = await send("+ 1500 подработка");
  expect(plus.text).toContain("Доход");
  await send("да " + plus.reply_markup.keyboard[0][0].text.split(" ")[1]);
  expect((await personal(token)).entries[0].amount).toBe(150000);
  const stale = await send("метро 45");
  const own = await personal(token);
  const account = { ...own.accounts[0], name: "Кошелёк" };
  await call("changes", token, {
    spaceId: own.id,
    revision: own.revision,
    requestId: randomUUID(),
    action: { type: "account", original: own.accounts[0], account },
  });
  expect((await send(stale.reply_markup.keyboard[0][0].text)).text).toContain(
    "Бюджет изменился",
  );
  const canceled = await send("кофе 90");
  await send("/cancel");
  expect(
    (await send(canceled.reply_markup.keyboard[0][0].text)).text,
  ).toContain("Нет активного");
  const expired = await send("кофе 100");
  await db.chatState.updateMany({
    where: { person: { telegramId: String(id) } },
    data: { expires: new Date(1) },
  });
  expect((await send(expired.reply_markup.keyboard[0][0].text)).text).toContain(
    "Нет активного",
  );
  await call("family", token, { type: "create", nickname: "Я" });
  const shared = async () =>
    (await (await call("book", token)).json()).spaces.find(
      (s: { kind: string }) => s.kind === "family",
    );
  const spaceId = (await shared()).id;
  const { code } = await (
    await call("family", token, { type: "invite", spaceId })
  ).json();
  await call("family", guest, { type: "join", nickname: "Друг", code });
  const common = await send("семья продукты 50", other);
  expect(common.text).toContain("Семья");
  await send(common.reply_markup.keyboard[0][0].text, other);
  expect((await shared()).entries[0].amount).toBe(-5000);
  expect((await personal(guest)).entries).toHaveLength(0);
  expect((await send("/balance семья", other)).text).toContain("−50 RUB");
  const removed = await send("семья продукты 70", other);
  await call("family", guest, { type: "leave", spaceId });
  expect(
    (await send(removed.reply_markup.keyboard[0][0].text, other)).text,
  ).toContain("Доступ");
  expect((await shared()).entries).toHaveLength(1);
}, 40000);

async function telegramText(
  id: number,
  text: string | { file_id: string; duration: number },
  message_id: number,
) {
  const before = commands.length;
  const result = await fetch(origin + "/api/telegram", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-telegram-bot-api-secret-token": stars.secret,
    },
    body: JSON.stringify({
      message: {
        message_id,
        date: Math.floor(Date.now() / 1000),
        from: { id, is_bot: false },
        chat: { id, type: "private" },
        ...(typeof text === "string" ? { text } : { voice: text }),
      },
    }),
  });
  const payload = await result.json();
  if (typeof text !== "string") {
    expect(payload).toEqual({ ok: true });
    const deliveries = commands
      .slice(before)
      .filter((c) => c.method === "sendMessage" && c.params.chat_id === id);
    expect(deliveries.length).toBeLessThanOrEqual(1);
    if (deliveries.length) return deliveries[0].params;
  }
  return payload;
}

test("First signed campaign and chat referral persist, a paid friend counts once and admin data is private", async () => {
  vi.stubEnv("FINLAD_ADMIN_IDS", "8351");
  vi.stubEnv("FINLAD_BOT_USERNAME", "finlad_bot");
  try {
    const admin = await start(8351),
      inviter = await start(8352, "src_video_a");
    await start(8352, "src_video_b");
    expect((await call("admin/overview", inviter, { days: 7 })).status).toBe(
      403,
    );
    const profile = await (await call("profile", inviter)).json();
    expect(profile.link).toMatch(/^https:\/\/t.me\/finlad_bot\?start=ref_/);
    const code = new URL(profile.link).searchParams.get("start")!;
    await telegramText(8353, "/start " + code, 12);
    const friend = await start(8353, "src_ad");
    await start(8352, code);
    expect((await (await call("profile", inviter)).json()).invites).toBe(1);
    expect((await (await call("profile", friend)).json()).admin).toBe(false);
    const user = await db.person.findUniqueOrThrow({
      where: { telegramId: "8353" },
    });
    const order = await db.starOrder.create({
      data: { personId: user.id, price: 50, checkout: randomUUID() },
    });
    await db.starCharge.createMany({
      data: [1, 2].map((n) => ({
        id: randomUUID(),
        orderId: order.id,
        expires: new Date(Date.now() + n * 86400000),
      })),
    });
    expect((await personal(inviter)).access.free).toBe(2);
    const response = await call("admin/overview", admin, { days: 7 });
    expect(response.status).toBe(201);
    const dashboard = await response.json();
    expect(dashboard.series).toHaveLength(7);
    expect(dashboard.bySource).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "video_a", people: 1 }),
        expect.objectContaining({
          source: "Реферальная ссылка",
          buyers: 1,
          net: 100,
        }),
      ]),
    );
    const find = await (
      await call("admin/overview", admin, { days: 7, search: "8353" })
    ).json();
    expect(find.people).toMatchObject([
      { telegramId: "8353", referrer: "8352", channel: "chat", plus: true },
    ]);
    expect(JSON.stringify(find)).not.toContain("inviteCode");
    expect(JSON.stringify(find)).not.toContain("accounts");
    await db.starCharge.updateMany({
      where: { orderId: order.id },
      data: { refunded: true },
    });
    expect((await personal(inviter)).access.free).toBe(1);
  } finally {
    vi.unstubAllEnvs();
  }
}, 30000);

test("Reminders require opt-in and private bot contact, use local days and cannot duplicate or leak labels", async () => {
  const token = await start(8401);
  const prefs = {
    remind: true,
    zone: "Europe/Minsk",
    hour: 9,
    lead: 1,
    family: false,
  };
  expect((await call("reminders", token, prefs)).status).toBe(409);
  await telegramText(8401, "/start", 1);
  expect(
    (await call("reminders", token, { ...prefs, zone: "incorrect" })).status,
  ).toBe(400);
  expect((await call("reminders", token, prefs)).status).toBe(201);
  const space = await personal(token);
  const plan = {
    op: "create",
    kind: "bill",
    name: "Частная подписка",
    accountId: space.accounts[0].id,
    amount: 12345,
    installment: 0,
    due: "2027-01-02",
    funded: false,
  };
  expect(
    (
      await call("changes", token, {
        requestId: randomUUID(),
        spaceId: space.id,
        revision: 0,
        action: {
          type: "plan",
          id: randomUUID(),
          group: "personal",
          revision: 0,
          command: plan,
        },
      })
    ).status,
  ).toBe(201);
  const sent: Record<string, unknown>[] = [];
  const bot = async (method: string, body: Record<string, unknown>) => {
    expect(method).toBe("sendMessage");
    sent.push(body);
    return true;
  };
  const run = (iso: string) =>
    sendReminders(db, bot, stars.base, new Date(iso));
  await run("2027-01-01T05:30Z");
  expect(sent).toHaveLength(0);
  await Promise.all([run("2027-01-01T06:00Z"), run("2027-01-01T06:01Z")]);
  expect(sent).toHaveLength(1);
  expect(sent[0].text).toContain("Завтра");
  expect(sent[0].text).not.toContain("Частная");
  expect(sent[0].text).not.toContain("12345");
  expect(
    (await call("reminders", token, { ...prefs, daily: true, hour: 20 }))
      .status,
  ).toBe(201);
  await run("2027-01-02T16:59Z");
  expect(sent).toHaveLength(1);
  await Promise.all([run("2027-01-02T17:00Z"), run("2027-01-02T17:01Z")]);
  expect(sent).toHaveLength(2);
  expect(sent[1].text).toContain("Были траты");
  expect(sent[1].text).toContain("Сегодня");
  expect(JSON.stringify(sent[1])).toContain("?view=quick");
  await run("2027-01-03T17:00Z");
  expect(sent).toHaveLength(3);
  expect(sent[2].text).not.toContain("Сроки");
  expect((await telegramText(8401, "/today", 2)).text).toContain(
    "(Europe/Minsk)",
  );
  expect((await telegramText(8401, "/stop", 3)).text).toContain("выключены");
  await run("2027-01-04T17:00Z");
  expect(sent).toHaveLength(3);
  expect((await (await call("profile", token)).json()).daily).toBe(false);
}, 30000);

test("Deletion requires a current private snapshot, revokes all sessions and preserves the remaining family", async () => {
  const a = await start(8501),
    another = await start(8501),
    b = await start(8502);
  const personalSpace = await personal(a);
  const data = {
    confirmation: "УДАЛИТЬ",
    personalId: personalSpace.id,
    revision: 0,
    family: null,
  };
  expect((await call("account/delete", b, data)).status).toBe(404);
  expect(
    (await call("account/delete", a, { ...data, confirmation: "" })).status,
  ).toBe(400);
  expect(
    (await call("account/delete", a, { ...data, revision: 1 })).status,
  ).toBe(409);
  await call("family", a, { type: "create", nickname: "Первый" });
  const family = async (token: string) =>
    (await (await call("book", token)).json()).spaces.find(
      (s: { kind: string }) => s.kind === "family",
    );
  const spaceId = (await family(a)).id;
  const { code } = await (
    await call("family", a, { type: "invite", spaceId })
  ).json();
  await call("family", b, { type: "join", nickname: "Второй", code });
  const group = await family(a);
  expect((await call("account/delete", a, data)).status).toBe(409);
  const successor = group.members.find((m: { self: boolean }) => !m.self).id;
  const transfer = { id: spaceId, revision: group.revision, successor };
  expect(
    (
      await call("account/delete", a, {
        ...data,
        family: { ...transfer, successor: null },
      })
    ).status,
  ).toBe(409);
  expect(
    (await call("account/delete", a, { ...data, family: transfer })).status,
  ).toBe(201);
  expect((await call("book", another)).status).toBe(401);
  expect(
    await db.space.findUnique({ where: { id: personalSpace.id } }),
  ).toBeNull();
  expect((await family(b)).role).toBe("owner");
  expect((await family(b)).members).toHaveLength(1);
  expect((await personal(await start(8501))).id).not.toBe(personalSpace.id);
}, 30000);

test("Headers restrict framing, sensitive actions are rate limited before work and users remain isolated", async () => {
  const token = await start(8601);
  const wallet = await call("book", token);
  expect(wallet.headers.get("content-security-policy")).toContain(
    "frame-ancestors",
  );
  expect(wallet.headers.get("x-powered-by")).toBeNull();
  for (let i = 0; i < 15; i++)
    expect((await call("billing/renewal", token, {})).status).toBe(400);
  const last = await call("billing/renewal", token, {});
  expect(last.status).toBe(429);
  expect(last.headers.get("retry-after")).toBe("60");
  expect((await call("billing/renewal", await start(8602), {})).status).toBe(
    400,
  );
}, 30000);
test("Legal pages are public, opt-out and payment support work without authentication", async () => {
  vi.stubEnv("FINLAD_OPERATOR", "ИП <strong>Пример</strong>");
  try {
    for (const [path, needle] of [
      ["terms", "/paysupport"],
      ["privacy", "/stop"],
    ]) {
      const res = await fetch(origin + "/" + path);
      expect(res.status).toEqual(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      const html = await res.text();
      expect(html).toContain(needle);
      expect(html).toContain("&lt;strong&gt;");
      expect(html).not.toContain(stars.secret);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

test("Only a pristine personal book accepts setup. Validation, replay and races keep account and goal together", async () => {
  const token = await start(1771),
    stranger = await start(1772);
  const initial = await personal(token);
  const action = {
    type: "setup",
    group: "personal",
    accountId: initial.accounts[0].id,
    currency: "BYN",
    opening: 123456,
    goal: { id: randomUUID(), amount: 250000, name: "  Поездка  " },
  };
  const request = {
    spaceId: initial.id,
    revision: 0,
    requestId: randomUUID(),
    action,
  };
  expect((await call("changes", stranger, request)).status).toBe(404);
  for (const patch of [
    { opening: 0.1 },
    { currency: "ABC" },
    { goal: { ...action.goal, amount: 0 } },
    { group: "family" },
  ]) {
    expect(
      (
        await call("changes", token, {
          ...request,
          action: { ...action, ...patch },
        })
      ).status,
    ).toBe(400);
  }
  expect(
    (
      await call("changes", token, {
        ...request,
        action: { ...action, accountId: randomUUID() },
      })
    ).status,
  ).toBe(409);
  expect(await personal(token)).toMatchObject({
    revision: 0,
    accounts: [{ opening: 0, currency: "RUB" }],
    plans: [],
    entries: [],
  });
  const rival = {
    ...request,
    requestId: randomUUID(),
    action: { ...action, currency: "KZT", opening: 0, goal: undefined },
  };
  const race = await Promise.all([
    call("changes", token, request),
    call("changes", token, rival),
  ]);
  expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
  const winner = race[0].ok ? request : rival;
  expect(await (await call("changes", token, winner)).json()).toMatchObject({
    duplicate: true,
  });
  expect(
    (
      await call("changes", token, {
        ...request,
        revision: 1,
        requestId: randomUUID(),
      })
    ).status,
  ).toBe(409);
  const final = await personal(await start(1771));
  expect(final).toMatchObject({
    revision: 1,
    accounts: [
      { opening: winner.action.opening, currency: winner.action.currency },
    ],
    entries: [],
  });
  expect(final.plans).toHaveLength(winner.action.goal ? 1 : 0);
  if (winner.action.goal)
    expect(final.plans[0]).toMatchObject({
      kind: "goal",
      name: "Поездка",
      amount: 250000,
      accountId: action.accountId,
      payments: [],
    });
  const other = await personal(stranger);
  const second = {
    ...request,
    spaceId: other.id,
    action: {
      ...action,
      accountId: other.accounts[0].id,
      opening: -25,
      goal: undefined,
    },
  };
  expect((await call("changes", stranger, second)).status).toBe(201);
  expect(await personal(stranger)).toMatchObject({
    accounts: [{ opening: -25 }],
    entries: [],
    plans: [],
  });
  expect(
    (await call("family", token, { type: "create", nickname: "А" })).status,
  ).toBe(201);
  const family = (await (await call("book", token)).json()).spaces.find(
    (s: { kind: string }) => s.kind === "family",
  );
  expect(
    (
      await call("changes", token, {
        ...request,
        spaceId: family.id,
        revision: family.revision,
        action: { ...action, accountId: family.accounts[0].id },
      })
    ).status,
  ).toBe(409);
});

test("Shopping merges independent commands under the space lock, with replay protection and no ledger changes", async () => {
  const owner = await start(1773),
    guest = await start(1774);
  const own = await personal(owner);
  function request(spaceId: string, group: string, command: object) {
    return {
      spaceId,
      requestId: randomUUID(),
      revision: 0,
      action: { type: "shopping", group, command },
    };
  }
  const milk = { op: "add", id: randomUUID(), name: "  Молоко  " },
    bread = { op: "add", id: randomUUID(), name: "Хлеб" };
  const personalMilk = request(own.id, "personal", milk);
  expect((await call("changes", guest, personalMilk)).status).toBe(404);
  expect(
    (await call("changes", owner, request(own.id, "family", milk))).status,
  ).toBe(400);
  expect(
    (
      await call(
        "changes",
        owner,
        request(own.id, "personal", { ...milk, name: "   " }),
      )
    ).status,
  ).toBe(400);
  expect((await call("changes", owner, personalMilk)).status).toBe(201);
  expect(
    await (await call("changes", owner, personalMilk)).json(),
  ).toMatchObject({ duplicate: true });
  expect(await personal(owner)).toMatchObject({
    revision: 0,
    entries: [],
    shopping: [{ name: "Молоко", done: false }],
  });
  expect((await personal(guest)).shopping).toEqual([]);
  expect(
    (await call("family", owner, { type: "create", nickname: "А" })).status,
  ).toBe(201);
  const shared = async (token: string) =>
    (await (await call("book", token)).json()).spaces.find(
      (s: { kind: string }) => s.kind === "family",
    );
  const spaceId = (await shared(owner)).id;
  const { code } = await (
    await call("family", owner, { type: "invite", spaceId })
  ).json();
  expect(
    (await call("family", guest, { type: "join", nickname: "Б", code })).status,
  ).toBe(201);
  const send = (token: string, cmd: object) =>
    call("changes", token, request(spaceId, "family", cmd));
  const results = await Promise.all([send(owner, milk), send(guest, bread)]);
  expect(results.map((r) => r.status)).toEqual([201, 201]);
  expect((await shared(guest)).shopping).toHaveLength(2);
  expect(
    (await send(owner, { ...bread, id: randomUUID(), name: "хлеб" })).status,
  ).toBe(409);
  expect(
    (await send(owner, { op: "set", id: milk.id, done: true })).status,
  ).toBe(201);
  expect(
    (await send(guest, { op: "set", id: milk.id, done: false })).status,
  ).toBe(201);
  expect((await send(owner, { op: "clear", ids: [milk.id] })).status).toBe(409);
  expect((await shared(guest)).shopping).toHaveLength(2);
  expect(
    (await send(owner, { op: "remove", id: bread.id, done: false })).status,
  ).toBe(201);
  expect((await shared(guest)).shopping).toEqual([
    { id: milk.id, name: "Молоко", done: false },
  ]);
  expect((await shared(owner)).entries).toEqual([]);
  expect((await personal(owner)).shopping).toEqual([
    { id: milk.id, name: "Молоко", done: false },
  ]);
});

async function paidProfile(id: number) {
  const token = await start(id);
  await telegramText(id, "/start", 1);
  const person = await db.person.findUniqueOrThrow({
    where: { telegramId: String(id) },
  });
  await db.starOrder.create({
    data: {
      personId: person.id,
      price: 50,
      checkout: randomUUID(),
      charges: {
        create: { id: randomUUID(), expires: new Date(Date.now() + 86400000) },
      },
    },
  });
  return token;
}

test("Voice and AI text need consent and Plus, share quota, and only the owner can confirm once", async () => {
  const id = 8851,
    clip = { file_id: "clip", duration: 5 };
  const token = await paidProfile(id);
  const send = (input: string | typeof clip, n: number) =>
    telegramText(id, input, n);
  expect((await send(clip, 2)).text).toContain("/ai_on");
  await send("/ai_on", 3);
  expect((await send({ ...clip, duration: 31 }, 4)).text).toContain(
    "30 секунд",
  );
  expect(transcribe).not.toHaveBeenCalled();
  const response = await send(clip, 5);
  expect(response.text).toContain("Транспорт");
  expect(response.text).toContain("250 RUB");
  expect(descriptions.at(-1)).toBe("электричка");
  expect(await send(clip, 5)).toEqual({ ok: true });
  expect(transcribe).toHaveBeenCalledTimes(1);
  expect((await personal(token)).entries).toHaveLength(0);
  const confirm = response.reply_markup.keyboard[0][0].text;
  expect((await send(confirm, 6)).text).toContain("Записано");
  await send(confirm, 7);
  expect(
    (await personal(token)).entries.map((e: { amount: number }) => e.amount),
  ).toEqual([-25000]);
  expect((await send("/ai электричка 128", 8)).text).toContain("Лимит");
  await send("/ai_off", 9);
  expect((await send(clip, 10)).text).toContain("/ai_on");
  await telegramText(8852, "/start", 1);
  await telegramText(8852, "/ai_on", 2);
  expect((await telegramText(8852, clip, 3)).text).toContain("Plus");
  expect(transcribe).toHaveBeenCalledTimes(1);
  await paidProfile(8853);
  await telegramText(8853, "/ai_on", 2);
  expect((await telegramText(8853, "/ai электричка 128", 3)).text).toContain(
    "Транспорт",
  );
}, 30000);

test("Cancel during transcription supersedes the pending draft and prevents classification", async () => {
  const id = 8854,
    token = await paidProfile(id);
  await telegramText(id, "/ai_on", 2);
  let ready!: () => void, complete!: (value: string) => void;
  const started = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const finish = new Promise<string>((resolve) => {
    complete = resolve;
  });
  transcribe.mockImplementationOnce(async () => {
    ready();
    return finish;
  });
  const count = descriptions.length;
  const pending = telegramText(id, { file_id: "slow", duration: 3 }, 3);
  await started;
  await telegramText(id, "/cancel", 4);
  complete("электричка 30");
  expect(await pending).toEqual({ ok: true });
  expect(descriptions).toHaveLength(count);
  expect((await personal(token)).entries).toHaveLength(0);
}, 30000);

test("A scoped shortcut sends only a private draft, keys rotate, expire and never read ledger data", async () => {
  const id = 8855,
    token = await start(id);
  const issue = async (enable = true) =>
    call("shortcut/key", token, { enable });
  expect((await issue()).status).toBe(409);
  await telegramText(id, "/start", 1);
  const a = await (await issue()).json();
  const phrase = { text: "кофе сто рублей пятьдесят копеек" };
  expect((await call("profile", a.key)).status).toBe(401);
  expect((await call("shortcut", token, phrase)).status).toBe(401);
  expect(
    (await call("shortcut", a.key, { ...phrase, spaceId: randomUUID() }))
      .status,
  ).toBe(400);
  const b = await (await issue()).json();
  expect((await call("shortcut", a.key, phrase)).status).toBe(401);
  expect(
    JSON.stringify(await (await call("profile", token)).json()),
  ).not.toContain(b.key);
  const result = await call("shortcut", b.key, phrase);
  expect(await result.json()).toEqual({
    message: "Проверь сообщение в Telegram.",
  });
  const draft = commands.at(-1)!;
  expect(draft.method).toBe("sendMessage");
  expect(draft.params.chat_id).toBe(id);
  expect(draft.params.text).toContain("100,50 RUB");
  expect((await personal(token)).entries).toHaveLength(0);
  expect((await call("shortcut", b.key, phrase)).status).toBe(429);
  const confirm = (
    draft.params.reply_markup as { keyboard: { text: string }[][] }
  ).keyboard[0][0].text;
  await telegramText(id, confirm, 2);
  expect((await personal(token)).entries[0].amount).toBe(-10050);
  await issue(false);
  expect((await call("shortcut", b.key, phrase)).status).toBe(401);
  const c = await (await issue()).json();
  await db.person.update({
    where: { telegramId: String(id) },
    data: { shortcutUntil: new Date(0) },
  });
  expect((await call("shortcut", c.key, phrase)).status).toBe(401);
}, 30000);
