// Use Prisma's in-process TypeScript generator and the WASM schema parser
// distributed through npm. No platform-specific CLI executable is required.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const internals = require("@prisma/internals");
const generator = require("@prisma/client-generator-ts");
const schemaContext = await internals.loadSchemaContext();
const client = await internals.getGenerator({
  schemaContext,
  registry: {
    "prisma-client": {
      type: "in-process",
      generator: new generator.PrismaClientTsGenerator(),
    },
  },
  cliCommand: "generate",
});
try {
  await client.generate();
} finally {
  client.stop();
}
