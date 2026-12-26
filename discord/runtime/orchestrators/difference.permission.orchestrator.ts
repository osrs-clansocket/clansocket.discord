import { permissionSet as channelPermissionSet } from "../commands/permission.command.ts";
import type { ChannelCreate, ExecutorContext, PermissionSet } from "../../core/types/difference.types.ts";
import type { StateOverwrite } from "../../core/types/guild.types.ts";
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

export function createdRights(ctx: ExecutorContext, ch: ChannelCreate): StateOverwrite[] | null {
    const own = ctx.diff.permissions.set.filter((p) => !p.channelId && p.channel === ch.ref);
    const rights = own.map((p) => ({
        targetId: p.roleId ?? ctx.refMap.roles[p.role] ?? "",
        targetType: p.targetType,
        allowBits: p.allowBits,
        denyBits: p.denyBits,
    }));
    return rights.every((right) => right.targetId !== "") ? [...(ch.formerRights ?? []), ...rights] : null;
}

async function applyPermissions(ctx: ExecutorContext, onCategory: boolean): Promise<Set<string>> {
    const categories = new Set(Object.values(ctx.refMap.categories));
    const created = new Set(ctx.diff.channels.create.map((ch) => ch.ref));
    const failed = new Set<string>();
    for (const p of ctx.diff.permissions.set) {
        if (!p.channelId && created.has(p.channel)) {
            continue;
        }
        const { channelId, roleId } = resolvePermissionTarget(p, ctx.refMap);
        if (categories.has(channelId ?? "") !== onCategory) {
            continue;
        }
        if (!channelId || !roleId) {
            failed.add(channelId ?? p.channel);
            ctx.errors.push({
                label: `perm.set:${p.channel}/${p.role}`,
                verb: "channel:permission:set",
                message: `unresolved ref (channelId=${channelId}, roleId=${roleId})`,
            });
            continue;
        }
        const result = await ctx.run(`perm.set:${p.channel}/${p.role}`, channelPermissionSet, {
            channel: channelId,
            target: roleId,
            targetType: "role",
            allow: permissionText(p.allowNames),
            deny: permissionText(p.denyNames),
        });
        if (!result) {
            failed.add(channelId);
        }
    }
    return failed;
}

export async function applyCategoryPermissions(ctx: ExecutorContext): Promise<Set<string>> {
    return await applyPermissions(ctx, true);
}

export async function applyChannelPermissions(ctx: ExecutorContext): Promise<void> {
    await applyPermissions(ctx, false);
}
