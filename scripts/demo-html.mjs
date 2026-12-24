import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
execFileSync(
  "pnpm",
  ["--filter", "@finlad/web", "exec", "vite", "build", "--mode", "standalone"],
  { stdio: "inherit" },
);
mkdirSync("apps/web/dist", { recursive: true });
import { readFileSync, writeFileSync } from "node:fs";

const read = (file) => readFileSync("apps/web/dist-standalone/" + file, "utf8");
const html = read("index.html")
  .replace(
    /<script type="module" crossorigin src="\/(.*?)"><\/script>/,
    (_, file) =>
      '<script type="module">' +
      read(file).replaceAll("</script>", "<\\/script>") +
      "</script>",
  )
  .replace(
    /<link rel="stylesheet" crossorigin href="\/(.*?)">/,
    (_, file) => "<style>" + read(file) + "</style>",
  );
if (!html.includes("<style>") || !html.includes('<script type="module">'))
  throw new Error("Check Vite output before exporting the demo");
writeFileSync("apps/web/dist/FinLad.html", html);

writeFileSync(
  "apps/web/dist/FinLad-start.html",
  html.replace("<body>", "<body data-start>"),
);
