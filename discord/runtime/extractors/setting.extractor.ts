import type { Guild, GuildOnboardingPrompt, GuildOnboardingPromptOption } from "discord.js";
import { safe } from "../adapters/bridge.adapter.ts";

const IMAGE_SIZE = 1024;

function countsOf(guild: Guild) {
    return {
        memberCount: guild.memberCount,
        approximateMemberCount: guild.approximateMemberCount ?? null,
        approximatePresenceCount: guild.approximatePresenceCount ?? null,
        preferredLocale: guild.preferredLocale ?? null,
        premiumTier: guild.premiumTier,
        premiumSubscriptionCount: guild.premiumSubscriptionCount ?? null,
    };
}

function channelsOf(guild: Guild) {
    return {
        afkChannelId: guild.afkChannelId ?? null,
        afkTimeout: guild.afkTimeout,
        systemChannelId: guild.systemChannelId ?? null,
        systemChannelFlags: guild.systemChannelFlags.bitfield.toString(),
        rulesChannelId: guild.rulesChannelId ?? null,
        publicUpdatesChannelId: guild.publicUpdatesChannelId ?? null,
        safetyAlertsChannelId: guild.safetyAlertsChannelId ?? null,
    };
}

function imagesOf(guild: Guild) {
    return {
        iconUrl: guild.iconURL({ size: IMAGE_SIZE }) ?? null,
        bannerUrl: guild.bannerURL({ size: IMAGE_SIZE }) ?? null,
        splashUrl: guild.splashURL({ size: IMAGE_SIZE }) ?? null,
        discoverySplashUrl: guild.discoverySplashURL({ size: IMAGE_SIZE }) ?? null,
    };
}

export async function extractGuildMeta(guild: Guild) {
    return {
        id: guild.id,
        name: guild.name,
        description: guild.description ?? null,
        ownerId: guild.ownerId,
        ...countsOf(guild),
        vanityUrlCode: guild.vanityURLCode ?? null,
        features: [...guild.features],
        verificationLevel: guild.verificationLevel,
        explicitContentFilter: guild.explicitContentFilter,
        defaultMessageNotifications: guild.defaultMessageNotifications,
        mfaLevel: guild.mfaLevel,
        ...channelsOf(guild),
        ...imagesOf(guild),
        createdAt: guild.createdAt.toISOString(),
    };
}

function projectOption(o: GuildOnboardingPromptOption) {
    const emoji = o.emoji;
    return {
        id: o.id,
        title: o.title,
        description: o.description ?? null,
        channelIds: [...o.channels.keys()],
        roleIds: [...o.roles.keys()],
        emoji: emoji ? { id: emoji.id, name: emoji.name, animated: emoji.animated } : null,
    };
}

function projectPrompt(p: GuildOnboardingPrompt) {
    return {
        id: p.id,
        title: p.title,
        type: p.type,
        singleSelect: p.singleSelect,
        required: p.required,
        inOnboarding: p.inOnboarding,
        options: p.options.map(projectOption),
    };
}

export async function extractOnboarding(guild: Guild) {
    const onboarding = await safe(() => guild.fetchOnboarding(), null);
    if (!onboarding) {
        return null;
    }
    return {
        enabled: onboarding.enabled,
        mode: onboarding.mode,
        defaultChannelIds: [...onboarding.defaultChannels.keys()],
        prompts: onboarding.prompts.map(projectPrompt),
    };
}

export async function extractWelcomeScreen(guild: Guild) {
    const ws = await safe(() => guild.fetchWelcomeScreen(), null);
    if (!ws) {
        return null;
    }
    return {
        enabled: ws.enabled,
        description: ws.description ?? null,
        welcomeChannels: ws.welcomeChannels.map((c) => ({
            channelId: c.channelId,
            description: c.description ?? null,
            emoji: c.emoji ? { id: c.emoji.id, name: c.emoji.name } : null,
        })),
    };
}

export async function extractWidget(guild: Guild) {
    const widget = await safe(() => guild.fetchWidgetSettings(), null);
    return widget ? { enabled: widget.enabled, channelId: widget.channel?.id ?? null } : null;
}
