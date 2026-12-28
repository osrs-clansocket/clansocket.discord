import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const COMMAND_SUFFIX = /\.command\.[jt]s$/;
const commands = join(dirname(fileURLToPath(import.meta.url)), "..", "commands");
const VERB_FILES = readdirSync(commands).filter((f) => COMMAND_SUFFIX.test(f));

for (const file of VERB_FILES) {
    await import(pathToFileURL(join(commands, file)).href);
}
