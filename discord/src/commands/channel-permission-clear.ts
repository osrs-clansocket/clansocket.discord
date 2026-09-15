import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "channel:permission:clear",
        summary: "remove a permission overwrite from a channel for a target",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            {
                name: "target",
                type: "string",
                required: true,
                description: "role id or member id whose overwrite is being removed",
            },
        ],
        examples: ["csd channel:permission:clear --channel 12345 --target 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("channel:permission:clear requires --channel");
        if (!flags.target) throw new Error("channel:permission:clear requires --target");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        const existing = ch.permissionOverwrites.cache.get(flags.target);
        if (!existing) {
            return {
                action: "no overwrite to clear",
                channelId: flags.channel,
                channelName: ch.name,
                targetId: flags.target,
                noop: true,
                description: `no overwrite exists on #${ch.name} for ${flags.target}`,
            };
        }
        return {
            action: "clear overwrite",
            channelId: flags.channel,
            channelName: ch.name,
            targetId: flags.target,
            targetType: existing.type === 0 ? "role" : "member",
            priorAllow: existing.allow.bitfield.toString(),
            priorDeny: existing.deny.bitfield.toString(),
            noop: false,
            description: `clear overwrite on #${ch.name} for ${flags.target}`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.noop) {
            return {
                result: { channelId: plan.channelId, targetId: plan.targetId, cleared: false },
                inverse: null,
                summary: plan.description,
            };
        }
        const client = await bridge.getClient();
        await client.rest.delete(`/channels/${plan.channelId}/permissions/${plan.targetId}`);
        return {
            result: { channelId: plan.channelId, targetId: plan.targetId, cleared: true },
            inverse: {
                verb: "channel:permission:set",
                args: {
                    channel: plan.channelId,
                    target: plan.targetId,
                    targetType: plan.targetType,
                    allow: plan.priorAllow,
                    deny: plan.priorDeny,
                },
            },
            summary: `cleared overwrite on #${plan.channelName} for ${plan.targetType} ${plan.targetId}`,
        };
    },
});
