import { test } from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";

test("Mac launcher persists a port, protects the AI key, and starts the database before backup", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "finlad-qa-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "scripts"));
  copyFileSync(
    new URL("./finlad.sh", import.meta.url),
    join(cwd, "scripts/finlad.sh"),
  );
  const local = join(cwd, ".env.local");
  writeFileSync(
    local,
    "POSTGRES_PASSWORD=fixture\nTELEGRAM_BOT_TOKEN=fixture\n",
  );
  writeFileSync(
    join(cwd, "docker"),
    `#!/bin/bash
echo "$*" >> calls
case "$*" in
 *"port app"*) echo 127.0.0.1:8081 ;;
 *"pg_dump"*) echo sample ;;
 *"pg_restore"*) cat > /dev/null ;;
esac
`,
    { mode: 0o700 },
  );
  function launch(args, input = "") {
    return spawnSync("bash", ["scripts/finlad.sh", ...args], {
      cwd,
      input,
      encoding: "utf8",
      env: { PATH: cwd + ":" + process.env.PATH },
    });
  }
  const config = () => readFileSync(local, "utf8");
  assert.equal(launch(["port", "70000"]).status, 1);
  for (const port of ["9080", "8081"])
    assert.equal(launch(["port", port]).status, 0);
  assert.equal(config().match(/FINLAD_PORT=/g).length, 1);
  assert.ok(config().includes("FINLAD_PORT=8081"));
  const key = randomBytes(32).toString("base64url");
  const enabled = launch(["ai"], key + "\n");
  assert.equal(enabled.status, 0);
  assert.ok(config().includes(key));
  assert.equal(statSync(local).mode & 0o077, 0);
  assert.equal(launch(["ai", "off"]).status, 0);
  assert.ok(!config().includes(key));
  assert.ok(config().includes("FINLAD_AI_ENABLED=0"));
  assert.ok(config().includes("POSTGRES_PASSWORD=fixture"));
  assert.ok(config().includes("FINLAD_PORT=8081"));
  const backup = launch(["backup"]);
  assert.equal(backup.status, 0);
  assert.equal(
    readFileSync(join(cwd, backup.stdout.trim()), "utf8"),
    "sample\n",
  );
  const calls = readFileSync(join(cwd, "calls"), "utf8");
  assert.ok(![calls, enabled.stdout, enabled.stderr].join("").includes(key));
  assert.match(calls, /up --wait -d db[\s\S]*pg_dump[\s\S]*pg_restore/);
});
