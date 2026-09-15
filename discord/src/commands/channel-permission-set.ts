import { encodePermissions, decodePermissions } from "../bridge/permissions-encoder.ts";
import { defineVerb } from "../bridge/verb-registry.ts";

function formatTarget(targetType: string, targetId: string, guildId: string): string {
    if (targetType !== "role") return `<@${targetId}>`;
    if (targetId === guildId) return "@everyone";
    return `<@&${targetId}>`;
}

export default defineVerb({
    meta: {
        name: "channel:permission:set",
        summary: "set or update a permission overwrite on a channel for a role or member",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "target", type: "string", required: true, description: "role id or member id" },
            { name: "targetType", type: "string", required: true, description: "role | member" },
            { name: "allow", type: "string", description: "comma-separated perm names to allow" },
            { name: "deny", type: "string", description: "comma-separated perm names to deny" },
        ],
        examples: [
            'csd channel:permission:set --channel 12345 --target 67890 --targetType role --deny "ViewChannel"',
            'csd channel:permission:set --channel 12345 --target 67890 --targetType role --allow "ViewChannel,SendMessages" --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("channel:permission:set requires --channel");
        if (!flags.target) throw new Error("channel:permission:set requires --target");
        if (!flags.targetType || !["role", "member"].includes(flags.targetType))
            throw new Error("channel:permission:set requires --targetType role|member");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        const allowBits = encodePermissions(flags.allow ?? null);
        const denyBits = encodePermissions(flags.deny ?? null);
        const existing = ch.permissionOverwrites.cache.get(flags.target);
        const priorAllow = existing ? existing.allow.bitfield.toString() : null;
        const priorDeny = existing ? existing.deny.bitfield.toString() : null;
        return {
            action: "set permission overwrite",
            channelId: flags.channel,
            channelName: ch.name,
            targetId: flags.target,
            targetType: flags.targetType,
            allowBits: allowBits.toString(),
            denyBits: denyBits.toString(),
            allowNames: allowBits > 0n ? decodePermissions(allowBits) : [],
            denyNames: denyBits > 0n ? decodePermissions(denyBits) : [],
            priorAllow,
            priorDeny,
            description: `overwrite on #${ch.name} for ${flags.targetType} ${flags.target}: allow=[${flags.allow ?? ""}] deny=[${flags.deny ?? ""}]`,
        };
    },
    async apply({ bridge, plan }) {
        const client = await bridge.getClient();
        const type = plan.targetType === "role" ? 0 : 1;
        await client.rest.put(`/channels/${plan.channelId}/permissions/${plan.targetId}`, {
            body: { type, allow: plan.allowBits, deny: plan.denyBits },
        });
        let inverse;
        if (plan.priorAllow === null && plan.priorDeny === null) {
            inverse = { verb: "channel:permission:clear", args: { channel: plan.channelId, target: plan.targetId } };
        } else {
            inverse = {
                verb: "channel:permission:set",
                args: {
                    channel: plan.channelId,
                    target: plan.targetId,
                    targetType: plan.targetType,
                    allow: plan.priorAllow,
                    deny: plan.priorDeny,
                },
            };
        }
        const targetMention = formatTarget(plan.targetType, plan.targetId, bridge.config.guildId);
        const allowList = plan.allowNames.join(",") || "-";
        const denyList = plan.denyNames.join(",") || "-";
        return {
            result: {
                channelId: plan.channelId,
                targetId: plan.targetId,
                allowBits: plan.allowBits,
                denyBits: plan.denyBits,
            },
            inverse,
            summary: `overwrite on <#${plan.channelId}> for ${targetMention} — allow=[${allowList}] deny=[${denyList}]`,
        };
    },
});
