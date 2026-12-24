import { permissionSet as channelPermissionSet } from "../commands/permission.command.ts";
import type { ExecutorContext, PermissionSet } from "../../core/types/difference.types.ts";
import type { PermissionList, RefMap } from "../../core/types/preset.types.ts";

function resolvePermissionTarget(
    p: PermissionSet,
    refMap: RefMap,
): { channelId: string | null; roleId: string | null } {
    const channelId = p.channelId ?? refMap.channels[p.channel] ?? refMap.categories[p.channel] ?? null;
    const roleId = p.roleId ?? refMap.roles[p.role] ?? null;
    return { channelId, roleId };
}

export function permissionText(list: PermissionList | null | undefined): string | undefined {
    const text = Array.isArray(list) ? list.join(",") : list;
    return text || undefined;
}

export async function applyPermissions(ctx: ExecutorContext): Promise<void> {
    for (const p of ctx.diff.permissions.set) {
        const { channelId, roleId } = resolvePermissionTarget(p, ctx.refMap);
        if (!channelId || !roleId) {
            ctx.errors.push({
                label: `perm.set:${p.channel}/${p.role}`,
                verb: "channel:permission:set",
                message: `unresolved ref (channelId=${channelId}, roleId=${roleId})`,
            });
            continue;
        }
        await ctx.run(`perm.set:${p.channel}/${p.role}`, channelPermissionSet, {
            channel: channelId,
            target: roleId,
            targetType: "role",
            allow: permissionText(p.allowNames),
            deny: permissionText(p.denyNames),
        });
    }
}
