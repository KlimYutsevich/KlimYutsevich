import { connect } from "@finlad/database";
import { botClient } from "./bot";
import { reconcile, refund } from "./billingAdmin";

const db = connect(process.env.DATABASE_URL ?? "");
try {
  const [command, reference, flag] = process.argv.slice(2);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw Error();
  const bot = botClient(token, process.env.FINLAD_TELEGRAM_TEST === "1");
  if (command === "audit") {
    const result = await reconcile(db, bot);
    console.log(JSON.stringify(result, null, 2));
    if (result.issues.length || !result.complete) process.exitCode = 2;
  } else if (command === "refund" && reference) {
    console.log(
      JSON.stringify(await refund(db, bot, reference, flag === "--confirm")),
    );
  } else throw Error();
} catch {
  console.error(
    "Не удалось подтвердить результат. Проверь номер чека и выполни сверку перед повтором.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
