import { roleDelete } from "../commands/role.command.ts";
import { categoryDelete } from "../commands/category.command.ts";
import { channelDelete } from "../commands/channel.command.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

const UNREPLACED = "kept: the channel that replaces it was not created";

export async function applyDeletes(ctx: ExecutorContext): Promise<void> {
    for (const ch of ctx.diff.delete.channels) {
        if (ch.replacedBy !== undefined && ctx.refMap.channels[ch.replacedBy] === ch.id) {
            ctx.errors.push({ label: `channel.delete:${ch.name}`, verb: "channel:delete", message: UNREPLACED });
            continue;
        }
        await ctx.run(`channel.delete:${ch.name}`, channelDelete, { id: ch.id });
    }
    for (const cat of ctx.diff.delete.categories) {
        const cascade = cat.children.length > 0;
        await ctx.run(`category.delete:${cat.name}`, categoryDelete, { id: cat.id, cascade });
    }
    for (const r of ctx.diff.delete.roles) {
        await ctx.run(`role.delete:${r.name}`, roleDelete, { id: r.id });
    }
}
