import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "./generated/client.ts";

export type Transaction = Prisma.TransactionClient;
export function connect(url: string) {
  if (!url) throw new Error("DATABASE_URL is required");
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
    errorFormat: "minimal",
  });
}
export type Database = ReturnType<typeof connect>;

export const emptyJson = Prisma.DbNull;
