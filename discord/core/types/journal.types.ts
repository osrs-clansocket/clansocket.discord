import type { VerbInverse } from "./verb.types.ts";

export interface JournalPlan {
    undoOf?: { ts?: string | undefined } | undefined;
    [key: string]: unknown;
}

export interface JournalEntry {
    ts: string;
    verb: string;
    plan?: JournalPlan | null | undefined;
    result?: unknown;
    inverse?: VerbInverse | null | undefined;
    [tag: string]: unknown;
}
