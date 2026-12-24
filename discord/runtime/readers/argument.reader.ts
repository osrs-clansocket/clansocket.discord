import { readFileSync } from "node:fs";
import { FILE_PREFIX } from "../../core/grammars/argument.grammar.ts";
import type { RawFlags } from "../../core/types/argument.types.ts";

export function readFileArguments(flags: RawFlags): RawFlags {
    const out = new Map<string, string | true>();
    for (const [key, value] of flags) {
        const fromFile = typeof value === "string" && value.startsWith(FILE_PREFIX);
        out.set(key, fromFile ? readFileSync(value.slice(FILE_PREFIX.length), "utf8") : value);
    }
    return out;
}
