async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await fn();
    } catch {
        return fallback;
    }
}

export async function extractInvites(guild: any): Promise<any[]> {
    const invites = await safe(() => guild.invites.fetch(), null);
    if (!invites) return [];
    return [...invites.values()].map((i: any) => ({
        code: i.code,
        channelId: i.channelId ?? i.channel?.id ?? null,
        inviterId: i.inviterId ?? i.inviter?.id ?? null,
        inviterTag: i.inviter?.tag ?? null,
        uses: i.uses ?? 0,
        maxUses: i.maxUses ?? 0,
        maxAge: i.maxAge ?? 0,
        temporary: i.temporary ?? false,
        expiresAt: i.expiresAt?.toISOString?.() ?? null,
        createdAt: i.createdAt?.toISOString?.() ?? null,
    }));
}

export async function extractEmojis(guild: any): Promise<any[]> {
    const emojis = await safe(() => guild.emojis.fetch(), null);
    if (!emojis) return [];
    return [...emojis.values()].map((e: any) => ({
        id: e.id,
        name: e.name,
        animated: e.animated ?? false,
        available: e.available ?? true,
        managed: e.managed ?? false,
        requireColons: e.requireColons ?? true,
        roles: e.roles?.cache ? [...e.roles.cache.keys()] : [],
        url: e.imageURL?.({ size: 256 }) ?? null,
    }));
}

export async function extractStickers(guild: any): Promise<any[]> {
    const stickers = await safe(() => guild.stickers.fetch(), null);
    if (!stickers) return [];
    return [...stickers.values()].map((s: any) => ({
        id: s.id,
        name: s.name,
        description: s.description ?? null,
        tags: s.tags ?? null,
        format: s.format ?? null,
        available: s.available ?? true,
        type: s.type ?? null,
        url: s.url ?? null,
    }));
}

export async function extractSoundboardSounds(guild: any): Promise<any[]> {
    const sounds = await safe(() => guild.soundboardSounds?.fetch?.() ?? Promise.resolve(null), null);
    if (!sounds) return [];
    return [...sounds.values()].map((s: any) => ({
        soundId: s.soundId ?? s.id,
        name: s.name,
        volume: s.volume ?? null,
        emojiId: s.emojiId ?? null,
        emojiName: s.emojiName ?? null,
        available: s.available ?? true,
    }));
}

export async function extractScheduledEvents(guild: any): Promise<any[]> {
    const events = await safe(() => guild.scheduledEvents.fetch(), null);
    if (!events) return [];
    return [...events.values()].map((e: any) => ({
        id: e.id,
        name: e.name,
        description: e.description ?? null,
        channelId: e.channelId ?? null,
        entityType: e.entityType,
        entityMetadata: e.entityMetadata ?? null,
        privacyLevel: e.privacyLevel,
        status: e.status,
        scheduledStartTime: e.scheduledStartAt?.toISOString?.() ?? null,
        scheduledEndTime: e.scheduledEndAt?.toISOString?.() ?? null,
        userCount: e.userCount ?? null,
        creatorId: e.creatorId ?? null,
    }));
}
