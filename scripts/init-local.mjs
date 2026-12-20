import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const password = randomBytes(24).toString("hex");
writeFileSync(
  new URL("../.env.local", import.meta.url),
  `POSTGRES_PASSWORD=${password}\nDATABASE_URL=postgresql://finlad:${password}@127.0.0.1:55432/finlad\n`,
  { flag: "wx", mode: 0o600 },
);
console.log("Created local database settings in .env.local");
