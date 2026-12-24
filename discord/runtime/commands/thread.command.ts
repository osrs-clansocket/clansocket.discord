import { ChannelType, ThreadAutoArchiveDuration, type AnyThreadChannel, type Guild } from "discord.js";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { tagChannel } from "../../core/formatters/markup.formatter.ts";
import { splitList } from "../../core/grammars/argument.grammar.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { safe } from "../adapters/bridge.adapter.ts";
import { parseAttachFlag, loadAttachments, attachmentSummary } from "../readers/attachment.reader.ts";
import { fetchThread as fetchGuildThread, fetchThreadParent } from "../readers/guild.reader.ts";

const THREAD_TYPES = new Map<string, ChannelType>([
    ["public", ChannelType.PublicThread],
    ["private", ChannelType.PrivateThread],
    ["announcement", ChannelType.AnnouncementThread],
]);

const ARCHIVE_DURATIONS = new Set<number>([
    ThreadAutoArchiveDuration.OneHour,
    ThreadAutoArchiveDuration.OneDay,
    ThreadAutoArchiveDuration.ThreeDays,
    ThreadAutoArchiveDuration.OneWeek,
]);
const DEFAULT_ARCHIVED_LIMIT = 50;

const THREAD_PARENT_TYPES = new Set<ChannelType>([
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildForum,
    ChannelType.GuildMedia,
]);

type ThreadParent = Awaited<ReturnType<typeof fetchThreadParent>>;

export async function fetchThread(bridge: Bridge, id: string): Promise<AnyThreadChannel> {
    return fetchGuildThread(await bridge.getGuild(), id);
}

async function fetchArchivedForChannel(parent: ThreadParent, limit: number): Promise<AnyThreadChannel[]> {
    const page = await safe(() => parent.threads.fetchArchived({ limit }), null);
    return page ? [...page.threads.values()] : [];
}

async function fetchActiveThreads(guild: Guild): Promise<AnyThreadChannel[]> {
    const active = await safe(() => guild.channels.fetchActiveThreads(), null);
    return active ? [...active.threads.values()] : [];
}

function projectThread(t: AnyThreadChannel, parentName: string) {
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
        createdAt: t.createdAt?.toISOString() ?? null,
    };
}

function isForumLike(parent: { type: ChannelType }): boolean {
    return parent.type === ChannelType.GuildForum || parent.type === ChannelType.GuildMedia;
}

interface ThreadPlan {
    name: string;
    isForumParent: boolean;
    threadType: string;
    autoArchiveDuration: number | null;
    initialMessage: string | null;
    invitable: boolean | null;
    slowmode: number | null;
    attachPaths: string[];
    tagIds: string[];
}

function sharedOptions(plan: ThreadPlan) {
    return {
        name: plan.name,
        ...(plan.autoArchiveDuration === null ? {} : { autoArchiveDuration: plan.autoArchiveDuration }),
        ...(plan.slowmode === null ? {} : { rateLimitPerUser: plan.slowmode }),
    };
}

async function createThread(parent: ThreadParent, plan: ThreadPlan) {
    if (parent.type === ChannelType.GuildForum || parent.type === ChannelType.GuildMedia) {
        const files = plan.attachPaths.length > 0 ? loadAttachments(plan.attachPaths).map((a) => a.builder) : [];
        return parent.threads.create({
            ...sharedOptions(plan),
            message: { content: plan.initialMessage ?? "", ...(files.length > 0 ? { files } : {}) },
            ...(plan.tagIds.length > 0 ? { appliedTags: plan.tagIds } : {}),
        });
    }
    if (parent.type === ChannelType.GuildAnnouncement) {
        return parent.threads.create({ ...sharedOptions(plan), type: ChannelType.AnnouncementThread });
    }
    const type = plan.threadType === "private" ? ChannelType.PrivateThread : ChannelType.PublicThread;
    return parent.threads.create({
        ...sharedOptions(plan),
        type,
        ...(plan.invitable === null ? {} : { invitable: plan.invitable }),
    });
}

interface ThreadCreateFlags {
    type?: string | undefined;
    autoArchive?: number | undefined;
    attach?: string | undefined;
    tags?: string | undefined;
    message?: string | undefined;
}

function checkThreadFlags(flags: ThreadCreateFlags, requiresMessage: boolean): string {
    if (requiresMessage && !flags.message) {
        throw new Error("forum/media channels require --message (initial post body)");
    }
    const threadTypeKey = flags.type ?? "public";
    if (!requiresMessage && !THREAD_TYPES.has(threadTypeKey)) {
        throw new Error(`--type must be public|private|announcement, got "${flags.type}"`);
    }
    if (flags.autoArchive !== undefined && !ARCHIVE_DURATIONS.has(flags.autoArchive)) {
        throw new Error(`--autoArchive must be ${[...ARCHIVE_DURATIONS].join(" | ")}`);
    }
    return threadTypeKey;
}

function extrasOf(flags: ThreadCreateFlags) {
    const attachPaths = parseAttachFlag(flags.attach);
    const attachInfo = attachPaths.length > 0 ? attachmentSummary(loadAttachments(attachPaths)) : null;
    const tagIds = flags.tags?.trim() ? splitList(flags.tags) : [];
    const attachSuffix = attachInfo ? ` [+${attachInfo.count} attach]` : "";
    const tagSuffix = tagIds.length > 0 ? ` [+${tagIds.length} tags]` : "";
    return { attachPaths, attachInfo, tagIds, suffix: `${attachSuffix}${tagSuffix}` };
}

export const threadCreate = defineVerb({
    meta: {
        name: "thread:create",
        summary: "create a thread under a text / announcement / forum channel",
        destructive: true,
        flags: [
            {
                name: "parent",
                type: "string",
                required: true,
                description: "parent channel id (text/announcement/forum/media)",
            },
            { name: "name", type: "string", required: true, description: "thread name" },
            {
                name: "type",
                type: "string",
                description: "public (default) | private | announcement (ignored for forum channels)",
            },
            { name: "autoArchive", type: "number", description: "auto-archive minutes: 60 | 1440 | 4320 | 10080" },
            { name: "message", type: "string", description: "initial message text (required for forum/media threads)" },
            {
                name: "invitable",
                type: "boolean",
                description: "private thread only: allow non-mod members to invite others (default true)",
            },
            { name: "slowmode", type: "number", description: "rate-limit-per-user in seconds" },
            {
                name: "attach",
                type: "string",
                description: "comma-separated local file paths to attach to the initial message",
            },
            {
                name: "tags",
                type: "string",
                description: "comma-separated forum tag ids to apply (forum/media parents only)",
            },
        ],
        examples: [
            'csdiscord thread:create --parent 12345 --name "API question" --message "Need help with X" --apply',
            'csdiscord thread:create --parent 12345 --name "incident-2026" --type private --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.parent || !flags.name) {
            throw new Error("thread:create requires --parent and --name");
        }
        const parent = await fetchThreadParent(await bridge.getGuild(), flags.parent);
        const requiresMessage = isForumLike(parent);
        const threadTypeKey = checkThreadFlags(flags, requiresMessage);
        const { suffix, ...extras } = extrasOf(flags);
        const kind = requiresMessage ? "forum-post" : threadTypeKey;
        return {
            action: "create thread",
            parentId: flags.parent,
            parentName: parent.name,
            isForumParent: requiresMessage,
            name: flags.name,
            threadType: threadTypeKey,
            autoArchiveDuration: flags.autoArchive ?? null,
            initialMessage: flags.message ?? null,
            invitable: flags.invitable ?? null,
            slowmode: flags.slowmode ?? null,
            ...extras,
            description: `create ${kind} thread "${flags.name}" under #${parent.name}${suffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const parent = await fetchThreadParent(await bridge.getGuild(), plan.parentId);
        const thread = await createThread(parent, plan);
        return {
            result: { id: thread.id, name: thread.name, parentId: plan.parentId },
            inverse: { verb: "channel:delete", args: { id: thread.id } },
            summary: `created thread ${tagChannel(thread.id)} under #${plan.parentName}`,
        };
    },
});

async function archivedThreads(guild: Guild, parentFilter: string | undefined, limit: number) {
    const candidates = [...guild.channels.cache.values()].filter(
        (c) => THREAD_PARENT_TYPES.has(c.type) && (!parentFilter || c.id === parentFilter),
    );
    const out: ReturnType<typeof projectThread>[] = [];
    for (const candidate of candidates) {
        if (candidate.isThread() || !("threads" in candidate)) {
            continue;
        }
        for (const t of await fetchArchivedForChannel(candidate, limit)) {
            out.push(projectThread(t, candidate.name));
        }
    }
    return out;
}

export const threadList = defineVerb({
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
        examples: ["csdiscord thread:list --pretty", "csdiscord thread:list --parent 12345 --archived --apply"],
    },
    async run({ bridge, flags }) {
        const guild = await bridge.getGuild();
        await guild.channels.fetch(undefined, { force: true });
        const channelsById = new Map([...guild.channels.cache.values()].map((c) => [c.id, c.name]));
        const out = (await fetchActiveThreads(guild))
            .filter((t) => !flags.parent || t.parentId === flags.parent)
            .map((t) => projectThread(t, channelsById.get(t.parentId ?? "") ?? "unknown"));
        if (flags.archived) {
            out.push(...(await archivedThreads(guild, flags.parent, flags.limit ?? DEFAULT_ARCHIVED_LIMIT)));
        }
        return { count: out.length, includesArchived: Boolean(flags.archived), threads: out };
    },
});
