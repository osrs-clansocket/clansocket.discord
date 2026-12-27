import { childrenOf, findById } from "../resolvers/reference.resolver.ts";
import type { Diff } from "../types/difference.types.ts";
import type { GuildConfig } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

interface Identified {
    id: string;
}

export function unlisted<T extends Identified>(found: T[], listed: Identified[]): T[] {
    const ids = new Set(listed.map((entry) => entry.id));
    return found.filter((entry) => !ids.has(entry.id));
}

function present<T extends Identified>(ids: string[] | undefined, items: T[], listed: Identified[]): T[] {
    if (!Array.isArray(ids)) {
        return [];
    }
    const found = [...new Set(ids)].map((id) => findById(items, id)).filter((entry): entry is T => entry !== null);
    return unlisted(found, listed);
}

export function computeDeleteDiff(config: GuildConfig, state: GuildState, diff: Diff): void {
    const spec = config.delete;
    if (!spec) {
        return;
    }
    const { channels, categories, roles } = diff.delete;
    for (const { id, name } of present(spec.channels, state.channels, channels)) {
        channels.push({ id, name });
    }
    for (const { id, name } of present(spec.categories, state.categories, categories)) {
        categories.push({ id, name, children: childrenOf(state, id) });
    }
    for (const { id, name } of present(spec.roles, state.roles, roles)) {
        roles.push({ id, name });
    }
}
