import { SaveContext } from "./writer";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  StaleEntry,
  accountListSchema,
  labelsSchema,
  readEntries,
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
  accounts: accountListSchema,
  labels: labelsSchema,
  entries: z.array(z.unknown()),
});
const responseSchema = z.object({ spaces: z.array(spaceSchema) });

export function parseSnapshot(data: unknown) {
  const { spaces } = responseSchema.parse(data);
  if (
    !spaces.some((s) => s.kind === "personal") ||
    new Set(spaces.map((s) => s.kind)).size !== spaces.length
  )
    throw new Error("Missing membership");
  const book: Book = { version: 2, accounts: [], entries: [], labels: [] };
  for (const space of spaces) {
    const { accounts, labels, kind } = space;
    const entries = readEntries(JSON.stringify(space.entries), labels);
    if (
      !accounts.length ||
      [...entries, ...labels, ...accounts].some((row) => row.group !== kind)
    )
      throw new Error("Unexpected workspace");
    balances(accounts, entries);
    book.accounts.push(...accounts);
    book.entries.push(...entries);
    book.labels.push(...labels);
  }
  return { book, spaces };
}

export class Api {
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
    this.token = z.object({ token: z.string().min(1) }).parse(result).token;
    this.initData = "";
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
  const query = useQuery({
    queryKey: ["book"],
    queryFn: () => api.snapshot(),
    retry: false,
    networkMode: "always",
    refetchOnWindowFocus: true,
  });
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
  async function write(action: Action) {
    const { group } =
      action.type === "add"
        ? action.entry
        : action.type === "account"
          ? action.account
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
  return (
    <SaveContext.Provider value={write}>
      <App remote={book} />
    </SaveContext.Provider>
  );
}
