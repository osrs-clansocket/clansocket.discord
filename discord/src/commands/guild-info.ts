import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "guild:info",
        summary: "show the target guild's basic facts (name, id, member count, owner, channel + role counts)",
        destructive: false,
        flags: [{ name: "pretty", type: "boolean", description: "pretty-print JSON output" }],
        examples: ["csd guild:info", "csd guild:info --pretty"],
    },
    async run({ bridge }) {
        const guild = await bridge.getGuild();
        await guild.channels.fetch();
        await guild.roles.fetch();
        return {
            id: guild.id,
            name: guild.name,
            ownerId: guild.ownerId,
            memberCount: guild.memberCount,
            channelCount: guild.channels.cache.size,
            roleCount: guild.roles.cache.size,
            createdAt: guild.createdAt?.toISOString() ?? null,
        };
    },
});
