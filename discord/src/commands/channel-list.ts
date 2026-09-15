const TYPE_LABEL = {
    [ChannelType.GuildText]: "text",
    [ChannelType.GuildVoice]: "voice",
    [ChannelType.GuildCategory]: "category",
    [ChannelType.GuildAnnouncement]: "announcement",
    [ChannelType.GuildStageVoice]: "stage",
    [ChannelType.GuildForum]: "forum",
    [ChannelType.GuildMedia]: "media",
    [ChannelType.PublicThread]: "thread-public",
    [ChannelType.PrivateThread]: "thread-private",
    [ChannelType.AnnouncementThread]: "thread-announcement",
};

import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "channel:list",
        summary: "list every channel in the guild with id, name, type, parent category, position",
        destructive: false,
        flags: [{ name: "pretty", type: "boolean", description: "pretty-print JSON output" }],
        examples: ["csd channel:list", "csd channel:list --pretty"],
    },
    async run({ bridge }) {
        const guild = await bridge.getGuild();
        const all = await guild.channels.fetch();
        return [...all.values()]
            .filter(Boolean)
            .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
            .map((c) => ({
                id: c.id,
                name: c.name,
                type: TYPE_LABEL[c.type] ?? `unknown(${c.type})`,
                parentId: c.parentId ?? null,
                position: c.rawPosition ?? null,
            }));
    },
});
