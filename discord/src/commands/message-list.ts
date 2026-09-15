import { defineVerb } from "../bridge/verb-registry.ts";

function projectMessage(m: any): any {
    return {
        id: m.id,
        authorId: m.author?.id ?? null,
        authorTag: m.author?.tag ?? null,
        content: m.content ?? "",
        createdAt: m.createdAt?.toISOString?.() ?? null,
        editedAt: m.editedTimestamp ? new Date(m.editedTimestamp).toISOString() : null,
        pinned: Boolean(m.pinned),
        embeds: (m.embeds ?? []).map((e: any) => e.toJSON?.() ?? e),
        components: (m.components ?? []).map((c: any) => c.toJSON?.() ?? c),
        attachments: [...(m.attachments?.values?.() ?? [])].map((a: any) => ({
            id: a.id,
            name: a.name,
            url: a.url,
            contentType: a.contentType ?? null,
            size: a.size ?? null,
        })),
        reactions: [...(m.reactions?.cache?.values?.() ?? [])].map((r: any) => ({
            emoji: r.emoji?.name ?? r.emoji?.id ?? null,
            count: r.count ?? 0,
        })),
    };
}

export default defineVerb({
    meta: {
        name: "message:list",
        summary: "list recent messages from a channel or thread (newest-first by default)",
        destructive: false,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel or thread id" },
            { name: "limit", type: "number", description: "max messages to fetch (default 50, max 100 per Discord)" },
            { name: "before", type: "string", description: "message id to paginate before (older than this id)" },
            { name: "after", type: "string", description: "message id to paginate after (newer than this id)" },
            { name: "around", type: "string", description: "message id to fetch around" },
            { name: "pretty", type: "boolean", description: "pretty-print JSON output" },
        ],
        examples: [
            "csd message:list --channel 12345 --pretty",
            "csd message:list --channel 12345 --limit 100",
            "csd message:list --channel 12345 --before 67890 --limit 50",
        ],
    },
    async run({ bridge, flags }) {
        const guild = await bridge.getGuild();
        const channel = await guild.channels.fetch(String(flags.channel));
        if (!channel) throw new Error(`channel not found: ${flags.channel}`);
        if (typeof channel.messages?.fetch !== "function") {
            throw new Error(`channel ${flags.channel} does not support message fetch (type ${channel.type})`);
        }
        const fetchOpts: any = { limit: Math.min(Number(flags.limit ?? 50), 100) };
        if (flags.before) fetchOpts.before = String(flags.before);
        if (flags.after) fetchOpts.after = String(flags.after);
        if (flags.around) fetchOpts.around = String(flags.around);
        const page = await channel.messages.fetch(fetchOpts);
        const messages = [...page.values()].map(projectMessage);
        return {
            channelId: channel.id,
            channelName: channel.name,
            count: messages.length,
            messages,
        };
    },
});
