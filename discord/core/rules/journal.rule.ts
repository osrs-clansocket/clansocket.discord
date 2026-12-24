import type { JournalEntry } from "../types/journal.types.ts";

function undoneStamps(entries: JournalEntry[]): Set<string> {
    const undone = new Set<string>();
    for (const e of entries) {
        const undoneTs = e.verb === "undo" ? e.plan?.undoOf?.ts : undefined;
        if (undoneTs) {
            undone.add(undoneTs);
        }
    }
    return undone;
}

export function lastUndoable(entries: JournalEntry[]): JournalEntry | null {
    const undone = undoneStamps(entries);
    return [...entries].reverse().find((e) => e.verb !== "undo" && Boolean(e.inverse) && !undone.has(e.ts)) ?? null;
}
