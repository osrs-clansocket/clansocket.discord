import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import type { RefMap } from "../types/preset-types.ts";

const LEGACY_REFS_FILE = ".csd-refs.json";

interface RefsOptions {
    dir?: string;
    guildId?: string;
}

function refsFilename(guildId?: string): string {
    return guildId ? `.csd-refs.${guildId}.json` : LEGACY_REFS_FILE;
}

function refsPath(opts: RefsOptions): string {
    return resolve(opts.dir ?? process.cwd(), refsFilename(opts.guildId));
}

function legacyRefsPath(dir?: string): string {
    return resolve(dir ?? process.cwd(), LEGACY_REFS_FILE);
}

export function refsLocation(opts: RefsOptions = {}): string {
    return refsPath(opts);
}

function parseFile(path: string): RefMap | null {
    if (!existsSync(path)) return null;
    const raw = readFileSync(path, "utf8").trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
        roles: parsed.roles ?? {},
        categories: parsed.categories ?? {},
        channels: parsed.channels ?? {},
        webhooks: parsed.webhooks ?? {},
    };
}

export function readRefs(opts: RefsOptions = {}): RefMap | null {
    const scoped = parseFile(refsPath(opts));
    if (scoped) return scoped;
    if (opts.guildId) return parseFile(legacyRefsPath(opts.dir));
    return null;
}

export function writeRefs(refMap: RefMap, opts: RefsOptions = {}): void {
    const path = refsPath(opts);
    writeFileSync(path, JSON.stringify(refMap, null, 2) + "\n", "utf8");
    if (opts.guildId) {
        const legacy = legacyRefsPath(opts.dir);
        if (existsSync(legacy)) unlinkSync(legacy);
    }
}

interface LiveState {
    roles: { id: string }[];
    categories: { id: string }[];
    channels: { id: string }[];
    webhooks?: { id: string }[];
}

function filterLive(map: Record<string, string>, liveIds: Set<string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [ref, id] of Object.entries(map)) {
        if (liveIds.has(id)) result[ref] = id;
    }
    return result;
}

function collectIds(items: { id: string }[] | undefined): Set<string> {
    const set = new Set<string>();
    if (!Array.isArray(items)) return set;
    for (const item of items) set.add(item.id);
    return set;
}

export function pruneRefs(refMap: RefMap, live: LiveState): RefMap {
    return {
        roles: filterLive(refMap.roles, collectIds(live.roles)),
        categories: filterLive(refMap.categories, collectIds(live.categories)),
        channels: filterLive(refMap.channels, collectIds(live.channels)),
        webhooks: filterLive(refMap.webhooks, collectIds(live.webhooks)),
    };
}
