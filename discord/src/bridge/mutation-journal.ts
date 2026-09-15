import { existsSync, readFileSync, appendFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";

const LEGACY_JOURNAL_FILE = "mutations.jsonl";

interface JournalOptions {
    dir?: string;
    guildId?: string;
}

function journalFilename(guildId?: string): string {
    return guildId ? `mutations.${guildId}.jsonl` : LEGACY_JOURNAL_FILE;
}

function journalPath(opts: JournalOptions): string {
    return resolve(opts.dir ?? process.cwd(), journalFilename(opts.guildId));
}

function legacyJournalPath(dir?: string): string {
    return resolve(dir ?? process.cwd(), LEGACY_JOURNAL_FILE);
}

function migrateLegacyIfPresent(opts: JournalOptions): string {
    const scoped = journalPath(opts);
    if (!opts.guildId || existsSync(scoped)) return scoped;
    const legacy = legacyJournalPath(opts.dir);
    if (existsSync(legacy)) renameSync(legacy, scoped);
    return scoped;
}

export function journalAppend(entry: Record<string, any>, opts: JournalOptions = {}) {
    const path = migrateLegacyIfPresent(opts);
    const line = JSON.stringify(entry) + "\n";
    appendFileSync(path, line, "utf8");
    return entry;
}

function readFromPath(path: string): any[] {
    if (!existsSync(path)) return [];
    const raw = readFileSync(path, "utf8").trim();
    if (!raw) return [];
    return raw
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
}

export function readJournal(opts: JournalOptions = {}): any[] {
    const scoped = readFromPath(journalPath(opts));
    if (scoped.length > 0) return scoped;
    if (opts.guildId) return readFromPath(legacyJournalPath(opts.dir));
    return [];
}

export function readLastUndoable(opts: JournalOptions = {}): any | null {
    const entries = readJournal(opts);
    const undone = new Set<string>();
    for (const e of entries) {
        if (e.verb === "undo" && e.plan?.undoOf?.ts) undone.add(e.plan.undoOf.ts);
    }
    for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i];
        if (e.verb === "undo") continue;
        if (!e.inverse) continue;
        if (undone.has(e.ts)) continue;
        return e;
    }
    return null;
}

export function journalLocation(opts: JournalOptions = {}): string {
    return journalPath(opts);
}
