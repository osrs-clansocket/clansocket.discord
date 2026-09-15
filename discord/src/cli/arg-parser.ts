import { readFileSync } from "node:fs";
import type { ParsedArgs } from "../types/cli-types.ts";

const FILE_PREFIX = "@file:";

function resolveValue(raw: string): string {
    if (!raw.startsWith(FILE_PREFIX)) return raw;
    const path = raw.slice(FILE_PREFIX.length);
    return readFileSync(path, "utf8");
}

export function parseArgs(argv: string[]): ParsedArgs {
    const positional: string[] = [];
    const flags: Record<string, any> = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith("--")) {
            const key = a.slice(2);
            const next = argv[i + 1];
            if (next === undefined || next.startsWith("--")) {
                flags[key] = true;
            } else {
                flags[key] = resolveValue(next);
                i++;
            }
        } else {
            positional.push(a);
        }
    }
    return { positional, flags };
}
