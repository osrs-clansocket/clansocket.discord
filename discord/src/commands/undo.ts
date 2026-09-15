import { readLastUndoable, journalLocation } from "../bridge/mutation-journal.ts";
import { defineVerb, getVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "undo",
        summary: "reverse the most recent un-undone mutation in mutations.jsonl",
        destructive: true,
        flags: [],
        examples: [
            "csd undo                  # dry-run: show what would be undone",
            "csd undo --apply          # apply the undo",
        ],
    },
    async plan({ bridge }) {
        const guildId = bridge.config.guildId;
        const entry = readLastUndoable({ guildId });
        if (!entry) {
            throw new Error(`nothing to undo — no undoable entries in ${journalLocation({ guildId })}`);
        }
        if (!entry.inverse) {
            throw new Error(`entry ts=${entry.ts} (${entry.verb}) has no inverse — cannot undo`);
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
        const inversePlan = await inverseMod.plan({ bridge, flags: plan.inverse.args ?? {} });
        const inverseResult = await inverseMod.apply({ bridge, plan: inversePlan, flags: plan.inverse.args ?? {} });
        return {
            result: {
                undone: plan.undoOf,
                by: plan.inverse.verb,
                inverseResult: inverseResult.result,
            },
            inverse: null,
            summary: `undid ${plan.undoOf.verb} (ts=${plan.undoOf.ts}) via ${plan.inverse.verb}`,
        };
    },
});
