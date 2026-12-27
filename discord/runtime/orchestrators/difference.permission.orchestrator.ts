import { permissionSet as channelPermissionSet } from "../commands/permission.command.ts";
import type { ChannelCreate, ExecutorContext, PermissionSet } from "../../core/types/difference.types.ts";
import type { StateOverwrite } from "../../core/types/guild.types.ts";
import type { PermissionList, RefMap } from "../../core/types/preset.types.ts";

interface PermissionTarget {
    channelId: string | null;
    roleId: string | null;
}

function resolvePermissionTarget(p: PermissionSet, refMap: RefMap): PermissionTarget {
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

async function setPermission(ctx: ExecutorContext, p: PermissionSet, target: PermissionTarget): Promise<boolean> {
    const { channelId, roleId } = target;
    const label = `perm.set:${p.channel}/${p.role}`;
    if (!channelId || !roleId) {
        const message = `unresolved ref (channelId=${channelId}, roleId=${roleId})`;
        ctx.errors.push({ label, verb: "channel:permission:set", message });
        return false;
    }
    const result = await ctx.run(label, channelPermissionSet, {
        channel: channelId,
        target: roleId,
        targetType: "role",
        allow: permissionText(p.allowNames),
        deny: permissionText(p.denyNames),
    });
    return Boolean(result);
}

async function applyPermissions(ctx: ExecutorContext, onCategory: boolean): Promise<Set<string>> {
    const categories = new Set(Object.values(ctx.refMap.categories));
    const created = new Set(ctx.diff.channels.create.map((ch) => ch.ref));
    const failed = new Set<string>();
    for (const p of ctx.diff.permissions.set) {
        if (!p.channelId && created.has(p.channel)) {
            continue;
        }
        const target = resolvePermissionTarget(p, ctx.refMap);
        if (categories.has(target.channelId ?? "") !== onCategory) {
            continue;
        }
        const isSet = await setPermission(ctx, p, target);
        if (!isSet) {
            failed.add(target.channelId ?? p.channel);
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
