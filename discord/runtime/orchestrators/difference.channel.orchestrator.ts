import { categoryCreate, categoryEdit } from "../commands/category.command.ts";
import { channelCreate, channelEdit } from "../commands/channel.command.ts";
import { PENDING } from "../../core/rules/difference.rule.ts";
import type { ChannelChanges, ChannelCreate, ExecutorContext } from "../../core/types/difference.types.ts";
import type { StateOverwrite } from "../../core/types/guild.types.ts";
import type { RefMap } from "../../core/types/preset.types.ts";
import { createdRights } from "./difference.permission.orchestrator.ts";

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

function heldCreation(ch: ChannelCreate, hasRights: boolean) {
    const cause = hasRights ? `the category "${ch.parentRef}" is missing or lacks a right` : "a role is unknown";
    return { label: `channel.create:${ch.ref}`, verb: "channel:create", message: `not created: ${cause}` };
}

function channelCreateFlags(ch: ChannelCreate, parentId: string | null | undefined, rights: StateOverwrite[]) {
    return {
        name: ch.name,
        type: ch.type,
        parent: parentId ?? undefined,
        topic: ch.topic ?? undefined,
        slowmode: ch.slowmode ?? undefined,
        nsfw: ch.nsfw,
        rights: rights.length > 0 ? JSON.stringify(rights) : undefined,
    };
}

export async function applyChannelCreates(ctx: ExecutorContext, unset: ReadonlySet<string>): Promise<void> {
    for (const ch of ctx.diff.channels.create) {
        const parentId = ch.parentRef ? ctx.refMap.categories[ch.parentRef] : null;
        const rights = createdRights(ctx, ch);
        const isCategoryReady = !ch.parentRef || (Boolean(parentId) && !unset.has(parentId ?? ""));
        if (!rights || !isCategoryReady) {
            ctx.errors.push(heldCreation(ch, rights !== null));
            continue;
        }
        const flags = channelCreateFlags(ch, parentId, rights);
        const result = await ctx.run(`channel.create:${ch.ref}`, channelCreate, flags);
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
