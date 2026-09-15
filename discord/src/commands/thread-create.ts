import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";
import { parseAttachFlag, loadAttachments, attachmentSummary } from "../applier/attachment-loader.ts";

const THREAD_TYPES: Record<string, number> = {
    public: ChannelType.PublicThread,
    private: ChannelType.PrivateThread,
    announcement: ChannelType.AnnouncementThread,
};

const ARCHIVE_DURATIONS = new Set([60, 1440, 4320, 10080]);

export default defineVerb({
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
            'csd thread:create --parent 12345 --name "API question" --message "Need help with X" --apply',
            'csd thread:create --parent 12345 --name "incident-2026" --type private --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.parent) throw new Error("thread:create requires --parent");
        if (!flags.name) throw new Error("thread:create requires --name");
        const guild = await bridge.getGuild();
        const parent = await guild.channels.fetch(flags.parent);
        if (!parent) throw new Error(`parent channel ${flags.parent} not found`);
        const requiresMessage = parent.type === ChannelType.GuildForum || parent.type === ChannelType.GuildMedia;
        if (requiresMessage && !flags.message) {
            throw new Error("forum/media channels require --message (initial post body)");
        }
        const threadTypeKey = flags.type ?? "public";
        if (!requiresMessage && !THREAD_TYPES[threadTypeKey]) {
            throw new Error(`--type must be public|private|announcement, got "${flags.type}"`);
        }
        if (flags.autoArchive !== undefined && !ARCHIVE_DURATIONS.has(Number(flags.autoArchive))) {
            throw new Error("--autoArchive must be 60 | 1440 | 4320 | 10080");
        }
        const attachPaths = parseAttachFlag(flags.attach);
        const attachInfo = attachPaths.length > 0 ? attachmentSummary(loadAttachments(attachPaths)) : null;
        const tagIds = typeof flags.tags === "string" && flags.tags.trim() ? splitCsv(flags.tags) : [];
        const attachSuffix = attachInfo ? ` [+${attachInfo.count} attach]` : "";
        const tagSuffix = tagIds.length > 0 ? ` [+${tagIds.length} tags]` : "";
        return {
            action: "create thread",
            parentId: flags.parent,
            parentName: parent.name,
            isForumParent: requiresMessage,
            name: flags.name,
            type: requiresMessage ? null : THREAD_TYPES[threadTypeKey],
            autoArchiveDuration: flags.autoArchive ? Number(flags.autoArchive) : undefined,
            initialMessage: flags.message ?? null,
            invitable: flags.invitable === undefined ? undefined : Boolean(flags.invitable),
            slowmode: flags.slowmode !== undefined ? Number(flags.slowmode) : undefined,
            attachPaths,
            attachInfo,
            tagIds,
            description: `create ${requiresMessage ? "forum-post" : threadTypeKey} thread "${flags.name}" under #${parent.name}${attachSuffix}${tagSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const parent = await guild.channels.fetch(plan.parentId);
        const opts: Record<string, any> = { name: plan.name };
        if (plan.autoArchiveDuration !== undefined) opts.autoArchiveDuration = plan.autoArchiveDuration;
        if (plan.slowmode !== undefined) opts.rateLimitPerUser = plan.slowmode;
        if (plan.tagIds && plan.tagIds.length > 0) opts.appliedTags = plan.tagIds;
        if (plan.isForumParent) {
            opts.message = { content: plan.initialMessage };
            if (plan.attachPaths && plan.attachPaths.length > 0) {
                opts.message.files = loadAttachments(plan.attachPaths).map((a) => a.builder);
            }
        } else {
            opts.type = plan.type;
            if (plan.invitable !== undefined) opts.invitable = plan.invitable;
        }
        const thread = await parent.threads.create(opts);
        return {
            result: { id: thread.id, name: thread.name, parentId: plan.parentId },
            inverse: { verb: "channel:delete", args: { id: thread.id } },
            summary: `created thread <#${thread.id}> under #${plan.parentName}`,
        };
    },
});

function splitCsv(raw: string): string[] {
    return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}
