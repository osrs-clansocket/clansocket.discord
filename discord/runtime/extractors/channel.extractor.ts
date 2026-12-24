import { ChannelType, type AnyThreadChannel, type Guild, type GuildBasedChannel } from "discord.js";
import { decodeOverwrites } from "../../core/extractors/role.extractor.ts";
import { CHANNEL_LABELS as TYPE_LABEL } from "../../core/constants/channel.constants.ts";
import { safe } from "../adapters/bridge.adapter.ts";

const ARCHIVED_LIMIT = 50;

const THREAD_PARENT_TYPES = new Set<ChannelType>([
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildForum,
    ChannelType.GuildMedia,
]);

function extractChannelCommon(ch: GuildBasedChannel) {
    return {
        id: ch.id,
        name: ch.name,
        type: TYPE_LABEL[ch.type] ?? `unknown(${ch.type})`,
        position: "rawPosition" in ch ? ch.rawPosition : null,
        overwrites: decodeOverwrites(ch.isThread() ? undefined : ch.permissionOverwrites),
        createdAt: ch.createdAt?.toISOString() ?? null,
    };
}

function extractVoiceFields(ch: GuildBasedChannel) {
    if (ch.type !== ChannelType.GuildVoice && ch.type !== ChannelType.GuildStageVoice) {
        return {};
    }
    return {
        bitrate: ch.bitrate,
        userLimit: ch.userLimit,
        rtcRegion: ch.rtcRegion ?? null,
        videoQualityMode: ch.videoQualityMode ?? null,
    };
}

function extractForumFields(ch: GuildBasedChannel) {
    if (ch.type !== ChannelType.GuildForum && ch.type !== ChannelType.GuildMedia) {
        return {};
    }
    return {
        availableTags: ch.availableTags,
        defaultReactionEmoji: ch.defaultReactionEmoji ?? null,
        defaultSortOrder: ch.defaultSortOrder ?? null,
        defaultForumLayout: "defaultForumLayout" in ch ? ch.defaultForumLayout : null,
        defaultThreadRateLimitPerUser: ch.defaultThreadRateLimitPerUser ?? null,
    };
}

export function extractCategories(guild: Guild) {
    return [...guild.channels.cache.values()]
        .filter((ch) => ch.type === ChannelType.GuildCategory)
        .map(extractChannelCommon);
}

export function extractChannels(guild: Guild) {
    return [...guild.channels.cache.values()]
        .filter((ch) => ch.type !== ChannelType.GuildCategory)
        .map((ch) => ({
            ...extractChannelCommon(ch),
            parentId: ch.parentId ?? null,
            topic: "topic" in ch ? (ch.topic ?? null) : null,
            slowmode: "rateLimitPerUser" in ch ? (ch.rateLimitPerUser ?? 0) : 0,
            nsfw: "nsfw" in ch ? ch.nsfw : false,
            defaultAutoArchiveDuration:
                "defaultAutoArchiveDuration" in ch ? (ch.defaultAutoArchiveDuration ?? null) : null,
            ...extractVoiceFields(ch),
            ...extractForumFields(ch),
        }));
}

function projectThread(t: AnyThreadChannel) {
    return {
        id: t.id,
        name: t.name,
        parentId: t.parentId,
        archived: t.archived,
        locked: t.locked,
        autoArchiveDuration: t.autoArchiveDuration,
        archiveTimestamp: t.archivedAt?.toISOString() ?? null,
        memberCount: t.memberCount ?? null,
        messageCount: t.messageCount ?? null,
        ownerId: t.ownerId ?? null,
        createdAt: t.createdAt?.toISOString() ?? null,
    };
}

async function archivedThreadsOf(ch: GuildBasedChannel): Promise<AnyThreadChannel[]> {
    if (ch.isThread() || !("threads" in ch)) {
        return [];
    }
    const result = await safe(() => ch.threads.fetchArchived({ limit: ARCHIVED_LIMIT }), null);
    return [...(result?.threads.values() ?? [])];
}

export async function extractThreads(guild: Guild) {
    const active = await safe(() => guild.channels.fetchActiveThreads(), null);
    const out = [...(active?.threads.values() ?? [])].map(projectThread);
    const parents = [...guild.channels.cache.values()].filter((ch) => THREAD_PARENT_TYPES.has(ch.type));
    for (const parent of parents) {
        out.push(...(await archivedThreadsOf(parent)).map(projectThread));
    }
    return out;
}

export async function extractWebhooksDetailed(guild: Guild, maskSecrets: boolean) {
    const webhooks = await safe(() => guild.fetchWebhooks(), null);
    return [...(webhooks?.values() ?? [])].map((w) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        channelId: w.channelId,
        applicationId: w.applicationId ?? null,
        url: maskSecrets ? null : w.url,
        token: maskSecrets ? null : (w.token ?? null),
        avatarUrl: w.avatarURL() ?? null,
        sourceGuild: w.sourceGuild?.id ?? null,
        sourceChannel: w.sourceChannel?.id ?? null,
    }));
}
