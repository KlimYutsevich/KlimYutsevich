// Bundle the real owner dashboard with a local, synthetic data source for offline review.
import { build } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { writeFile, mkdir } from "node:fs/promises";
const root = fileURLToPath(new URL("../", import.meta.url));
const result = await build({
  configFile: false,
  root,
  plugins: [react(), tailwindcss()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    write: false,
    lib: {
      entry: root + "examples/admin.tsx",
      formats: ["iife"],
      name: "FinLadPreview",
    },
    cssCodeSplit: false,
  },
});
const files = (Array.isArray(result) ? result : [result]).flatMap(
  (out) => out.output,
);
const js = files.find((f) => f.type === "chunk").code;
const css = files.find((f) => f.fileName.endsWith(".css")).source;
if (!js || !css) throw Error("No preview generated");
await mkdir(root + "dist", { recursive: true });
await writeFile(
  root + "dist/FinLad-admin.html",
  `<!doctype html>
<html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>FinLad · Демо админ-панели</title>
<style>${css}</style></head>
<body><div id="root"></div><script>${js.replaceAll("</script>", "<\\/script>")}</script></body></html>`,
);
