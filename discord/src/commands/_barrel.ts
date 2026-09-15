import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const VERB_FILES = readdirSync(here).filter((f) => f.endsWith(".ts") && !f.startsWith("_") && f !== "index.ts");

for (const file of VERB_FILES) {
    await import(pathToFileURL(join(here, file)).href);
}
