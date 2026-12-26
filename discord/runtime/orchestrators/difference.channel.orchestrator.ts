import { categoryCreate, categoryEdit } from "../commands/category.command.ts";
import { channelCreate, channelEdit } from "../commands/channel.command.ts";
import { PENDING } from "../../core/rules/difference.rule.ts";
import type { ChannelChanges, ExecutorContext } from "../../core/types/difference.types.ts";
import type { RefMap } from "../../core/types/preset.types.ts";

export async function applyCategoryCreates(ctx: ExecutorContext): Promise<void> {
    for (const c of ctx.diff.categories.create) {
        const result = await ctx.run(`category.create:${c.ref}`, categoryCreate, {
            name: c.name,
            position: c.position ?? undefined,
        });
        if (result?.result.id) {
            ctx.refMap.categories[c.ref] = result.result.id;
        }
    }
}

export async function applyChannelCreates(ctx: ExecutorContext): Promise<void> {
    for (const ch of ctx.diff.channels.create) {
        const parentId = ch.parentRef ? ctx.refMap.categories[ch.parentRef] : null;
        const result = await ctx.run(`channel.create:${ch.ref}`, channelCreate, {
            name: ch.name,
            type: ch.type,
            parent: parentId ?? undefined,
            topic: ch.topic ?? undefined,
            slowmode: ch.slowmode ?? undefined,
            nsfw: ch.nsfw,
        });
        if (result?.result.id) {
            ctx.refMap.channels[ch.ref] = result.result.id;
        }
    }
}

function resolvedParent(parent: string | undefined, refMap: RefMap): string | undefined {
    if (!parent?.startsWith(PENDING)) {
        return parent;
    }
    return refMap.categories[parent.slice(PENDING.length)] ?? parent;
}

function jsonOf(value: unknown): string | undefined {
    return value === undefined ? undefined : JSON.stringify(value);
}

function textOf(value: number | undefined): string | undefined {
    return value === undefined ? undefined : String(value);
}

function channelEditFlags(changes: ChannelChanges, refMap: RefMap) {
    return {
        name: changes.name,
        parent: resolvedParent(changes.parent, refMap),
        topic: changes.topic,
        slowmode: changes.slowmode,
        nsfw: changes.nsfw,
        type: changes.type,
        tags: jsonOf(changes.tags),
        defaultReaction: jsonOf(changes.defaultReaction),
        defaultSort: textOf(changes.defaultSort),
        defaultLayout: textOf(changes.defaultLayout),
    };
}

export async function applyChannelUpdates(ctx: ExecutorContext): Promise<void> {
    for (const ch of ctx.diff.channels.update) {
        const flags = { id: ch.id, ...channelEditFlags(ch.changes, ctx.refMap) };
        await ctx.run(`channel.update:${ch.ref}`, channelEdit, flags);
    }
}

export async function applyCategoryUpdates(ctx: ExecutorContext): Promise<void> {
    for (const c of ctx.diff.categories.update) {
        await ctx.run(`category.update:${c.ref}`, categoryEdit, { id: c.id, ...c.changes });
    }
}
