import { readLastUndoable, journalLocation } from "../storage/journal.storage.ts";
import { defineVerb, getVerb } from "../../core/registries/verb.registry.ts";
import { typedFlags } from "../../core/grammars/argument.grammar.ts";
import type { RawFlags } from "../../core/types/argument.types.ts";

function rawFlagsOf(args: Record<string, unknown>): RawFlags {
    const raw = new Map<string, string | true>();
    for (const [key, value] of Object.entries(args)) {
        if (value === true) {
            raw.set(key, true);
        } else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
            raw.set(key, String(value));
        }
    }
    return raw;
}

export const mutationUndo = defineVerb({
    meta: {
        name: "undo",
        summary: "reverse the most recent un-undone mutation in mutations.jsonl",
        destructive: true,
        flags: [],
        examples: [
            "csdiscord undo                  # dry-run: show what would be undone",
            "csdiscord undo --apply          # apply the undo",
        ],
    },
    async plan({ bridge }) {
        const guildId = bridge.config.guildId;
        const entry = readLastUndoable({ guildId });
        if (!entry) {
            throw new Error(`nothing to undo: no undoable entries in ${journalLocation({ guildId })}`);
        }
        if (!entry.inverse) {
            throw new Error(`entry ts=${entry.ts} (${entry.verb}) has no inverse: cannot undo`);
        }
        return {
            action: "undo last mutation",
            undoOf: { ts: entry.ts, verb: entry.verb },
            inverse: entry.inverse,
            description: `revert ${entry.verb} (ts=${entry.ts}) by running ${entry.inverse.verb}`,
        };
    },
    async apply({ bridge, plan }) {
        const inverseMod = getVerb(plan.inverse.verb);
        if (!inverseMod) {
            throw new Error(`inverse verb "${plan.inverse.verb}" not in registry`);
        }
        if (typeof inverseMod.plan !== "function" || typeof inverseMod.apply !== "function") {
            throw new Error(`inverse verb "${plan.inverse.verb}" is not a mutator`);
        }
        const flags = typedFlags(inverseMod.meta.flags ?? [], rawFlagsOf(plan.inverse.args));
        const inversePlan = await inverseMod.plan({ bridge, flags });
        const inverseResult = await inverseMod.apply({ bridge, plan: inversePlan, flags });
        return {
            result: { undone: plan.undoOf, by: plan.inverse.verb, inverseResult: inverseResult.result },
            inverse: null,
            summary: `undid ${plan.undoOf.verb} (ts=${plan.undoOf.ts}) via ${plan.inverse.verb}`,
        };
    },
});
