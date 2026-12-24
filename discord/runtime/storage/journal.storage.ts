import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { lastUndoable } from "../../core/rules/journal.rule.ts";
import type { JournalEntry, JournalPlan } from "../../core/types/journal.types.ts";
import type { VerbInverse } from "../../core/types/verb.types.ts";
import { guildFilePath } from "../resolvers/setting.resolver.ts";

interface JournalOptions {
    dir?: string;
    guildId?: string;
}

export interface VerbRunRecord {
    guildId: string;
    verb: string;
    plan: unknown;
    result: { result?: unknown; inverse?: VerbInverse | null };
    tags: Record<string, unknown>;
}

export const JOURNAL_FILE = { stem: "mutations", ext: "jsonl" };

function journalPath(opts: JournalOptions): string {
    return guildFilePath(JOURNAL_FILE.stem, JOURNAL_FILE.ext, opts);
}

export function journalAppend<E extends object>(entry: E, opts: JournalOptions = {}): E {
    appendFileSync(journalPath(opts), `${JSON.stringify(entry)}\n`, "utf8");
    return entry;
}

export function journalVerbRun({ guildId, verb, plan, result, tags }: VerbRunRecord): { ts: string } {
    const ts = new Date().toISOString();
    const entry = { ts, verb, ...tags, plan, result: result.result, inverse: result.inverse ?? null };
    return journalAppend(entry, { guildId });
}

function planOf(value: unknown): JournalPlan | null {
    return typeof value === "object" && value !== null ? { ...value } : null;
}

function inverseOf(value: unknown): VerbInverse | null {
    if (typeof value !== "object" || value === null || !("verb" in value) || typeof value.verb !== "string") {
        return null;
    }
    const args = "args" in value && typeof value.args === "object" && value.args !== null ? { ...value.args } : {};
    return { verb: value.verb, args };
}

function entryOf(line: string): JournalEntry {
    const parsed: Record<string, unknown> = JSON.parse(line);
    const { ts, verb, plan, inverse, ...rest } = parsed;
    return { ...rest, ts: String(ts), verb: String(verb), plan: planOf(plan), inverse: inverseOf(inverse) };
}

export function readJournal(opts: JournalOptions = {}): JournalEntry[] {
    const path = journalPath(opts);
    if (!existsSync(path)) {
        return [];
    }
    return readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map(entryOf);
}

export function readLastUndoable(opts: JournalOptions = {}): JournalEntry | null {
    return lastUndoable(readJournal(opts));
}

export function journalLocation(opts: JournalOptions = {}): string {
    return journalPath(opts);
}
