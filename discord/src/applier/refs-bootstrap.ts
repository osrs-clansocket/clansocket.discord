function collectIds(items: any, target: Record<string, any>): void {
    if (!Array.isArray(items)) return;
    for (const item of items) {
        if (item.id) target[item.ref] = item.id;
    }
}

function collectChildChannelIds(categories: any, target: Record<string, any>): void {
    if (!Array.isArray(categories)) return;
    for (const c of categories) {
        collectIds(c.channels, target);
    }
}

function bootstrapByName(items: any[] | undefined, liveArr: any[], target: Record<string, any>): void {
    if (!Array.isArray(items)) return;
    for (const item of items) {
        if (!item.ref || target[item.ref] || item.id) continue;
        const match = liveArr.find((x) => x.name === item.name);
        if (match) target[item.ref] = match.id;
    }
}

function bootstrapChildChannels(
    categories: any[] | undefined,
    state: any,
    channelTarget: Record<string, any>,
    categoryTarget: Record<string, any>,
): void {
    if (!Array.isArray(categories)) return;
    for (const c of categories) {
        if (!Array.isArray(c.channels)) continue;
        const parentId = categoryTarget[c.ref];
        for (const ch of c.channels) {
            if (!ch.ref || channelTarget[ch.ref] || ch.id) continue;
            const match = state.channels.find((x: any) => x.name === ch.name && x.parentId === parentId);
            if (match) channelTarget[ch.ref] = match.id;
        }
    }
}

function bootstrapRootChannels(rootChannels: any[] | undefined, state: any, target: Record<string, any>): void {
    if (!Array.isArray(rootChannels)) return;
    for (const ch of rootChannels) {
        if (!ch.ref || target[ch.ref] || ch.id) continue;
        const match = state.channels.find((x: any) => x.name === ch.name && x.parentId === null);
        if (match) target[ch.ref] = match.id;
    }
}

function bootstrapWebhooks(
    webhooks: any[] | undefined,
    state: any,
    webhookTarget: Record<string, any>,
    channelTarget: Record<string, any>,
): void {
    if (!Array.isArray(webhooks) || !Array.isArray(state.webhooks)) return;
    for (const w of webhooks) {
        if (!w.ref || webhookTarget[w.ref]) continue;
        const channelId = channelTarget[w.channel];
        if (!channelId) continue;
        const match = state.webhooks.find((x: any) => x.name === w.name && x.channelId === channelId);
        if (match) webhookTarget[w.ref] = match.id;
    }
}

export function buildRefMap(config: any, state: any, persisted?: any) {
    const map: Record<string, Record<string, any>> = {
        roles: { "@everyone": state.guild.id },
        categories: {},
        channels: {},
        webhooks: {},
    };
    if (persisted) {
        Object.assign(map.roles, persisted.roles ?? {});
        Object.assign(map.categories, persisted.categories ?? {});
        Object.assign(map.channels, persisted.channels ?? {});
        Object.assign(map.webhooks, persisted.webhooks ?? {});
    } else {
        bootstrapByName(config.roles, state.roles, map.roles);
        bootstrapByName(config.categories, state.categories, map.categories);
        bootstrapChildChannels(config.categories, state, map.channels, map.categories);
        bootstrapRootChannels(config.rootChannels, state, map.channels);
    }
    collectIds(config.roles, map.roles);
    collectIds(config.categories, map.categories);
    collectChildChannelIds(config.categories, map.channels);
    collectIds(config.rootChannels, map.channels);
    bootstrapWebhooks(config.webhooks, state, map.webhooks, map.channels);
    return map;
}
