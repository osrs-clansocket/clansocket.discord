const TYPE_MAP = {
    text: ChannelType.GuildText,
    voice: ChannelType.GuildVoice,
    forum: ChannelType.GuildForum,
    announcement: ChannelType.GuildAnnouncement,
    stage: ChannelType.GuildStageVoice,
    media: ChannelType.GuildMedia,
};

import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "channel:create",
        summary: "create a new channel under an optional parent category",
        destructive: true,
        flags: [
            {
                name: "name",
                type: "string",
                required: true,
                description: "channel name (emoji-prefixed lowercase-kebab per workspace convention)",
            },
            {
                name: "type",
                type: "string",
                default: "text",
                description: `one of: ${Object.keys(TYPE_MAP).join("|")}`,
            },
            { name: "parent", type: "string", description: "parent category id" },
            { name: "topic", type: "string", description: "channel topic / description" },
            { name: "slowmode", type: "number", description: "slowmode rate-limit in seconds" },
            { name: "nsfw", type: "boolean", description: "mark channel as NSFW" },
        ],
        examples: [
            'csd channel:create --name "🚀release-notes" --type text --parent 12345',
            'csd channel:create --name "💡suggestions" --type forum --parent 12345 --apply',
        ],
    },
    async plan({ bridge: _bridge, flags }) {
        if (!flags.name) throw new Error("channel:create requires --name");
        const type = (flags.type ?? "text").toLowerCase();
        if (TYPE_MAP[type] === undefined)
            throw new Error(`channel:create --type must be one of: ${Object.keys(TYPE_MAP).join(", ")}, got "${type}"`);
        const parentSuffix = flags.parent ? ` under category ${flags.parent}` : " at root";
        return {
            action: "create channel",
            name: flags.name,
            type,
            parentId: flags.parent ?? null,
            topic: flags.topic ?? null,
            slowmode: flags.slowmode !== undefined && flags.slowmode !== null ? Number(flags.slowmode) : null,
            nsfw: flags.nsfw === true || flags.nsfw === "true",
            description: `create ${type} channel "${flags.name}"${parentSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const opts: Record<string, any> = { name: plan.name, type: TYPE_MAP[plan.type] };
        if (plan.parentId) opts.parent = plan.parentId;
        if (plan.topic) opts.topic = plan.topic;
        if (plan.slowmode !== undefined && plan.slowmode !== null) opts.rateLimitPerUser = plan.slowmode;
        if (plan.nsfw) opts.nsfw = true;
        const ch = await guild.channels.create(opts);
        return {
            result: { id: ch.id, name: ch.name, type: plan.type, parentId: ch.parentId, position: ch.rawPosition },
            inverse: { verb: "channel:delete", args: { id: ch.id } },
            summary: `created ${plan.type} channel <#${ch.id}> \`${ch.id}\``,
        };
    },
});
