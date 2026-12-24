import { OverwriteType } from "discord.js";
import { encodePermissions, decodePermissions } from "../../core/converters/permission.converter.ts";
import { fetchPlacedChannel } from "../readers/guild.reader.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { tagChannel, tagRole, tagUser } from "../../core/formatters/markup.formatter.ts";

function formatTarget(targetType: string, targetId: string, guildId: string): string {
    return targetType === "role" ? tagRole(targetId, guildId) : tagUser(targetId);
}

function namesOf(bits: bigint): string[] {
    return bits ? decodePermissions(bits) : [];
}

interface OverwriteTarget {
    channelId: string;
    targetId: string;
    targetType: string;
    priorAllow: string | null;
    priorDeny: string | null;
}

function restoreOf(plan: OverwriteTarget) {
    if (plan.priorAllow === null && plan.priorDeny === null) {
        return { verb: "channel:permission:clear", args: { channel: plan.channelId, target: plan.targetId } };
    }
    const args = { channel: plan.channelId, target: plan.targetId, targetType: plan.targetType };
    return { verb: "channel:permission:set", args: { ...args, allow: plan.priorAllow, deny: plan.priorDeny } };
}

interface OverwriteFlags {
    allow?: string | undefined;
    deny?: string | undefined;
}

function overwriteText(flags: OverwriteFlags): string {
    return `allow=[${flags.allow ?? ""}] deny=[${flags.deny ?? ""}]`;
}

function bitsOf(flags: OverwriteFlags) {
    const allowBits = encodePermissions(flags.allow ?? null);
    const denyBits = encodePermissions(flags.deny ?? null);
    return {
        allowBits: allowBits.toString(),
        denyBits: denyBits.toString(),
        allowNames: namesOf(allowBits),
        denyNames: namesOf(denyBits),
    };
}

export const permissionSet = defineVerb({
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
            'csdiscord channel:permission:set --channel 12345 --target 67890 --targetType role --deny "ViewChannel"',
            'csdiscord channel:permission:set --channel 12345 --target 67890 --targetType role --allow "ViewChannel,SendMessages" --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel || !flags.target) {
            throw new Error("channel:permission:set requires --channel and --target");
        }
        if (!flags.targetType || !["role", "member"].includes(flags.targetType)) {
            throw new Error("channel:permission:set requires --targetType role|member");
        }
        const ch = await fetchPlacedChannel(await bridge.getGuild(), flags.channel);
        const existing = ch.permissionOverwrites.cache.get(flags.target);
        return {
            action: "set permission overwrite",
            channelId: flags.channel,
            channelName: ch.name,
            targetId: flags.target,
            targetType: flags.targetType,
            ...bitsOf(flags),
            priorAllow: existing?.allow.bitfield.toString() ?? null,
            priorDeny: existing?.deny.bitfield.toString() ?? null,
            description: `overwrite on #${ch.name} for ${flags.targetType} ${flags.target}: ${overwriteText(flags)}`,
        };
    },
    async apply({ bridge, plan }) {
        const client = await bridge.getClient();
        const type = plan.targetType === "role" ? OverwriteType.Role : OverwriteType.Member;
        await client.rest.put(`/channels/${plan.channelId}/permissions/${plan.targetId}`, {
            body: { type, allow: plan.allowBits, deny: plan.denyBits },
        });
        const inverse = restoreOf(plan);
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
            summary: `overwrite on ${tagChannel(plan.channelId)} for ${targetMention}: allow=[${allowList}] deny=[${denyList}]`,
        };
    },
});

export const permissionClear = defineVerb({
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
        examples: ["csdiscord channel:permission:clear --channel 12345 --target 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel || !flags.target) {
            throw new Error("channel:permission:clear requires --channel and --target");
        }
        const ch = await fetchPlacedChannel(await bridge.getGuild(), flags.channel);
        const existing = ch.permissionOverwrites.cache.get(flags.target);
        const where = { channelId: flags.channel, channelName: ch.name, targetId: flags.target };
        if (!existing) {
            const description = `no overwrite exists on #${ch.name} for ${flags.target}`;
            return { action: "no overwrite to clear", ...where, noop: true as const, description };
        }
        return {
            action: "clear overwrite",
            ...where,
            targetType: existing.type === OverwriteType.Role ? "role" : "member",
            priorAllow: existing.allow.bitfield.toString(),
            priorDeny: existing.deny.bitfield.toString(),
            noop: false as const,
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
