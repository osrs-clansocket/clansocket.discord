import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { RefMap } from "../../core/types/preset.types.ts";
import { guildFilePath } from "../resolvers/setting.resolver.ts";

const INDENT = 2;

interface RefsOptions {
    dir?: string;
    guildId?: string;
}

export const REFS_FILE = { stem: ".csd-refs", ext: "json" };

function refsPath(opts: RefsOptions): string {
    return guildFilePath(REFS_FILE.stem, REFS_FILE.ext, opts);
}

export function refsLocation(opts: RefsOptions = {}): string {
    return refsPath(opts);
}

function parseFile(path: string): RefMap | null {
    if (!existsSync(path)) {
        return null;
    }
    const raw = readFileSync(path, "utf8").trim();
    if (!raw) {
        return null;
    }
    const parsed: Partial<RefMap> = JSON.parse(raw);
    return {
        roles: parsed.roles ?? {},
        categories: parsed.categories ?? {},
        channels: parsed.channels ?? {},
        webhooks: parsed.webhooks ?? {},
    };
}

export function readRefs(opts: RefsOptions = {}): RefMap | null {
    return parseFile(refsPath(opts));
}

export function writeRefs(refMap: RefMap, opts: RefsOptions = {}): void {
    writeFileSync(refsPath(opts), `${JSON.stringify(refMap, null, INDENT)}\n`, "utf8");
}
