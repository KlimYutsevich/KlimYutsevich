import { connect } from "@finlad/database";
import { createServer } from "./server";

const db = connect(process.env.DATABASE_URL ?? "");
const app = await createServer(db, process.env.TELEGRAM_BOT_TOKEN ?? "");
await app.listen(3100, "127.0.0.1");
console.log("FinLad API ready on port 3100");
async function close() {
  await app.close();
  await db.$disconnect();
}
process.once("SIGINT", close);
process.once("SIGTERM", close);
