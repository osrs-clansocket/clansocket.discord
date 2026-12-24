import type { ConfigCategory, ConfigChannel, ConfigEntity, GuildConfig, RefMap } from "../types/preset.types.ts";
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

function bootstrapByName(items: ConfigEntity[] | undefined, live: NamedRow[], target: Record<string, string>): void {
    for (const item of items ?? []) {
        const match = needsLookup(item, target) ? live.find((x) => x.name === item.name) : undefined;
        if (match) {
            target[item.ref] = match.id;
        }
    }
}

function bootstrapChannels(
    channels: ConfigChannel[],
    parentId: string | null | undefined,
    state: RefState,
    target: Record<string, string>,
): void {
    for (const ch of channels) {
        const match = needsLookup(ch, target)
            ? state.channels.find((x) => x.name === ch.name && x.parentId === parentId)
            : undefined;
        if (match) {
            target[ch.ref] = match.id;
        }
    }
}

function bootstrapChildChannels(categories: ConfigCategory[] | undefined, state: RefState, map: RefMap): void {
    for (const c of categories ?? []) {
        if (Array.isArray(c.channels)) {
            bootstrapChannels(c.channels, map.categories[c.ref], state, map.channels);
        }
    }
}

function bootstrapWebhooks(config: GuildConfig, state: RefState, map: RefMap): void {
    if (!Array.isArray(config.webhooks) || !Array.isArray(state.webhooks)) {
        return;
    }
    for (const w of config.webhooks) {
        const channelId = w.ref && !map.webhooks[w.ref] ? map.channels[w.channel] : undefined;
        const match = channelId
            ? state.webhooks.find((x) => x.name === w.name && x.channelId === channelId)
            : undefined;
        if (match) {
            map.webhooks[w.ref] = match.id;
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
        bootstrapChildChannels(config.categories, state, map);
        bootstrapChannels(config.rootChannels ?? [], null, state, map.channels);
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
