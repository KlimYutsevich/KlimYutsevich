import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
import { SchemaEngine } from "@prisma/schema-engine-wasm";
const { PrismaPg } = require("@prisma/adapter-pg");
const {
  bindMigrationAwareSqlAdapterFactory,
} = require("@prisma/driver-adapter-utils");

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const adapter = bindMigrationAwareSqlAdapterFactory(
  new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    idleTimeoutMillis: 500,
  }),
);
const path = resolve("prisma/schema.prisma");
const content = readFileSync(path, "utf8");
const engine = await SchemaEngine.new(
  { datamodels: [[path, content]] },
  () => {},
  adapter,
);
const filters = { externalTables: [], externalEnums: [] };
const baseDir = resolve("prisma/migrations");
try {
  if (process.argv[2] === "initial-sql") {
    const diff = await engine.diff({
      from: { tag: "empty" },
      to: { tag: "schemaDatamodel", files: [{ path, content }] },
      script: true,
      exitCode: false,
      filters,
    });
    process.stdout.write(diff.stdout ?? "");
  } else {
    const lockfile = resolve(baseDir, "migration_lock.toml");
    const migrationDirectories = readdirSync(baseDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .map((name) => ({
        path: name,
        migrationFile: {
          path: "migration.sql",
          content: {
            tag: "ok",
            value: readFileSync(
              resolve(baseDir, name, "migration.sql"),
              "utf8",
            ),
          },
        },
      }));
    const result = await engine.applyMigrations({
      filters,
      migrationsList: {
        baseDir,
        shadowDbInitScript: "",
        lockfile: { path: lockfile, content: readFileSync(lockfile, "utf8") },
        migrationDirectories,
      },
    });
    console.log("Applied migrations:", result.appliedMigrationNames);
  }
} finally {
  engine.free();
}
