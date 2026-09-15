import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";
import { readRefs } from "../bridge/refs-sidecar.ts";

const NAME_PREFIX = "ticket-";
const NAME_MAX = 60;

function isAsciiLowercase(c: number): boolean {
    return c >= 0x61 && c <= 0x7a;
}

function isAsciiDigit(c: number): boolean {
    return c >= 0x30 && c <= 0x39;
}

function isAsciiUppercase(c: number): boolean {
    return c >= 0x41 && c <= 0x5a;
}

function slugifyTopic(topic: string): string {
    let out = "";
    let lastWasDash = false;
    for (let i = 0; i < topic.length; i++) {
        const c = topic.charCodeAt(i);
        if (isAsciiLowercase(c) || isAsciiDigit(c)) {
            out += topic[i];
            lastWasDash = false;
        } else if (isAsciiUppercase(c)) {
            out += String.fromCharCode(c + 32);
            lastWasDash = false;
        } else if (out.length > 0 && !lastWasDash) {
            out += "-";
            lastWasDash = true;
        }
    }
    while (out.endsWith("-")) out = out.slice(0, -1);
    return out || "untitled";
}

function resolveTicketsChannelId(flags: any, refs: any): string | null {
    if (flags.channel) return flags.channel;
    return refs?.channels?.tickets ?? null;
}

export default defineVerb({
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
            'csd ticket:open --user 12345 --topic "API key not working" --apply',
            'csd ticket:open --user 12345 --topic "billing" --channel 67890 --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.user) throw new Error("ticket:open requires --user");
        if (!flags.topic) throw new Error("ticket:open requires --topic");
        const channelId = resolveTicketsChannelId(flags, readRefs({ guildId: bridge.config.guildId }));
        if (!channelId) {
            throw new Error(
                "ticket:open: tickets channel not found. pass --channel or ensure .csd-refs.json has channels.tickets",
            );
        }
        const guild = await bridge.getGuild();
        const parent = await guild.channels.fetch(channelId);
        if (!parent) throw new Error(`tickets channel ${channelId} not found`);
        const slug = slugifyTopic(flags.topic);
        const threadName = (NAME_PREFIX + slug).slice(0, NAME_MAX);
        return {
            action: "open ticket",
            channelId,
            channelName: parent.name,
            userId: flags.user,
            topic: flags.topic,
            threadName,
            description: `open ticket "${threadName}" for <@${flags.user}> in #${parent.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const parent = await guild.channels.fetch(plan.channelId);
        const thread = await parent.threads.create({
            name: plan.threadName,
            type: ChannelType.PrivateThread,
            invitable: false,
            autoArchiveDuration: 4320,
        });
        await thread.members.add(plan.userId);
        await thread.send({
            content: `<@${plan.userId}> — opened ticket for: **${plan.topic}**\n\nA team member will respond here. This thread is private (only you and moderators can see it).`,
        });
        return {
            result: { threadId: thread.id, threadName: thread.name, userId: plan.userId, parentId: plan.channelId },
            inverse: { verb: "ticket:close", args: { threadId: thread.id, reason: "ticket:open inverse" } },
            summary: `opened ticket <#${thread.id}> for <@${plan.userId}>`,
        };
    },
});
