import {
    ChannelType,
    OverwriteType,
    type AnyThreadChannel,
    type Guild,
    type GuildBasedChannel,
    type GuildOnboardingPrompt,
    type GuildTextBasedChannel,
    type NonThreadGuildBasedChannel,
    type Role,
} from "discord.js";
import { CHANNEL_LABELS as TYPE_LABEL } from "../../core/constants/channel.constants.ts";
import { isPresent } from "../../core/rules/difference.rule.ts";
import { exactRights, type RoleOverwrite } from "../../core/rules/permission.rule.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type {
    GuildState,
    StateCategory,
    StateChannel,
    StateOnboarding,
    StateOverwrite,
    StatePrompt,
} from "../../core/types/guild.types.ts";

const IMAGE_SIZE = 1024;

function overwritesOf(ch: NonThreadGuildBasedChannel): StateOverwrite[] {
    return [...ch.permissionOverwrites.cache.values()].map((o) => ({
        targetId: o.id,
        targetType: o.type === OverwriteType.Role ? "role" : "member",
        allowBits: o.allow.bitfield.toString(),
        denyBits: o.deny.bitfield.toString(),
    }));
}

function forumFieldsOf(ch: NonThreadGuildBasedChannel): Partial<StateChannel> {
    return {
        availableTags: "availableTags" in ch ? ch.availableTags : null,
        defaultReactionEmoji: "defaultReactionEmoji" in ch ? ch.defaultReactionEmoji : null,
        defaultSortOrder: "defaultSortOrder" in ch ? ch.defaultSortOrder : null,
        defaultForumLayout: "defaultForumLayout" in ch ? ch.defaultForumLayout : null,
    };
}

function channelOf(ch: NonThreadGuildBasedChannel): StateChannel {
    return {
        id: ch.id,
        name: ch.name,
        type: TYPE_LABEL[ch.type] ?? "unknown",
        parentId: ch.parentId ?? null,
        position: ch.rawPosition,
        topic: "topic" in ch ? (ch.topic ?? null) : null,
        slowmode: "rateLimitPerUser" in ch ? (ch.rateLimitPerUser ?? null) : null,
        nsfw: "nsfw" in ch ? ch.nsfw : false,
        ...forumFieldsOf(ch),
        overwrites: overwritesOf(ch),
    };
}

function promptOf(p: GuildOnboardingPrompt): StatePrompt {
    return {
        id: p.id,
        title: p.title,
        type: p.type,
        singleSelect: p.singleSelect,
        required: p.required,
        inOnboarding: p.inOnboarding,
        options: [...p.options.values()].map((o) => ({
            id: o.id,
            title: o.title,
            description: o.description ?? null,
            emoji: o.emoji?.toString() ?? null,
            channelIds: [...o.channels.keys()],
            roleIds: [...o.roles.keys()],
        })),
    };
}

export async function fetchOnboarding(guild: Guild): Promise<StateOnboarding | null> {
    const onboarding = await guild.fetchOnboarding().catch(() => null);
    if (!onboarding) {
        return null;
    }
    return {
        enabled: onboarding.enabled,
        mode: onboarding.mode,
        prompts: [...onboarding.prompts.values()].map(promptOf),
        defaultChannelIds: [...onboarding.defaultChannels.keys()],
    };
}

function rolesOf(guild: Guild): GuildState["roles"] {
    return [...guild.roles.cache.values()].map((r) => ({
        id: r.id,
        name: r.name,
        color: r.hexColor,
        permsBits: r.permissions.bitfield.toString(),
        hoist: r.hoist,
        mentionable: r.mentionable,
        position: r.position,
        managed: r.managed,
    }));
}

function placedChannels(guild: Guild): { categories: StateCategory[]; channels: StateChannel[] } {
    const categories: StateCategory[] = [];
    const channels: StateChannel[] = [];
    for (const ch of guild.channels.cache.values()) {
        if (ch.isThread()) {
            continue;
        }
        if (ch.type === ChannelType.GuildCategory) {
            categories.push({ id: ch.id, name: ch.name, position: ch.rawPosition, overwrites: overwritesOf(ch) });
        } else {
            channels.push(channelOf(ch));
        }
    }
    return { categories, channels };
}

function guildOf(guild: Guild): GuildState["guild"] {
    return {
        id: guild.id,
        name: guild.name,
        description: guild.description ?? null,
        verification: guild.verificationLevel,
        filter: guild.explicitContentFilter,
        notifications: guild.defaultMessageNotifications,
        iconUrl: guild.iconURL({ size: IMAGE_SIZE }) ?? null,
        bannerUrl: guild.bannerURL({ size: IMAGE_SIZE }) ?? null,
        splashUrl: guild.splashURL({ size: IMAGE_SIZE }) ?? null,
    };
}

export async function fetchCurrentState(bridge: Bridge): Promise<GuildState> {
    const guild = await bridge.getGuild();
    await guild.channels.fetch(undefined, { force: true });
    await guild.roles.fetch(undefined, { force: true });
    const onboarding = await fetchOnboarding(guild);
    const webhooksMap = await guild.fetchWebhooks().catch(() => null);
    const webhooks = [...(webhooksMap?.values() ?? [])].map((w) => ({
        id: w.id,
        name: w.name,
        channelId: w.channelId,
    }));
    return {
        guild: guildOf(guild),
        roles: rolesOf(guild),
        ...placedChannels(guild),
        webhooks,
        onboarding,
    };
}

export async function fetchChannel(guild: Guild, id: string, kind = "channel"): Promise<GuildBasedChannel> {
    const ch = await guild.channels.fetch(id);
    if (!ch) {
        throw new Error(`${kind} ${id} not found`);
    }
    return ch;
}

export async function fetchCategoryRights(guild: Guild, id: string | null): Promise<StateOverwrite[]> {
    if (id === null) {
        return [];
    }
    const category = await guild.channels.fetch(id, { force: true });
    if (!category || category.isThread()) {
        throw new Error(`category ${id} not found`);
    }
    return overwritesOf(category);
}

export async function fetchExactRights(guild: Guild, ch: GuildBasedChannel): Promise<StateOverwrite[]> {
    return ch.isThread() ? [] : exactRights(await fetchCategoryRights(guild, ch.parentId), overwritesOf(ch));
}

export async function fetchRoleOverwrites(guild: Guild, roleId: string): Promise<RoleOverwrite[]> {
    const channels = await guild.channels.fetch(undefined, { force: true });
    return [...channels.values()].filter(isPresent).flatMap((ch) =>
        overwritesOf(ch)
            .filter((held) => held.targetId === roleId)
            .map(({ allowBits, denyBits }) => ({ channelId: ch.id, allowBits, denyBits })),
    );
}

export async function fetchPlacedChannel(
    guild: Guild,
    id: string,
    kind = "channel",
): Promise<NonThreadGuildBasedChannel> {
    const ch = await fetchChannel(guild, id, kind);
    if (ch.isThread()) {
        throw new Error(`${kind} ${id} is a thread`);
    }
    return ch;
}

export async function fetchTextChannel(guild: Guild, id: string, kind = "channel"): Promise<GuildTextBasedChannel> {
    const ch = await fetchChannel(guild, id, kind);
    if (!ch.isTextBased()) {
        throw new Error(`${kind} ${id} holds no messages (type ${ch.type})`);
    }
    return ch;
}

export async function fetchThread(guild: Guild, id: string): Promise<AnyThreadChannel> {
    const ch = await fetchChannel(guild, id, "thread");
    if (!ch.isThread()) {
        throw new Error(`channel ${id} is not a thread (type ${ch.type})`);
    }
    return ch;
}

export async function fetchThreadParent(guild: Guild, id: string) {
    const ch = await fetchChannel(guild, id, "parent channel");
    if (ch.isThread() || !("threads" in ch)) {
        throw new Error(`channel ${id} holds no threads (type ${ch.type})`);
    }
    return ch;
}

export async function fetchRole(guild: Guild, id: string): Promise<Role> {
    const role = await guild.roles.fetch(id);
    if (!role) {
        throw new Error(`role ${id} not found`);
    }
    return role;
}
