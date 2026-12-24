import type { GuildConfig, Policy, RefMap } from "../types/preset.types.ts";
import type { OrphanState } from "../types/guild.types.ts";

type OrphanRole = OrphanState["roles"][number];
import type { OrphanLists } from "../types/difference.types.ts";
import { childrenOf, collectExternalIds, eachConfigEntity } from "../resolvers/reference.resolver.ts";

const DEFAULT_POLICY: Policy = {
    orphanRoles: "keep",
    orphanChannels: "delete",
    orphanCategories: "delete",
    orphanWebhooks: "keep",
};

interface Claims {
    claimed: Set<string>;
    external: Set<string>;
}

function claimedIdSet(config: GuildConfig, refMap: RefMap): Set<string> {
    const set = new Set<string>();
    eachConfigEntity(config, (entry, kind) => {
        const id = entry.id || (entry.ref ? refMap[kind][entry.ref] : undefined);
        if (id) {
            set.add(id);
        }
    });
    return set;
}

function unclaimed(claims: Claims, id: string): boolean {
    return !claims.claimed.has(id) && !claims.external.has(id);
}

function botHighestRolePosition(state: OrphanState): number {
    return Math.max(-1, ...state.roles.filter((r) => r.managed).map((r) => r.position));
}

function isOrphanRole(r: OrphanRole, state: OrphanState, claims: Claims, botMax: number): boolean {
    return r.id !== state.guild.id && !r.managed && unclaimed(claims, r.id) && r.position < botMax;
}

function detectRoleOrphans(state: OrphanState, claims: Claims): OrphanLists["roles"] {
    const botMax = botHighestRolePosition(state);
    return state.roles.filter((r) => isOrphanRole(r, state, claims, botMax)).map((r) => ({ id: r.id, name: r.name }));
}

export function detectOrphans(
    config: GuildConfig,
    state: OrphanState,
    refMap: RefMap,
    policy: Policy = DEFAULT_POLICY,
): OrphanLists {
    const claims = { claimed: claimedIdSet(config, refMap), external: collectExternalIds(config) };
    const free = (id: string) => unclaimed(claims, id);
    return {
        channels: deleting(policy.orphanChannels, () =>
            state.channels.filter((ch) => free(ch.id)).map((ch) => ({ id: ch.id, name: ch.name })),
        ),
        categories: deleting(policy.orphanCategories, () =>
            state.categories
                .filter((c) => free(c.id))
                .map((c) => ({ id: c.id, name: c.name, children: childrenOf(state, c.id) })),
        ),
        roles: deleting(policy.orphanRoles, () => detectRoleOrphans(state, claims)),
        webhooks: deleting(policy.orphanWebhooks, () =>
            (state.webhooks ?? [])
                .filter((w) => free(w.id))
                .map((w) => ({ id: w.id, name: w.name, channelId: w.channelId })),
        ),
    };
}

function deleting<T>(rule: string, list: () => T[]): T[] {
    return rule === "delete" ? list() : [];
}

export function mergePolicy(configPolicy: Partial<Policy> | undefined): Policy {
    return { ...DEFAULT_POLICY, ...(configPolicy ?? {}) };
}
