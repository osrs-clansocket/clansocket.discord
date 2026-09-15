import { ChannelType } from "discord.js";
import { decodeOverwrites } from "./extract-roles-perms.ts";

const TYPE_LABEL: Record<number, string> = {
    [ChannelType.GuildText]: "text",
    [ChannelType.GuildVoice]: "voice",
    [ChannelType.GuildCategory]: "category",
    [ChannelType.GuildAnnouncement]: "announcement",
    [ChannelType.GuildStageVoice]: "stage",
    [ChannelType.GuildForum]: "forum",
    [ChannelType.GuildMedia]: "media",
};

function extractChannelCommon(ch: any): any {
    return {
        id: ch.id,
        name: ch.name,
        type: TYPE_LABEL[ch.type] ?? `unknown(${ch.type})`,
        position: ch.rawPosition,
        overwrites: decodeOverwrites(ch.permissionOverwrites?.cache),
        createdAt: ch.createdAt?.toISOString?.() ?? null,
    };
}

function extractVoiceFields(ch: any): any {
    if (ch.type !== ChannelType.GuildVoice && ch.type !== ChannelType.GuildStageVoice) return {};
    return {
        bitrate: ch.bitrate ?? null,
        userLimit: ch.userLimit ?? null,
        rtcRegion: ch.rtcRegion ?? null,
        videoQualityMode: ch.videoQualityMode ?? null,
    };
}

function extractForumFields(ch: any): any {
    if (ch.type !== ChannelType.GuildForum && ch.type !== ChannelType.GuildMedia) return {};
    return {
        availableTags: ch.availableTags ?? [],
        defaultReactionEmoji: ch.defaultReactionEmoji ?? null,
        defaultSortOrder: ch.defaultSortOrder ?? null,
        defaultForumLayout: ch.defaultForumLayout ?? null,
        defaultThreadRateLimitPerUser: ch.defaultThreadRateLimitPerUser ?? null,
    };
}

export function extractCategories(guild: any): any[] {
    const out: any[] = [];
    for (const ch of guild.channels.cache.values()) {
        if (ch.type !== ChannelType.GuildCategory) continue;
        out.push(extractChannelCommon(ch));
    }
    return out;
}

export function extractChannels(guild: any): any[] {
    const out: any[] = [];
    for (const ch of guild.channels.cache.values()) {
        if (ch.type === ChannelType.GuildCategory) continue;
        out.push({
            ...extractChannelCommon(ch),
            parentId: ch.parentId ?? null,
            topic: ch.topic ?? null,
            slowmode: ch.rateLimitPerUser ?? 0,
            nsfw: ch.nsfw ?? false,
            defaultAutoArchiveDuration: ch.defaultAutoArchiveDuration ?? null,
            ...extractVoiceFields(ch),
            ...extractForumFields(ch),
        });
    }
    return out;
}

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await fn();
    } catch {
        return fallback;
    }
}

function projectThread(t: any): any {
    return {
        id: t.id,
        name: t.name,
        parentId: t.parentId,
        archived: t.archived,
        locked: t.locked,
        autoArchiveDuration: t.autoArchiveDuration,
        archiveTimestamp: t.archivedAt?.toISOString?.() ?? null,
        memberCount: t.memberCount ?? null,
        messageCount: t.messageCount ?? null,
        ownerId: t.ownerId ?? null,
        createdAt: t.createdAt?.toISOString?.() ?? null,
    };
}

async function fetchArchivedThreads(channels: any[]): Promise<any[]> {
    const archived: any[] = [];
    for (const ch of channels) {
        if (!ch.threads?.fetchArchived) continue;
        const result = await safe(() => ch.threads.fetchArchived({ limit: 50 }), { threads: new Map() });
        for (const t of result.threads.values()) archived.push(projectThread(t));
    }
    return archived;
}

export async function extractThreads(guild: any): Promise<any[]> {
    const out: any[] = [];
    const active = await safe(() => guild.channels.fetchActiveThreads(), { threads: new Map() });
    for (const t of active.threads.values()) out.push(projectThread(t));
    const threadParentChannels = [...guild.channels.cache.values()].filter(
        (ch: any) =>
            ch.type === ChannelType.GuildText ||
            ch.type === ChannelType.GuildAnnouncement ||
            ch.type === ChannelType.GuildForum ||
            ch.type === ChannelType.GuildMedia,
    );
    const archived = await fetchArchivedThreads(threadParentChannels);
    return [...out, ...archived];
}

export async function extractWebhooksDetailed(guild: any, maskSecrets: boolean): Promise<any[]> {
    const webhooks = await safe(() => guild.fetchWebhooks(), null);
    if (!webhooks) return [];
    return [...webhooks.values()].map((w: any) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        channelId: w.channelId,
        applicationId: w.applicationId ?? null,
        url: maskSecrets ? null : w.url,
        token: maskSecrets ? null : (w.token ?? null),
        avatarUrl: w.avatarURL?.() ?? null,
        sourceGuild: w.sourceGuild?.id ?? null,
        sourceChannel: w.sourceChannel?.id ?? null,
    }));
}
