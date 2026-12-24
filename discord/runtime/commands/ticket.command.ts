import { ChannelType, type Guild } from "discord.js";
import type { RefMap } from "../../core/types/preset.types.ts";
import { fetchThreadParent } from "../readers/guild.reader.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { slugBody } from "../../core/formatters/slug.formatter.ts";
import { tagChannel, tagUser } from "../../core/formatters/markup.formatter.ts";
import { readRefs } from "../storage/reference.storage.ts";
import { fetchThread } from "./thread.command.ts";

const NAME_PREFIX = "ticket-";
const NAME_MAX = 60;

function resolveTicketsChannelId(flags: { channel?: string | undefined }, refs: RefMap | null): string | null {
    if (flags.channel) {
        return flags.channel;
    }
    return refs?.channels["tickets"] ?? null;
}

async function fetchTicketParent(guild: Guild, id: string) {
    const parent = await fetchThreadParent(guild, id);
    if (parent.type !== ChannelType.GuildText) {
        throw new Error(`tickets channel ${id} is not a text channel (type ${parent.type})`);
    }
    return parent;
}

export const ticketOpen = defineVerb({
    meta: {
        name: "ticket:open",
        summary: "open a private support thread for a user (creates thread + invites user + posts greeting)",
        destructive: true,
        flags: [
            { name: "user", type: "string", required: true, description: "user id to open ticket for" },
            {
                name: "topic",
                type: "string",
                required: true,
                description: "ticket topic (used in thread name + greeting)",
            },
            {
                name: "channel",
                type: "string",
                description: "tickets channel id (defaults to refs.channels.tickets from .csd-refs.json)",
            },
        ],
        examples: [
            'csdiscord ticket:open --user 12345 --topic "API key not working" --apply',
            'csdiscord ticket:open --user 12345 --topic "billing" --channel 67890 --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.user) {
            throw new Error("ticket:open requires --user");
        }
        if (!flags.topic) {
            throw new Error("ticket:open requires --topic");
        }
        const channelId = resolveTicketsChannelId(flags, readRefs({ guildId: bridge.config.guildId }));
        if (!channelId) {
            throw new Error(
                "ticket:open: tickets channel not found. pass --channel or ensure .csd-refs.json has channels.tickets",
            );
        }
        const parent = await fetchTicketParent(await bridge.getGuild(), channelId);
        const threadName = (NAME_PREFIX + (slugBody(flags.topic) || "untitled")).slice(0, NAME_MAX);
        return {
            action: "open ticket",
            channelId,
            channelName: parent.name,
            userId: flags.user,
            topic: flags.topic,
            threadName,
            description: `open ticket "${threadName}" for ${tagUser(flags.user)} in #${parent.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const parent = await fetchTicketParent(await bridge.getGuild(), plan.channelId);
        const thread = await parent.threads.create({
            name: plan.threadName,
            type: ChannelType.PrivateThread,
            invitable: false,
            autoArchiveDuration: 4320,
        });
        await thread.members.add(plan.userId);
        await thread.send({
            content: `${tagUser(plan.userId)}: opened ticket for **${plan.topic}**\n\nA team member will respond here. This thread is private (only you and moderators can see it).`,
        });
        return {
            result: { threadId: thread.id, threadName: thread.name, userId: plan.userId, parentId: plan.channelId },
            inverse: { verb: "ticket:close", args: { threadId: thread.id, reason: "ticket:open inverse" } },
            summary: `opened ticket ${tagChannel(thread.id)} for ${tagUser(plan.userId)}`,
        };
    },
});

export const ticketClose = defineVerb({
    meta: {
        name: "ticket:close",
        summary: "close a ticket thread (posts optional reason, then locks + archives)",
        destructive: true,
        flags: [
            { name: "threadId", type: "string", required: true, description: "ticket thread id" },
            { name: "reason", type: "string", description: "optional closing message posted to the thread" },
        ],
        examples: [
            "csdiscord ticket:close --threadId 12345 --apply",
            'csdiscord ticket:close --threadId 12345 --reason "Resolved: API key rotated" --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.threadId) {
            throw new Error("ticket:close requires --threadId");
        }
        const thread = await fetchThread(bridge, flags.threadId);
        const reasonSuffix = flags.reason ? `: ${flags.reason}` : "";
        return {
            action: "close ticket",
            threadId: flags.threadId,
            threadName: thread.name,
            wasArchived: Boolean(thread.archived),
            wasLocked: Boolean(thread.locked),
            reason: flags.reason ?? null,
            description: `close ticket ${tagChannel(flags.threadId)}${reasonSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const thread = await fetchThread(bridge, plan.threadId);
        if (plan.reason) {
            await thread.send({ content: `Ticket closed: ${plan.reason}` });
        }
        if (!plan.wasLocked) {
            await thread.setLocked(true, "ticket:close");
        }
        if (!plan.wasArchived) {
            await thread.setArchived(true, "ticket:close");
        }
        return {
            result: { threadId: plan.threadId, locked: true, archived: true },
            inverse: { verb: "thread:archive", args: { id: plan.threadId, unarchive: true } },
            summary: `closed ticket ${tagChannel(plan.threadId)}`,
        };
    },
});
