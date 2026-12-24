import type { RefMap } from "../types/preset.types.ts";

interface LiveState {
    roles: { id: string }[];
    categories: { id: string }[];
    channels: { id: string }[];
    webhooks?: { id: string }[];
}

function filterLive(map: Record<string, string>, liveIds: Set<string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [ref, id] of Object.entries(map)) {
        if (liveIds.has(id)) {
            result[ref] = id;
        }
    }
    return result;
}

function collectIds(items: { id: string }[] | undefined): Set<string> {
    return new Set(Array.isArray(items) ? items.map((item) => item.id) : []);
}

export function pruneRefs(refMap: RefMap, live: LiveState): RefMap {
    return {
        roles: filterLive(refMap.roles, collectIds(live.roles)),
        categories: filterLive(refMap.categories, collectIds(live.categories)),
        channels: filterLive(refMap.channels, collectIds(live.channels)),
        webhooks: filterLive(refMap.webhooks, collectIds(live.webhooks)),
    };
}
