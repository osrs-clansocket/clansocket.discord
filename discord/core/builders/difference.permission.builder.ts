import { encodePermissions } from "../converters/permission.converter.ts";
import { findById, resolveChannel, resolveRole } from "../resolvers/reference.resolver.ts";
import type { Diff } from "../types/difference.types.ts";
import type { ConfigPermission, GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState, StateOverwrite } from "../types/guild.types.ts";

function findExistingOverwrite(channelId: string, roleId: string | null, state: GuildState): StateOverwrite | null {
    const ch = findById(state.channels, channelId) ?? findById(state.categories, channelId);
    return ch?.overwrites.find((o) => o.targetId === roleId) ?? null;
}

function permissionEntry(p: ConfigPermission, state: GuildState, refMap: RefMap) {
    const channelId = resolveChannel(p.channel, refMap, state);
    const roleId = resolveRole(p.role, refMap, state);
    const existing = findExistingOverwrite(channelId ?? "", roleId, state);
    return {
        channel: p.channel,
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
        const entry = permissionEntry(p, state, refMap);
        if (entry.priorAllow !== entry.allowBits || entry.priorDeny !== entry.denyBits) {
            diff.permissions.set.push(entry);
        }
    }
}
