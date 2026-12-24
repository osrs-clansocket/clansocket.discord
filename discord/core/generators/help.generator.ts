import type { VerbModule } from "../types/verb.types.ts";

export function buildJsonTree(COMMANDS: ReadonlyMap<string, VerbModule>) {
    return {
        commands: [...COMMANDS.values()].map((mod) => ({
            name: mod.meta.name,
            summary: mod.meta.summary,
            destructive: Boolean(mod.meta.destructive),
            flags: mod.meta.flags ?? [],
            examples: mod.meta.examples ?? [],
        })),
    };
}
