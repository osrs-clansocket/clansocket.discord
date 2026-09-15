import { ChannelType } from "discord.js";

const TYPE_LABEL = {
    [ChannelType.GuildText]: "text",
    [ChannelType.GuildVoice]: "voice",
    [ChannelType.GuildCategory]: "category",
    [ChannelType.GuildAnnouncement]: "announcement",
    [ChannelType.GuildStageVoice]: "stage",
    [ChannelType.GuildForum]: "forum",
    [ChannelType.GuildMedia]: "media",
};

export async function fetchCurrentState(bridge) {
    const guild = await bridge.getGuild();
    await guild.channels.fetch(undefined, { force: true });
    await guild.roles.fetch(undefined, { force: true });
    const onboarding = await guild.fetchOnboarding().catch(() => null);
    const webhooksMap = await guild.fetchWebhooks().catch(() => null);
    const webhooks = webhooksMap
        ? [...webhooksMap.values()].map((w) => ({ id: w.id, name: w.name, channelId: w.channelId }))
        : [];

    const roles = [...guild.roles.cache.values()].map((r) => ({
        id: r.id,
        name: r.name,
        color: r.hexColor,
        permsBits: r.permissions.bitfield.toString(),
        hoist: r.hoist,
        mentionable: r.mentionable,
        position: r.position,
        managed: r.managed,
    }));

    const categories = [];
    const channels = [];
    for (const ch of guild.channels.cache.values()) {
        if (ch.isThread?.()) continue;
        const overwrites = [...ch.permissionOverwrites.cache.values()].map((o) => ({
            targetId: o.id,
            targetType: o.type === 0 ? "role" : "member",
            allowBits: o.allow.bitfield.toString(),
            denyBits: o.deny.bitfield.toString(),
        }));
        if (ch.type === ChannelType.GuildCategory) {
            categories.push({
                id: ch.id,
                name: ch.name,
                position: ch.rawPosition,
                overwrites,
            });
        } else {
            channels.push({
                id: ch.id,
                name: ch.name,
                type: TYPE_LABEL[ch.type] ?? "unknown",
                parentId: ch.parentId ?? null,
                position: ch.rawPosition,
                topic: ch.topic ?? null,
                slowmode: ch.rateLimitPerUser ?? null,
                nsfw: ch.nsfw ?? false,
                availableTags: ch.availableTags ?? null,
                defaultReactionEmoji: ch.defaultReactionEmoji ?? null,
                defaultSortOrder: ch.defaultSortOrder ?? null,
                defaultForumLayout: ch.defaultForumLayout ?? null,
                overwrites,
            });
        }
    }

    return {
        guild: {
            id: guild.id,
            name: guild.name,
            description: guild.description ?? null,
            verification: guild.verificationLevel,
            filter: guild.explicitContentFilter,
            notifications: guild.defaultMessageNotifications,
            iconUrl: guild.iconURL({ size: 1024 }) ?? null,
            bannerUrl: guild.bannerURL({ size: 1024 }) ?? null,
            splashUrl: guild.splashURL({ size: 1024 }) ?? null,
        },
        roles,
        categories,
        channels,
        webhooks,
        onboarding: onboarding
            ? {
                  enabled: onboarding.enabled ?? false,
                  mode: onboarding.mode ?? null,
                  prompts: Array.isArray(onboarding.prompts)
                      ? onboarding.prompts.map((p) => ({ id: p.id, title: p.title, type: p.type }))
                      : [],
                  defaultChannelIds: onboarding.defaultChannelIds ? [...onboarding.defaultChannelIds] : [],
              }
            : null,
    };
}
