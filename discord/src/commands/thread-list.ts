import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";

async function fetchArchivedForChannel(parent: any, limit: number): Promise<any[]> {
    if (!parent.threads?.fetchArchived) return [];
    try {
        const page = await parent.threads.fetchArchived({ limit });
        return [...page.threads.values()];
    } catch {
        return [];
    }
}

async function fetchActiveThreads(guild: any): Promise<any[]> {
    try {
        const active = await guild.channels.fetchActiveThreads();
        return [...active.threads.values()];
    } catch {
        return [];
    }
}

function projectThread(t: any, parentName: string): any {
    return {
        id: t.id,
        name: t.name,
        parentId: t.parentId,
        parentName,
        archived: Boolean(t.archived),
        locked: Boolean(t.locked),
        memberCount: t.memberCount ?? null,
        messageCount: t.messageCount ?? null,
        ownerId: t.ownerId ?? null,
        createdAt: t.createdAt?.toISOString?.() ?? null,
    };
}

const THREAD_PARENT_TYPES = new Set([
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildForum,
    ChannelType.GuildMedia,
]);

export default defineVerb({
    meta: {
        name: "thread:list",
        summary: "list threads in the guild (active by default, --archived to include archived per channel)",
        destructive: false,
        flags: [
            { name: "parent", type: "string", description: "filter to threads under this parent channel id" },
            {
                name: "archived",
                type: "boolean",
                description: "also include archived threads (paginated, capped at --limit per channel)",
            },
            { name: "limit", type: "number", description: "max archived threads per parent channel (default 50)" },
            { name: "pretty", type: "boolean", description: "pretty-print JSON output" },
        ],
        examples: ["csd thread:list --pretty", "csd thread:list --parent 12345 --archived --apply"],
    },
    async run({ bridge, flags }) {
        const guild = await bridge.getGuild();
        await guild.channels.fetch(undefined, { force: true });
        const channelsById: Record<string, string> = {};
        for (const c of guild.channels.cache.values()) channelsById[c.id] = c.name;
        const out: any[] = [];
        const activeThreads = await fetchActiveThreads(guild);
        for (const t of activeThreads) {
            if (flags.parent && t.parentId !== flags.parent) continue;
            out.push(projectThread(t, channelsById[t.parentId] ?? "unknown"));
        }
        if (flags.archived) {
            const limit = Number(flags.limit ?? 50);
            const candidates = [...guild.channels.cache.values()].filter(
                (c) => THREAD_PARENT_TYPES.has(c.type) && (!flags.parent || c.id === flags.parent),
            );
            for (const parent of candidates) {
                const archived = await fetchArchivedForChannel(parent, limit);
                for (const t of archived) {
                    out.push(projectThread(t, parent.name));
                }
            }
        }
        return {
            count: out.length,
            includesArchived: Boolean(flags.archived),
            threads: out,
        };
    },
});
