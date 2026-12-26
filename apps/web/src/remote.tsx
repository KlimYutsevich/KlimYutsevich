import { Tour } from "./Tour";
import { accessSchema, receiptList } from "./Plus";
import { Profile } from "./Profile";
import { useCallback, useState, useEffect } from "react";
import type { Socket } from "socket.io-client";
import { FamilyPanel, familySchema } from "./Family";
import { SaveContext } from "./writer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  StaleEntry,
  shoppingSchema,
  suggestionSchema,
  focusSchema,
  accountListSchema,
  labelsSchema,
  readEntries,
  readPlans,
  planRows,
  readBudgets,
  balances,
} from "@finlad/finance";
import { type Action, type Book } from "./demo";
import App from "./App";

class ApiError extends Error {
  constructor(public status: number) {
    super("Request failed");
  }
}
const spaceSchema = z.object({
  id: z.uuid(),
  revision: z.int().nonnegative(),
  role: z.enum(["member", "owner"]),
  kind: z.enum(["personal", "family"]),
  members: familySchema.shape.members.optional(),
  invitation: familySchema.shape.invitation.optional(),
  accounts: accountListSchema,
  labels: labelsSchema,
  entries: z.array(z.unknown()),
  budgets: z.array(z.unknown()),
  plans: z.array(z.unknown()),
  shopping: shoppingSchema.default([]),
  access: accessSchema.optional(),
});
const responseSchema = z.object({
  spaces: z.array(spaceSchema),
  ai: z.boolean().default(false),
  review: z.boolean().default(false),
});

export function parseSnapshot(data: unknown) {
  const { spaces, ai, review } = responseSchema.parse(data);
  if (
    !spaces.some((s) => s.kind === "personal") ||
    new Set(spaces.map((s) => s.kind)).size !== spaces.length
  )
    throw new Error("Missing membership");
  const book: Book = {
    version: 2,
    shopping: { personal: [], family: [] },
    accounts: [],
    entries: [],
    labels: [],
    budgets: [],
    plans: [],
  };
  for (const space of spaces) {
    const { accounts, labels, kind } = space;
    book.shopping[kind] = space.shopping;
    const entries = readEntries(JSON.stringify(space.entries), labels);
    if (
      !accounts.length ||
      [...entries, ...labels, ...accounts].some((row) => row.group !== kind)
    )
      throw new Error("Unexpected workspace");
    const plans = readPlans(space.plans, accounts);
    balances(accounts, [...entries, ...planRows(plans, kind)]);
    book.plans.push(...plans);
    book.accounts.push(...accounts);
    book.entries.push(...entries);
    book.labels.push(...labels);
    book.budgets.push(...readBudgets(space.budgets, accounts, labels));
  }
  return { book, spaces, ai, review };
}

export class Api {
  tour = false;
  private token = "";
  private opening?: Promise<void>;
  constructor(private initData: string) {}
  async request(path: string, body?: unknown) {
    const response = await fetch("/api/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.token ? { Authorization: "Bearer " + this.token } : {}),
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new ApiError(response.status);
    return response.json() as Promise<unknown>;
  }
  async open() {
    if (!this.initData) throw new ApiError(401);
    const result = await this.request("session", { initData: this.initData });
    const session = z
      .object({ token: z.string().min(1), tour: z.boolean().default(false) })
      .parse(result);
    this.token = session.token;
    this.tour = session.tour;
    this.initData = "";
  }
  forget() {
    this.token = "";
    this.initData = "";
  }
  subscribe(refresh: () => void) {
    let socket: Socket | undefined;
    let closed = false;
    // The initial budget and polling work even when live updates are unavailable.
    void import("socket.io-client")
      .then(({ io }) => {
        if (closed || !this.token) return;
        socket = io({
          path: "/api/live",
          transports: ["websocket"],
          auth: { token: this.token },
        });
        socket.on("connect", refresh);
        socket.on("refresh", refresh);
        socket.on("disconnect", (reason) => {
          if (reason === "io server disconnect") refresh();
        });
      })
      .catch(() => {
        /* The query still refreshes every 30 seconds. */
      });
    return () => {
      closed = true;
      socket?.disconnect();
    };
  }
  async snapshot() {
    if (!this.token) {
      this.opening ??= this.open().finally(() => {
        this.opening = undefined;
      });
      await this.opening;
    }
    return parseSnapshot(await this.request("book"));
  }
}

export function Remote({ api }: { api: Api }) {
  const client = useQueryClient();
  const [tour, setTour] = useState<boolean>();
  const [ended, setEnded] = useState(false);
  const request = useCallback(
    (path: string, body?: unknown) => api.request(path, body),
    [api],
  );
  const query = useQuery({
    enabled: !ended,
    queryKey: ["book"],
    queryFn: () => api.snapshot(),
    retry: false,
    networkMode: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
  const { isSuccess, refetch } = query;
  useEffect(() => {
    if (isSuccess && !ended) return api.subscribe(() => void refetch());
  }, [api, isSuccess, refetch, ended]);
  if (ended)
    return (
      <main className="status" role="status">
        <h2>Профиль удалён</h2>
        <p>Все сеансы закрыты. Для нового бюджета открой приложение заново.</p>
      </main>
    );
  if (query.isPending)
    return (
      <main className="status" role="status">
        Открываем бюджет…
      </main>
    );
  if (query.isError) {
    const expired =
      query.error instanceof ApiError && query.error.status === 401;
    return (
      <main className="status" role="alert">
        <h2>{expired ? "Нужен новый вход" : "Бюджет недоступен"}</h2>
        <p>
          {expired
            ? "Закрой приложение и открой его снова в Telegram."
            : "Проверь соединение и попробуй снова."}
        </p>
        {!expired && (
          <button className="primary" onClick={() => void query.refetch()}>
            Повторить
          </button>
        )}
      </main>
    );
  }
  const { spaces, book } = query.data;
  const shared = spaces.find((s) => s.kind === "family");
  const family = shared ? familySchema.parse(shared) : undefined;
  async function send(body: unknown) {
    try {
      return await api.request("family", body);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      throw new Error(
        status === 409
          ? "Имя уже занято или ты уже состоишь в семье."
          : status === 404 || status === 400
            ? "Проверь код. Возможно, он уже использован или истёк."
            : "Проверь подключение и права доступа.",
      );
    } finally {
      await refetch();
    }
  }
  async function buy(price: number, terms: string) {
    const app = window.Telegram?.WebApp;
    if (!app?.openInvoice) throw new Error("Telegram is required");
    let invoice;
    try {
      invoice = await api.request("billing/invoice", {
        price,
        terms,
        consent: true,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        await refetch();
        return "changed";
      }
      throw error;
    }
    const { url } = z
      .object({
        url: z
          .string()
          .regex(/^https:\/\/t\.me\/(\$|invoice\/)[A-Za-z0-9_-]+$/),
      })
      .parse(invoice);
    const status = await new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => resolve("pending"), 120000);
      try {
        app.openInvoice!(url, (value) => {
          window.clearTimeout(timer);
          resolve(value);
        });
      } catch (e) {
        window.clearTimeout(timer);
        reject(e);
      }
    });
    await refetch();
    return status;
  }
  async function write(action: Action) {
    const { group } =
      action.type === "plan" ||
      action.type === "setup" ||
      action.type === "shopping"
        ? action
        : "entry" in action
          ? action.entry
          : "account" in action
            ? action.account
            : "budget" in action
              ? action.budget
              : action.original;
    const space = spaces.find((item) => item.kind === group);
    if (!space) throw new StaleEntry();
    const body = {
      requestId: crypto.randomUUID(),
      spaceId: space.id,
      revision: space.revision,
      action,
    };
    try {
      await api.request("changes", body);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        await query.refetch();
        throw new StaleEntry();
      }
      await query.refetch();
      throw error;
    }
    const result = await query.refetch({ throwOnError: true });
    return result.data!.book;
  }
  const tourVisible =
    tour ??
    (api.tour &&
      !["plan", "plus", "quick"].includes(
        new URLSearchParams(location.search).get("view") ?? "",
      ));
  return (
    <SaveContext.Provider value={write}>
      {tourVisible && (
        <Tour
          finish={() => {
            setTour(false);
            if (api.tour)
              void request("tour/finish", {})
                .then(() => {
                  api.tour = false;
                })
                .catch(() => {
                  /* Let the user continue offline and offer the guide on the next login. */
                });
          }}
        />
      )}
      <App
        key={family?.id ?? "solo"}
        remote={book}
        tourVisible={tourVisible}
        fresh={spaces.some((s) => s.kind === "personal" && s.revision === 0)}
        review={(group) => {
          const space = spaces.find((item) => item.kind === group);
          if (
            !space ||
            !query.data.review ||
            (space.access && !space.access.plus)
          )
            return;
          return async (profile) => {
            const result = await api.request("suggest", {
              spaceId: space.id,
              consent: true,
              profile,
            });
            return z.object({ focus: focusSchema }).parse(result).focus;
          };
        }}
        assistant={(group) => {
          const space = spaces.find((item) => item.kind === group);
          if (!space || !query.data.ai || (space.access && !space.access.plus))
            return;
          return async (description) => {
            const result = await api.request("suggest", {
              spaceId: space.id,
              description,
              consent: true,
            });
            return z.object({ suggestion: suggestionSchema }).parse(result)
              .suggestion;
          };
        }}
        offer={(group) => {
          const space = spaces.find((item) => item.kind === group);
          return space?.access
            ? {
                ...space.access,
                owner: space.role === "owner",
                buy,
                refresh: async () => {
                  await refetch({ throwOnError: true });
                },
                history: async () =>
                  receiptList.parse(await api.request("billing/receipts"))
                    .items,
                renew: async (subscription, cancel) => {
                  await api.request("billing/renewal", {
                    subscription,
                    cancel,
                  });
                  await refetch({ throwOnError: true });
                },
              }
            : undefined;
        }}
        familyMenu={
          <>
            <FamilyPanel family={family} send={send} />
            <Profile
              entries={book.entries}
              replay={() => setTour(true)}
              request={request}
              personal={spaces.find((s) => s.kind === "personal")!}
              family={
                family && shared
                  ? { ...family, revision: shared.revision }
                  : undefined
              }
              onDeleted={() => {
                api.forget();
                setEnded(true);
                client.removeQueries({ queryKey: ["book"] });
              }}
            />
          </>
        }
      />
    </SaveContext.Provider>
  );
}
