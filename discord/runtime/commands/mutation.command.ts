import { readLastUndoable, journalLocation } from "../storage/journal.storage.ts";
import { needsPreview } from "../resolvers/setting.resolver.ts";
import { defineVerb, getVerb } from "../../core/registries/verb.registry.ts";
import { typedFlags } from "../../core/grammars/argument.grammar.ts";
import type { RawFlags } from "../../core/types/argument.types.ts";
import type { VerbFlag } from "../../core/types/verb.types.ts";

function rawFlagsOf(args: Record<string, unknown>, declared: readonly VerbFlag[]): RawFlags {
    const raw = new Map<string, string | true>();
    const names = new Set(declared.map((flag) => flag.name));
    for (const [key, value] of Object.entries(args)) {
        if (value === undefined) {
            continue;
        }
        const carried = typeof value === "string" || typeof value === "number" || typeof value === "boolean";
        if (!carried || !names.has(key)) {
            throw new Error(`cannot undo: the former value of "${key}" is not one the inverse command takes`);
        }
        raw.set(key, value === true ? true : String(value));
    }
    return raw;
}

export const mutationUndo = defineVerb({
    meta: {
        name: "undo",
        summary: "reverse the most recent un-undone mutation in mutations.jsonl",
        destructive: true,
        flags: [{ name: "entry", type: "string", description: "undoOf.ts of the preview, required with --apply" }],
        examples: [
            "csdiscord undo                  # dry-run: show what would be undone",
            "csdiscord undo --entry 2026-01-31T12:00:00.000Z --apply",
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
    async apply({ bridge, plan, flags: { entry } }) {
        if (needsPreview(bridge.config) && entry !== plan.undoOf.ts) {
            const { ts, verb } = plan.undoOf;
            throw new Error(`--entry does not name the newest change: ${verb} (ts=${ts}). Run the preview again`);
        }
        const inverseMod = getVerb(plan.inverse.verb);
        if (!inverseMod) {
            throw new Error(`inverse verb "${plan.inverse.verb}" not in registry`);
        }
        if (typeof inverseMod.plan !== "function" || typeof inverseMod.apply !== "function") {
            throw new Error(`inverse verb "${plan.inverse.verb}" is not a mutator`);
        }
        const declared = inverseMod.meta.flags ?? [];
        const flags = typedFlags(declared, rawFlagsOf(plan.inverse.args, declared));
        const inversePlan = await inverseMod.plan({ bridge, flags });
        const inverseResult = await inverseMod.apply({ bridge, plan: inversePlan, flags });
        return {
            result: { undone: plan.undoOf, by: plan.inverse.verb, inverseResult: inverseResult.result },
            inverse: null,
            summary: `undid ${plan.undoOf.verb} (ts=${plan.undoOf.ts}) via ${plan.inverse.verb}`,
        };
    },
});
