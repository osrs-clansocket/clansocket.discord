import { childrenOf, findById } from "../resolvers/reference.resolver.ts";
import type { Diff } from "../types/difference.types.ts";
import type { GuildConfig } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

function present<T extends { id: string }>(ids: string[] | undefined, items: T[]): [string, T][] {
    if (!Array.isArray(ids)) {
        return [];
    }
    return ids.flatMap((id): [string, T][] => {
        const found = findById(items, id);
        return found ? [[id, found]] : [];
    });
}

export function computeDeleteDiff(config: GuildConfig, state: GuildState, diff: Diff): void {
    const spec = config.delete;
    if (!spec) {
        return;
    }
    for (const [id, ch] of present(spec.channels, state.channels)) {
        diff.delete.channels.push({ id, name: ch.name, hasMessages: false });
    }
    for (const [id, cat] of present(spec.categories, state.categories)) {
        diff.delete.categories.push({ id, name: cat.name, children: childrenOf(state, id) });
    }
    for (const [id, role] of present(spec.roles, state.roles)) {
        diff.delete.roles.push({ id, name: role.name });
    }
}
