import type { ConfigChannel, ConfigEntity, GuildConfig, RefMap } from "../types/preset.types.ts";
import type { NamedRow, RefState } from "../types/guild.types.ts";

function collectIds(items: ConfigEntity[] | undefined, target: Record<string, string>): void {
    for (const item of items ?? []) {
        if (item.id) {
            target[item.ref] = item.id;
        }
    }
}

function needsLookup(item: ConfigEntity, target: Record<string, string>): boolean {
    return Boolean(item.ref) && !target[item.ref] && !item.id;
}

function placeKey(place: string | null | undefined, name: string): string {
    return `${String(place)}/${name}`;
}

function firstIds<Row extends NamedRow>(rows: Row[], keyOf: (row: Row) => string): ReadonlyMap<string, string> {
    const ids = new Map<string, string>();
    for (const row of rows) {
        const key = keyOf(row);
        if (!ids.has(key)) {
            ids.set(key, row.id);
        }
    }
    return ids;
}

function bootstrapByName(items: ConfigEntity[] | undefined, live: NamedRow[], target: Record<string, string>): void {
    const ids = firstIds(live, (row) => row.name);
    for (const item of items ?? []) {
        const id = needsLookup(item, target) ? ids.get(item.name) : undefined;
        if (id) {
            target[item.ref] = id;
        }
    }
}

function bootstrapChannels(
    channels: ConfigChannel[],
    parentId: string | null | undefined,
    ids: ReadonlyMap<string, string>,
    target: Record<string, string>,
): void {
    for (const ch of channels) {
        const id = needsLookup(ch, target) ? ids.get(placeKey(parentId, ch.name)) : undefined;
        if (id) {
            target[ch.ref] = id;
        }
    }
}

function bootstrapEveryChannel(config: GuildConfig, state: RefState, map: RefMap): void {
    const ids = firstIds(state.channels, (row) => placeKey(row.parentId, row.name));
    for (const c of config.categories ?? []) {
        if (Array.isArray(c.channels)) {
            bootstrapChannels(c.channels, map.categories[c.ref], ids, map.channels);
        }
    }
    bootstrapChannels(config.rootChannels ?? [], null, ids, map.channels);
}

function bootstrapWebhooks(config: GuildConfig, state: RefState, map: RefMap): void {
    if (!Array.isArray(config.webhooks) || !Array.isArray(state.webhooks)) {
        return;
    }
    const ids = firstIds(state.webhooks, (row) => placeKey(row.channelId, row.name));
    for (const w of config.webhooks) {
        const channelId = w.ref && !map.webhooks[w.ref] ? map.channels[w.channel] : undefined;
        const id = channelId ? ids.get(placeKey(channelId, w.name)) : undefined;
        if (id) {
            map.webhooks[w.ref] = id;
        }
    }
}

export function buildRefMap(config: GuildConfig, state: RefState, persisted?: Partial<RefMap> | null): RefMap {
    const map: RefMap = {
        roles: { "@everyone": state.guild.id },
        categories: {},
        channels: {},
        webhooks: {},
    };
    if (persisted) {
        seedPersisted(map, persisted);
    } else {
        bootstrapByName(config.roles, state.roles, map.roles);
        bootstrapByName(config.categories, state.categories, map.categories);
        bootstrapEveryChannel(config, state, map);
    }
    collectIds(config.roles, map.roles);
    collectIds(config.categories, map.categories);
    collectIds(
        config.categories?.flatMap((c) => c.channels ?? []),
        map.channels,
    );
    collectIds(config.rootChannels, map.channels);
    bootstrapWebhooks(config, state, map);
    return map;
}

function seedPersisted(map: RefMap, persisted: Partial<RefMap>): void {
    Object.assign(map.roles, persisted.roles ?? {});
    Object.assign(map.categories, persisted.categories ?? {});
    Object.assign(map.channels, persisted.channels ?? {});
    Object.assign(map.webhooks, persisted.webhooks ?? {});
}
