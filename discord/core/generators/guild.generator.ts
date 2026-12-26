import { decodePermissions } from "../converters/permission.converter.ts";
import { slugify, uniqueSlug } from "../formatters/slug.formatter.ts";
import type {
    ConfigCategory,
    ConfigChannel,
    ConfigOnboarding,
    ConfigPermission,
    ConfigPromptOption,
    ConfigRole,
    ConfigWebhook,
    GuildConfig,
    Mode,
} from "../types/preset.types.ts";
import type { GuildState, StateCategory, StateChannel, StatePromptOption } from "../types/guild.types.ts";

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

interface Snapshot {
    state: GuildState;
    includeIds: boolean;
    taken: Set<string>;
    reverse: ReverseRefMap;
}

function withId<T extends object>(entry: T, id: string, includeIds: boolean): T & { id?: string } {
    return includeIds ? { ...entry, id } : entry;
}

function buildRoles(snap: Snapshot): ConfigRole[] {
    const result: ConfigRole[] = [];
    for (const r of snap.state.roles) {
        if (r.id === snap.state.guild.id) {
            snap.reverse.roleIdToRef[r.id] = "@everyone";
        } else if (!r.managed) {
            const ref = uniqueSlug(slugify(r.name), snap.taken);
            snap.reverse.roleIdToRef[r.id] = ref;
            const entry: ConfigRole = {
                ref,
                name: r.name,
                color: r.color,
                hoist: r.hoist,
                mentionable: r.mentionable,
                perms: decodePermissions(BigInt(r.permsBits)).join(","),
                position: r.position,
            };
            result.push(withId(entry, r.id, snap.includeIds));
        }
    }
    return result;
}

function buildChannelEntry(ch: StateChannel, ref: string, includeIds: boolean): ConfigChannel {
    const entry: ConfigChannel = { ref, name: ch.name, type: ch.type };
    if (ch.topic) {
        entry.topic = ch.topic;
    }
    if (ch.slowmode) {
        entry.slowmode = ch.slowmode;
    }
    if (ch.nsfw) {
        entry.nsfw = true;
    }
    return withId(entry, ch.id, includeIds);
}

function buildCategories(snap: Snapshot): Map<string, ConfigCategory & { channels: ConfigChannel[] }> {
    const byId = new Map<string, ConfigCategory & { channels: ConfigChannel[] }>();
    for (const c of snap.state.categories) {
        const ref = uniqueSlug(slugify(c.name), snap.taken);
        snap.reverse.categoryIdToRef[c.id] = ref;
        byId.set(c.id, withId({ ref, name: c.name, channels: [] as ConfigChannel[] }, c.id, snap.includeIds));
    }
    return byId;
}

function buildCategoriesAndChannels(snap: Snapshot): { categories: ConfigCategory[]; rootChannels: ConfigChannel[] } {
    const byId = buildCategories(snap);
    const rootChannels: ConfigChannel[] = [];
    for (const ch of snap.state.channels) {
        const ref = uniqueSlug(slugify(ch.name), snap.taken);
        snap.reverse.channelIdToRef[ch.id] = ref;
        const entry = buildChannelEntry(ch, ref, snap.includeIds);
        const parent = ch.parentId ? byId.get(ch.parentId) : undefined;
        if (parent) {
            parent.channels.push(entry);
        } else {
            rootChannels.push(entry);
        }
    }
    return { categories: [...byId.values()], rootChannels };
}

function reverseRoleRef(targetId: string, reverse: ReverseRefMap): string {
    if (targetId === reverse.everyoneId) {
        return "@everyone";
    }
    return reverse.roleIdToRef[targetId] ?? targetId;
}

function permissionsOf(entity: StateCategory, entityRef: string, reverse: ReverseRefMap): ConfigPermission[] {
    return entity.overwrites
        .filter((o) => o.targetType === "role")
        .flatMap((o) => {
            const entry: ConfigPermission = { channel: entityRef, role: reverseRoleRef(o.targetId, reverse) };
            const allow = decodePermissions(BigInt(o.allowBits));
            const deny = decodePermissions(BigInt(o.denyBits));
            if (allow.length > 0) {
                entry.allow = allow.join(",");
            }
            if (deny.length > 0) {
                entry.deny = deny.join(",");
            }
            return entry.allow || entry.deny ? [entry] : [];
        });
}

function buildPermissions(state: GuildState, reverse: ReverseRefMap): ConfigPermission[] {
    const entities: [StateCategory, string | undefined][] = [
        ...state.categories.map((c): [StateCategory, string | undefined] => [c, reverse.categoryIdToRef[c.id]]),
        ...state.channels.map((c): [StateCategory, string | undefined] => [c, reverse.channelIdToRef[c.id]]),
    ];
    return entities.flatMap(([entity, ref]) => (ref ? permissionsOf(entity, ref, reverse) : []));
}

function buildWebhooks(snap: Snapshot): ConfigWebhook[] {
    return snap.state.webhooks.flatMap((w) => {
        const channelRef = snap.reverse.channelIdToRef[w.channelId];
        if (!channelRef) {
            return [];
        }
        const ref = uniqueSlug(slugify(w.name), snap.taken);
        return [withId({ ref, channel: channelRef, name: w.name }, w.id, snap.includeIds)];
    });
}

function buildAnswer(option: StatePromptOption, reverse: ReverseRefMap): ConfigPromptOption {
    return {
        title: option.title,
        description: option.description,
        emoji: option.emoji,
        channels: option.channelIds.map((id) => reverse.channelIdToRef[id] ?? id),
        roles: option.roleIds.map((id) => reverse.roleIdToRef[id] ?? id),
    };
}

function buildOnboarding(state: GuildState, reverse: ReverseRefMap): ConfigOnboarding | null {
    if (!state.onboarding) {
        return null;
    }
    const defaultChannels = state.onboarding.defaultChannelIds
        .map((id) => reverse.channelIdToRef[id])
        .filter((ref): ref is string => Boolean(ref));
    return {
        mode: state.onboarding.mode,
        enabled: state.onboarding.enabled,
        defaultChannels,
        prompts: state.onboarding.prompts.map((prompt) => ({
            ...prompt,
            options: prompt.options.map((option) => buildAnswer(option, reverse)),
        })),
    };
}

type SnapshotKey = "roles" | "categories" | "rootChannels" | "permissions" | "webhooks";

export type SnapshotConfig = GuildConfig & { [K in SnapshotKey]-?: NonNullable<GuildConfig[K]> };

export function stateToConfig(state: GuildState, opts: SnapshotOptions = {}): SnapshotConfig {
    const reverse: ReverseRefMap = {
        roleIdToRef: {},
        channelIdToRef: {},
        categoryIdToRef: {},
        everyoneId: state.guild.id,
    };
    const snap: Snapshot = { state, includeIds: opts.includeIds ?? false, taken: new Set<string>(), reverse };
    const roles = buildRoles(snap);
    const { categories, rootChannels } = buildCategoriesAndChannels(snap);
    const config: SnapshotConfig = {
        mode: opts.mode ?? "preset",
        guild: { description: state.guild.description ?? "" },
        roles,
        categories,
        rootChannels,
        permissions: opts.includeOverwrites !== false ? buildPermissions(state, reverse) : [],
        webhooks: buildWebhooks(snap),
    };
    const onboarding = buildOnboarding(state, reverse);
    if (onboarding) {
        config.onboarding = onboarding;
    }
    return config;
}
