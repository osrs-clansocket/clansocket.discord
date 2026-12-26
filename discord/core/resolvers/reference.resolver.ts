import { isSnowflake } from "../predicates/snowflake.predicate.ts";
import type { ConfigEntity, GuildConfig, RefMap } from "../types/preset.types.ts";
import type { LookupState, ParentedRow } from "../types/guild.types.ts";
import type { ChannelCreate, ChannelTarget, NamedEntity } from "../types/difference.types.ts";

export type EntityKind = "roles" | "categories" | "channels" | "webhooks";

export function eachConfigEntity(config: GuildConfig, visit: (entry: ConfigEntity, kind: EntityKind) => void): void {
    const rows: [ConfigEntity, EntityKind][] = [
        ...(config.roles ?? []).map((r): [ConfigEntity, EntityKind] => [r, "roles"]),
        ...(config.categories ?? []).flatMap((c): [ConfigEntity, EntityKind][] => [
            [c, "categories"],
            ...(c.channels ?? []).map((ch): [ConfigEntity, EntityKind] => [ch, "channels"]),
        ]),
        ...(config.rootChannels ?? []).map((ch): [ConfigEntity, EntityKind] => [ch, "channels"]),
        ...(config.webhooks ?? []).map((w): [ConfigEntity, EntityKind] => [w, "webhooks"]),
    ];
    for (const [entry, kind] of rows) {
        visit(entry, kind);
    }
}

export function collectExternalIds(config: GuildConfig): Set<string> {
    const set = new Set<string>();
    eachConfigEntity(config, (entry) => {
        if (entry._external === true && entry.id) {
            set.add(entry.id);
        }
    });
    return set;
}

export function findById<T extends { id: string }>(arr: T[], id: string | undefined | null): T | null {
    if (!id) {
        return null;
    }
    return arr.find((x) => x.id === id) ?? null;
}

export function childrenOf(state: { channels: ParentedRow[] }, categoryId: string): NamedEntity[] {
    return state.channels.filter((c) => c.parentId === categoryId).map((c) => ({ id: c.id, name: c.name }));
}

export function resolveChannel(ref: string, refMap: RefMap, state: LookupState): string | null {
    const mapped = refMap.channels[ref] || refMap.categories[ref];
    if (mapped) {
        return mapped;
    }
    if (isSnowflake(ref)) {
        return ref;
    }
    const byName = state.channels.find((c) => c.name === ref) ?? state.categories.find((c) => c.name === ref);
    return byName ? byName.id : null;
}

export function followReplaced(target: ChannelTarget, created: ChannelCreate[]): ChannelTarget {
    const made = created.find((c) => c.replacesId !== null && c.replacesId === target.channelId);
    return made ? { channel: made.ref, channelId: null } : target;
}

export function resolveRole(ref: string, refMap: RefMap, state: LookupState): string | null {
    const mapped = refMap.roles[ref];
    if (mapped) {
        return mapped;
    }
    if (isSnowflake(ref)) {
        return ref;
    }
    return state.roles.find((x) => x.name === ref)?.id ?? null;
}
