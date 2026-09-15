import roleCreate from "../commands/role-create.ts";
import roleEdit from "../commands/role-edit.ts";
import rolePosition from "../commands/role-position.ts";
import roleDelete from "../commands/role-delete.ts";
import categoryCreate from "../commands/category-create.ts";
import categoryDelete from "../commands/category-delete.ts";
import categoryEdit from "../commands/category-edit.ts";
import channelCreate from "../commands/channel-create.ts";
import channelEdit from "../commands/channel-edit.ts";
import channelDelete from "../commands/channel-delete.ts";
import channelPermissionSet from "../commands/channel-permission-set.ts";
import guildSet from "../commands/guild-set.ts";
import guildIcon from "../commands/guild-icon.ts";
import guildBanner from "../commands/guild-banner.ts";
import guildSplash from "../commands/guild-splash.ts";
import guildOnboarding from "../commands/guild-onboarding.ts";
import webhookCreate from "../commands/webhook-create.ts";
import webhookEdit from "../commands/webhook-edit.ts";
import { translateOnboardingPayload } from "./onboarding-translator.ts";
import { fetchCurrentState } from "./state-fetcher.ts";

export { applyMessages } from "./messages-executor.ts";

import type { ExecutorContext } from "../types/applier-types.ts";

export async function applyRoleCreates(ctx: ExecutorContext): Promise<void> {
    for (const r of ctx.diff.roles.create) {
        const result = await ctx.run(`role.create:${r.ref}`, roleCreate, {
            name: r.name,
            color: r.color ?? undefined,
            perms: r.perms ?? undefined,
            hoist: r.hoist,
            mentionable: r.mentionable,
            position: r.position ?? undefined,
        });
        if (result?.result?.id) ctx.refMap.roles[r.ref] = result.result.id;
    }
}

export async function applyRoleUpdates(ctx: ExecutorContext): Promise<void> {
    for (const r of ctx.diff.roles.update) {
        await ctx.run(`role.update:${r.ref}`, roleEdit, { id: r.id, ...r.changes });
    }
}

export async function applyCategoryCreates(ctx: ExecutorContext): Promise<void> {
    for (const c of ctx.diff.categories.create) {
        const result = await ctx.run(`category.create:${c.ref}`, categoryCreate, {
            name: c.name,
            position: c.position ?? undefined,
        });
        if (result?.result?.id) ctx.refMap.categories[c.ref] = result.result.id;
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
        if (result?.result?.id) ctx.refMap.channels[ch.ref] = result.result.id;
    }
}

function resolvePendingParent(changes: any, refMap: any): any {
    if (typeof changes.parent === "string" && changes.parent.startsWith("pending:")) {
        const ref = changes.parent.slice("pending:".length);
        const resolved = refMap.categories[ref];
        if (resolved) return { ...changes, parent: resolved };
    }
    return changes;
}

export async function applyChannelUpdates(ctx: ExecutorContext): Promise<void> {
    for (const ch of ctx.diff.channels.update) {
        const resolvedChanges = resolvePendingParent(ch.changes, ctx.refMap);
        await ctx.run(`channel.update:${ch.ref}`, channelEdit, { id: ch.id, ...resolvedChanges });
    }
}

export async function applyCategoryUpdates(ctx: ExecutorContext): Promise<void> {
    if (!Array.isArray(ctx.diff.categories.update)) return;
    for (const c of ctx.diff.categories.update) {
        await ctx.run(`category.update:${c.ref}`, categoryEdit, { id: c.id, ...c.changes });
    }
}

export async function applyWebhookUpdates(ctx: ExecutorContext): Promise<void> {
    if (!Array.isArray(ctx.diff.webhooks?.update)) return;
    for (const w of ctx.diff.webhooks.update) {
        await ctx.run(`webhook.update:${w.ref}`, webhookEdit, { id: w.id, ...w.changes });
    }
}

export async function applyRolePositions(ctx: ExecutorContext): Promise<void> {
    for (const r of ctx.diff.roles.position) {
        await ctx.run(`role.position:${r.ref}`, rolePosition, { id: r.id, position: r.newPosition });
    }
}

function resolvePermissionTarget(p: any, refMap: any): { channelId: string | null; roleId: string | null } {
    const channelId = p.channelId ?? refMap.channels[p.channel] ?? refMap.categories[p.channel] ?? null;
    const roleId = p.roleId ?? refMap.roles[p.role] ?? null;
    return { channelId, roleId };
}

export async function applyPermissions(ctx: ExecutorContext): Promise<void> {
    for (const p of ctx.diff.permissions.set) {
        const { channelId, roleId } = resolvePermissionTarget(p, ctx.refMap);
        if (!channelId || !roleId) {
            ctx.errors.push({
                label: `perm.set:${p.channel}/${p.role}`,
                message: `unresolved ref (channelId=${channelId}, roleId=${roleId})`,
            });
            continue;
        }
        await ctx.run(`perm.set:${p.channel}/${p.role}`, channelPermissionSet, {
            channel: channelId,
            target: roleId,
            targetType: "role",
            allow: p.allowNames || undefined,
            deny: p.denyNames || undefined,
        });
    }
}

export async function applyGuild(ctx: ExecutorContext): Promise<void> {
    const guild = ctx.diff.guild;
    if (!guild) return;
    const { changes, icon, banner, splash } = guild;
    if (Object.keys(changes).length > 0) {
        await ctx.run("guild.set", guildSet, changes);
    }
    if (icon) await ctx.run("guild.icon", guildIcon, { path: icon.path });
    if (banner) await ctx.run("guild.banner", guildBanner, { path: banner.path });
    if (splash) await ctx.run("guild.splash", guildSplash, { path: splash.path });
}

export async function applyOnboarding(ctx: ExecutorContext): Promise<void> {
    if (!ctx.diff.onboarding) return;
    const payload = ctx.diff.onboarding.payload;
    if (!payload) return;
    const state = await fetchCurrentState(ctx.bridge);
    const translated = translateOnboardingPayload(payload, ctx.refMap, state);
    await ctx.run("guild.onboarding", guildOnboarding, { payload: JSON.stringify(translated) });
}

export async function applyWebhooks(ctx: ExecutorContext): Promise<void> {
    if (!ctx.diff.webhooks) return;
    if (!ctx.refMap.webhooks) ctx.refMap.webhooks = {};
    for (const w of ctx.diff.webhooks.create) {
        const channelId = w.channelId ?? ctx.refMap.channels[w.channel];
        if (!channelId) {
            ctx.errors.push({ label: `webhook.create:${w.ref}`, message: `unresolved channel ref ${w.channel}` });
            continue;
        }
        const result = await ctx.run(`webhook.create:${w.ref}`, webhookCreate, { channel: channelId, name: w.name });
        if (result?.result?.id) ctx.refMap.webhooks[w.ref] = result.result.id;
    }
}

export async function applyDeletes(ctx: ExecutorContext): Promise<void> {
    for (const ch of ctx.diff.delete.channels) {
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
