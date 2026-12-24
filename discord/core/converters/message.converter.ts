import type { Message } from "discord.js";

export function projectMessage(m: Message) {
    return {
        id: m.id,
        authorId: m.author.id,
        authorTag: m.author.tag,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
        editedAt: m.editedTimestamp ? new Date(m.editedTimestamp).toISOString() : null,
        pinned: m.pinned,
        embeds: m.embeds.map((e) => e.toJSON()),
        components: m.components.map((c) => c.toJSON()),
        attachments: [...m.attachments.values()].map((a) => ({
            id: a.id,
            name: a.name,
            url: a.url,
            contentType: a.contentType ?? null,
            size: a.size,
        })),
        reactions: [...m.reactions.cache.values()].map((r) => ({
            emoji: r.emoji.name ?? r.emoji.id ?? null,
            count: r.count,
        })),
    };
}

export function parseJsonFlag<T>(value: string | undefined, flagName: string): T | null {
    if (value === undefined) {
        return null;
    }
    try {
        const parsed: T = JSON.parse(value);
        return parsed;
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new Error(`--${flagName} must be valid JSON: ${reason}`, { cause: err });
    }
}
