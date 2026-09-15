import type { Policy } from "../types/preset-types.ts";
import { collectExternalIds } from "./external-collector.ts";

const DEFAULT_POLICY: Policy = {
    orphanRoles: "keep",
    orphanChannels: "delete",
    orphanCategories: "delete",
    orphanWebhooks: "keep",
};

function addClaim(
    set: Set<string>,
    ref: string | undefined,
    explicitId: string | undefined,
    refMap: Record<string, string>,
): void {
    if (explicitId) {
        set.add(explicitId);
        return;
    }
    if (!ref) return;
    const id = refMap[ref];
    if (id) set.add(id);
}

function claimedIdSet(config: any, refMap: any): Set<string> {
    const set = new Set<string>();
    for (const r of config.roles ?? []) addClaim(set, r.ref, r.id, refMap.roles);
    for (const c of config.categories ?? []) {
        addClaim(set, c.ref, c.id, refMap.categories);
        for (const ch of c.channels ?? []) addClaim(set, ch.ref, ch.id, refMap.channels);
    }
    for (const ch of config.rootChannels ?? []) addClaim(set, ch.ref, ch.id, refMap.channels);
    for (const w of config.webhooks ?? []) addClaim(set, w.ref, w.id, refMap.webhooks);
    return set;
}

function botHighestRolePosition(state: any): number {
    let max = -1;
    for (const r of state.roles) {
        if (r.managed && r.position > max) max = r.position;
    }
    return max;
}

interface OrphanLists {
    channels: { id: string; name: string }[];
    categories: { id: string; name: string; children: { id: string; name: string }[] }[];
    roles: { id: string; name: string }[];
    webhooks: { id: string; name: string; channelId: string }[];
}

function detectChannelOrphans(state: any, claimed: Set<string>, external: Set<string>): OrphanLists["channels"] {
    return state.channels
        .filter((ch: any) => !claimed.has(ch.id) && !external.has(ch.id))
        .map((ch: any) => ({ id: ch.id, name: ch.name }));
}

function detectCategoryOrphans(state: any, claimed: Set<string>, external: Set<string>): OrphanLists["categories"] {
    return state.categories
        .filter((c: any) => !claimed.has(c.id) && !external.has(c.id))
        .map((c: any) => ({
            id: c.id,
            name: c.name,
            children: state.channels
                .filter((ch: any) => ch.parentId === c.id)
                .map((ch: any) => ({ id: ch.id, name: ch.name })),
        }));
}

function detectRoleOrphans(state: any, claimed: Set<string>, external: Set<string>): OrphanLists["roles"] {
    const botMax = botHighestRolePosition(state);
    return state.roles
        .filter((r: any) => {
            if (r.id === state.guild.id) return false;
            if (r.managed) return false;
            if (claimed.has(r.id)) return false;
            if (external.has(r.id)) return false;
            if (r.position >= botMax) return false;
            return true;
        })
        .map((r: any) => ({ id: r.id, name: r.name }));
}

function detectWebhookOrphans(state: any, claimed: Set<string>, external: Set<string>): OrphanLists["webhooks"] {
    return (state.webhooks ?? [])
        .filter((w: any) => !claimed.has(w.id) && !external.has(w.id))
        .map((w: any) => ({ id: w.id, name: w.name, channelId: w.channelId }));
}

export function detectOrphans(config: any, state: any, refMap: any, policy: Policy = DEFAULT_POLICY): OrphanLists {
    const claimed = claimedIdSet(config, refMap);
    const external = collectExternalIds(config);
    return {
        channels: policy.orphanChannels === "delete" ? detectChannelOrphans(state, claimed, external) : [],
        categories: policy.orphanCategories === "delete" ? detectCategoryOrphans(state, claimed, external) : [],
        roles: policy.orphanRoles === "delete" ? detectRoleOrphans(state, claimed, external) : [],
        webhooks: policy.orphanWebhooks === "delete" ? detectWebhookOrphans(state, claimed, external) : [],
    };
}

export function mergePolicy(configPolicy: Partial<Policy> | undefined): Policy {
    return { ...DEFAULT_POLICY, ...(configPolicy ?? {}) };
}
