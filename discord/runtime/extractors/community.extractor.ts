import type { Guild, GuildEmoji, GuildScheduledEvent, Invite, SoundboardSound, Sticker } from "discord.js";

const EMOJI_SIZE = 256;

function isoOf(date: Date | null | undefined): string | null {
    return date?.toISOString() ?? null;
}

function inviterOf(i: Invite) {
    return {
        channelId: i.channelId ?? i.channel?.id ?? null,
        inviterId: i.inviterId ?? i.inviter?.id ?? null,
        inviterTag: i.inviter?.tag ?? null,
    };
}

function projectInvite(i: Invite) {
    return {
        code: i.code,
        ...inviterOf(i),
        uses: i.uses ?? 0,
        maxUses: i.maxUses ?? 0,
        maxAge: i.maxAge ?? 0,
        temporary: i.temporary ?? false,
        expiresAt: isoOf(i.expiresAt),
        createdAt: isoOf(i.createdAt),
    };
}

export async function extractInvites(guild: Guild) {
    return [...(await guild.invites.fetch()).values()].map(projectInvite);
}

function projectEmoji(e: GuildEmoji) {
    return {
        id: e.id,
        name: e.name,
        animated: e.animated ?? false,
        available: e.available ?? true,
        managed: e.managed ?? false,
        requireColons: e.requiresColons ?? true,
        roles: [...e.roles.cache.keys()],
        url: e.imageURL({ size: EMOJI_SIZE }),
    };
}

export async function extractEmojis(guild: Guild) {
    return [...(await guild.emojis.fetch()).values()].map(projectEmoji);
}

function projectSticker(s: Sticker) {
    return {
        id: s.id,
        name: s.name,
        description: s.description ?? null,
        tags: s.tags ?? null,
        format: s.format ?? null,
        available: s.available ?? true,
        type: s.type ?? null,
        url: s.url,
    };
}

export async function extractStickers(guild: Guild) {
    return [...(await guild.stickers.fetch()).values()].map(projectSticker);
}

function projectSound(s: SoundboardSound) {
    return {
        soundId: s.soundId,
        name: s.name,
        volume: s.volume ?? null,
        emojiId: s.emoji?.id ?? null,
        emojiName: s.emoji?.name ?? null,
        available: s.available ?? true,
    };
}

export async function extractSoundboardSounds(guild: Guild) {
    return [...(await guild.soundboardSounds.fetch()).values()].map(projectSound);
}

function projectEvent(e: GuildScheduledEvent) {
    return {
        id: e.id,
        name: e.name,
        description: e.description ?? null,
        channelId: e.channelId ?? null,
        entityType: e.entityType,
        entityMetadata: e.entityMetadata ?? null,
        privacyLevel: e.privacyLevel,
        status: e.status,
        scheduledStartTime: isoOf(e.scheduledStartAt),
        scheduledEndTime: isoOf(e.scheduledEndAt),
        userCount: e.userCount ?? null,
        creatorId: e.creatorId ?? null,
    };
}

export async function extractScheduledEvents(guild: Guild) {
    return [...(await guild.scheduledEvents.fetch()).values()].map(projectEvent);
}
