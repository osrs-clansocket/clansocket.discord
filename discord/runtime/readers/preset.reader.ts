import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { GuildConfig } from "../../core/types/preset.types.ts";

export function readJsonFile<T>(verb: string, raw: string | undefined, flag = "config"): { path: string; config: T } {
    if (!raw) {
        throw new Error(`${verb} requires --${flag} <path>`);
    }
    const path = resolve(process.cwd(), raw);
    if (!existsSync(path)) {
        throw new Error(`config file not found at ${path}`);
    }
    try {
        const config: T = JSON.parse(readFileSync(path, "utf8"));
        return { path, config };
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new Error(`config file is not valid JSON: ${reason}`, { cause: err });
    }
}

export function readConfig(verb: string, raw: string | undefined): { path: string; config: GuildConfig } {
    return readJsonFile<GuildConfig>(verb, raw);
}
