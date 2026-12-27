import type { ParsedArgs, RawFlags } from "../types/argument.types.ts";
import type { FlagsOf, VerbFlag } from "../types/verb.types.ts";

export const FILE_PREFIX = "@file:";
const FALSE_TEXT = "false";

export function splitList(raw: string): string[] {
    return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
    const positional: string[] = [];
    const flags = new Map<string, string | true>();
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i] ?? "";
        if (a.startsWith("--")) {
            const key = a.slice(2);
            const next = argv[i + 1];
            if (next === undefined || next.startsWith("--")) {
                flags.set(key, true);
            } else {
                flags.set(key, next);
                i++;
            }
        } else {
            positional.push(a);
        }
    }
    return { positional, flags };
}

function converted(flag: VerbFlag, value: string | true): string | number | boolean {
    switch (flag.type) {
        case "boolean":
            return value === true || value !== FALSE_TEXT;
        case "number": {
            const parsed = value === true ? Number.NaN : Number(value);
            if (Number.isNaN(parsed)) {
                throw new Error(`--${flag.name} takes a number`);
            }
            return parsed;
        }
        case "string":
            if (value === true) {
                throw new Error(`--${flag.name} takes a value`);
            }
            return value;
        default: {
            const unknown: never = flag.type;
            throw new Error(`--${flag.name} has an undeclared type ${String(unknown)}`);
        }
    }
}

export function requireDeclared(declared: readonly VerbFlag[], raw: RawFlags): void {
    const names = new Set(declared.map((flag) => flag.name));
    const unknown = [...raw.keys()].filter((name) => !names.has(name));
    if (unknown.length > 0) {
        const named = unknown.map((name) => `--${name}`).join(", ");
        throw new Error(`no such flag: ${named}`);
    }
}

export function typedFlags<const Fs extends readonly VerbFlag[]>(declared: Fs, raw: RawFlags): FlagsOf<Fs> {
    const out: Record<string, string | number | boolean> = {};
    for (const flag of declared) {
        const value = raw.get(flag.name);
        if (value !== undefined) {
            out[flag.name] = converted(flag, value);
        }
    }
    return out as FlagsOf<Fs>;
}
