import { encodePermissions } from "../converters/permission.converter.ts";
import { findById, followReplaced, resolveChannel, resolveRole } from "../resolvers/reference.resolver.ts";
import type { ChannelTarget, Diff } from "../types/difference.types.ts";
import type { ConfigPermission, GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState, StateOverwrite } from "../types/guild.types.ts";

function findExistingOverwrite(channelId: string, roleId: string | null, state: GuildState): StateOverwrite | null {
    const ch = findById(state.channels, channelId) ?? findById(state.categories, channelId);
    return ch?.overwrites.find((o) => o.targetId === roleId) ?? null;
}

function permissionEntry(p: ConfigPermission, target: ChannelTarget, state: GuildState, refMap: RefMap) {
    const { channel, channelId } = target;
    const roleId = resolveRole(p.role, refMap, state);
    const existing = findExistingOverwrite(channelId ?? "", roleId, state);
    return {
        channel,
        channelId,
        role: p.role,
        roleId,
        targetType: "role" as const,
        allowBits: encodePermissions(p.allow ?? null).toString(),
        denyBits: encodePermissions(p.deny ?? null).toString(),
        allowNames: p.allow ?? "",
        denyNames: p.deny ?? "",
        priorAllow: existing ? existing.allowBits : null,
        priorDeny: existing ? existing.denyBits : null,
    };
}

export function computePermissionsDiff(config: GuildConfig, state: GuildState, refMap: RefMap, diff: Diff): void {
    for (const p of config.permissions ?? []) {
        const held = { channel: p.channel, channelId: resolveChannel(p.channel, refMap, state) };
        const entry = permissionEntry(p, followReplaced(held, diff.channels.create), state, refMap);
        if (entry.priorAllow !== entry.allowBits || entry.priorDeny !== entry.denyBits) {
            diff.permissions.set.push(entry);
        }
    }
}
