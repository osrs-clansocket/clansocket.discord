import { roleCreate, roleEdit, rolePosition } from "../commands/role.command.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";
import { permissionText } from "./difference.permission.orchestrator.ts";

export async function applyRoleCreates(ctx: ExecutorContext): Promise<void> {
    for (const r of ctx.diff.roles.create) {
        const result = await ctx.run(`role.create:${r.ref}`, roleCreate, {
            name: r.name,
            color: r.color ?? undefined,
            perms: permissionText(r.perms),
            hoist: r.hoist,
            mentionable: r.mentionable,
            position: r.position ?? undefined,
        });
        if (result?.result.id) {
            ctx.refMap.roles[r.ref] = result.result.id;
        }
        for (const message of result?.result.missed ?? []) {
            ctx.errors.push({ label: `role.create:${r.ref}`, verb: "role:create", message });
        }
    }
}

export async function applyRoleUpdates(ctx: ExecutorContext): Promise<void> {
    for (const r of ctx.diff.roles.update) {
        const { perms, ...changes } = r.changes;
        await ctx.run(`role.update:${r.ref}`, roleEdit, { id: r.id, ...changes, perms: permissionText(perms) });
    }
}

export async function applyRolePositions(ctx: ExecutorContext): Promise<void> {
    for (const r of ctx.diff.roles.position) {
        await ctx.run(`role.position:${r.ref}`, rolePosition, { id: r.id, position: r.newPosition });
    }
}
