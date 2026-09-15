import { decodePermissions } from "../bridge/permissions-encoder.ts";
import { slugify, uniqueSlug } from "./slugifier.ts";
import type { Mode } from "../types/preset-types.ts";

interface SnapshotOptions {
    mode?: Mode;
    includeIds?: boolean;
    includeOverwrites?: boolean;
}

interface ReverseRefMap {
    roleIdToRef: Record<string, string>;
    channelIdToRef: Record<string, string>;
    categoryIdToRef: Record<string, string>;
    everyoneId: string;
}

function buildRoles(state: any, includeIds: boolean, taken: Set<string>, reverse: ReverseRefMap): any[] {
    const result: any[] = [];
    for (const r of state.roles) {
        if (r.id === state.guild.id) {
            reverse.roleIdToRef[r.id] = "@everyone";
            continue;
        }
        if (r.managed) continue;
        const ref = uniqueSlug(slugify(r.name), taken);
        reverse.roleIdToRef[r.id] = ref;
        const entry: any = {
            ref,
            name: r.name,
            color: r.color,
            hoist: r.hoist,
            mentionable: r.mentionable,
            perms: decodePermissions(BigInt(r.permsBits)).join(","),
            position: r.position,
        };
        if (includeIds) entry.id = r.id;
        result.push(entry);
    }
    return result;
}

function buildChannelEntry(ch: any, ref: string, includeIds: boolean): any {
    const entry: any = { ref, name: ch.name, type: ch.type };
    if (ch.topic) entry.topic = ch.topic;
    if (ch.slowmode) entry.slowmode = ch.slowmode;
    if (ch.nsfw) entry.nsfw = true;
    if (includeIds) entry.id = ch.id;
    return entry;
}

function buildCategoriesAndChannels(
    state: any,
    includeIds: boolean,
    taken: Set<string>,
    reverse: ReverseRefMap,
): { categories: any[]; rootChannels: any[] } {
    const categories: any[] = [];
    const categoryRefs: Record<string, string> = {};
    for (const c of state.categories) {
        const ref = uniqueSlug(slugify(c.name), taken);
        categoryRefs[c.id] = ref;
        reverse.categoryIdToRef[c.id] = ref;
        const entry: any = { ref, name: c.name, channels: [] };
        if (includeIds) entry.id = c.id;
        categories.push(entry);
    }
    const catByRef: Record<string, any> = {};
    for (const cat of categories) catByRef[cat.ref] = cat;
    const rootChannels: any[] = [];
    for (const ch of state.channels) {
        const ref = uniqueSlug(slugify(ch.name), taken);
        reverse.channelIdToRef[ch.id] = ref;
        const entry = buildChannelEntry(ch, ref, includeIds);
        if (ch.parentId && categoryRefs[ch.parentId]) {
            catByRef[categoryRefs[ch.parentId]].channels.push(entry);
        } else {
            rootChannels.push(entry);
        }
    }
    return { categories, rootChannels };
}

function reverseRoleRef(targetId: string, reverse: ReverseRefMap): string {
    if (targetId === reverse.everyoneId) return "@everyone";
    return reverse.roleIdToRef[targetId] ?? targetId;
}

function buildPermissionsFromEntity(entity: any, entityRef: string, reverse: ReverseRefMap, out: any[]): void {
    if (!Array.isArray(entity.overwrites)) return;
    for (const o of entity.overwrites) {
        if (o.targetType !== "role") continue;
        const roleRef = reverseRoleRef(o.targetId, reverse);
        const entry: any = { channel: entityRef, role: roleRef };
        const allow = decodePermissions(BigInt(o.allowBits));
        const deny = decodePermissions(BigInt(o.denyBits));
        if (allow.length > 0) entry.allow = allow.join(",");
        if (deny.length > 0) entry.deny = deny.join(",");
        if (entry.allow || entry.deny) out.push(entry);
    }
}

function buildPermissions(state: any, reverse: ReverseRefMap): any[] {
    const out: any[] = [];
    for (const cat of state.categories) {
        const ref = reverse.categoryIdToRef[cat.id];
        if (ref) buildPermissionsFromEntity(cat, ref, reverse, out);
    }
    for (const ch of state.channels) {
        const ref = reverse.channelIdToRef[ch.id];
        if (ref) buildPermissionsFromEntity(ch, ref, reverse, out);
    }
    return out;
}

function buildWebhooks(state: any, includeIds: boolean, taken: Set<string>, reverse: ReverseRefMap): any[] {
    if (!Array.isArray(state.webhooks)) return [];
    const out: any[] = [];
    for (const w of state.webhooks) {
        const channelRef = reverse.channelIdToRef[w.channelId];
        if (!channelRef) continue;
        const ref = uniqueSlug(slugify(w.name), taken);
        const entry: any = { ref, channel: channelRef, name: w.name };
        if (includeIds) entry.id = w.id;
        out.push(entry);
    }
    return out;
}

function buildOnboarding(state: any, reverse: ReverseRefMap): any | null {
    if (!state.onboarding) return null;
    const defaultChannels = (state.onboarding.defaultChannelIds ?? [])
        .map((id: string) => reverse.channelIdToRef[id])
        .filter((ref: string | undefined): ref is string => Boolean(ref));
    return {
        mode: state.onboarding.mode,
        enabled: state.onboarding.enabled,
        defaultChannels,
        prompts: state.onboarding.prompts ?? [],
    };
}

export function stateToConfig(state: any, opts: SnapshotOptions = {}): any {
    const mode: Mode = opts.mode ?? "preset";
    const includeIds = opts.includeIds ?? false;
    const taken = new Set<string>();
    const reverse: ReverseRefMap = {
        roleIdToRef: {},
        channelIdToRef: {},
        categoryIdToRef: {},
        everyoneId: state.guild.id,
    };
    const roles = buildRoles(state, includeIds, taken, reverse);
    const { categories, rootChannels } = buildCategoriesAndChannels(state, includeIds, taken, reverse);
    const permissions = opts.includeOverwrites !== false ? buildPermissions(state, reverse) : [];
    const webhooks = buildWebhooks(state, includeIds, taken, reverse);
    const onboarding = buildOnboarding(state, reverse);
    const config: any = {
        mode,
        guild: { description: state.guild.description ?? "" },
        roles,
        categories,
        rootChannels,
        permissions,
        webhooks,
    };
    if (onboarding) config.onboarding = onboarding;
    return config;
}
