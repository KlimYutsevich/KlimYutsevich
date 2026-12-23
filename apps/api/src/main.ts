import { startMaintenance } from "./reminders";
import { botClient } from "./bot";
import { chatFromEnv } from "./chat";
import { connect } from "@finlad/database";
import { starsFromEnv } from "./stars";
import { createServer } from "./server";

const db = connect(process.env.DATABASE_URL ?? "");
const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
const chat = chatFromEnv();
const stars = starsFromEnv(token);
const app = await createServer(
  db,
  token,
  stars,
  undefined, // Keep external AI disabled for this release.
  chat,
);
const dist = process.env.FINLAD_WEB_DIST;
if (dist) app.useStaticAssets(dist, { dotfiles: "deny", index: "index.html" });
await app.listen(3100, dist ? "0.0.0.0" : "127.0.0.1");
console.log("FinLad API ready on port 3100");
const stop = startMaintenance(
  db,
  botClient(token, process.env.FINLAD_TELEGRAM_TEST === "1"),
  chat?.base ?? stars?.base,
);
async function close() {
  stop();
  await app.close();
  await db.$disconnect();
}
process.once("SIGINT", close);
process.once("SIGTERM", close);
