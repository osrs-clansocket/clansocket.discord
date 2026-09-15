import { encodePermissions } from "../bridge/permissions-encoder.ts";
import { findById, resolveChannel, resolveRole, sameOnboarding, webhookDiff } from "./diff-helpers.ts";

function findExistingOverwrite(channelId: string, roleId: string | null, state: any): any | null {
    if (!channelId) return null;
    const ch =
        state.channels.find((c: any) => c.id === channelId) ?? state.categories.find((c: any) => c.id === channelId);
    if (!ch) return null;
    return ch.overwrites.find((o: any) => o.targetId === roleId) ?? null;
}

export function computePermissionsDiff(config: any, state: any, refMap: any, diff: any): void {
    if (!Array.isArray(config.permissions)) return;
    for (const p of config.permissions) {
        const channelId = resolveChannel(p.channel, refMap, state);
        const roleId = resolveRole(p.role, refMap, state);
        const allowStr = encodePermissions(p.allow ?? null).toString();
        const denyStr = encodePermissions(p.deny ?? null).toString();
        const existing = findExistingOverwrite(channelId ?? "", roleId, state);
        const priorAllow = existing ? existing.allowBits : null;
        const priorDeny = existing ? existing.denyBits : null;
        if (priorAllow === allowStr && priorDeny === denyStr) continue;
        diff.permissions.set.push({
            channel: p.channel,
            channelId,
            role: p.role,
            roleId,
            targetType: "role",
            allowBits: allowStr,
            denyBits: denyStr,
            allowNames: p.allow ?? "",
            denyNames: p.deny ?? "",
            priorAllow,
            priorDeny,
        });
    }
}

export function computeOnboardingDiff(config: any, state: any): any | null {
    if (!config.onboarding) return null;
    if (sameOnboarding(config.onboarding, state.onboarding)) return null;
    return { payload: config.onboarding, priorConfig: state.onboarding };
}

export function computeMessagesDiff(config: any, state: any, refMap: any, diff: any): void {
    if (!Array.isArray(config.messages)) return;
    for (const m of config.messages) {
        diff.messages.send.push({
            channel: m.channel,
            channelId: resolveChannel(m.channel, refMap, state),
            content: m.content ?? null,
            embed: m.embed ?? null,
            components: m.components ?? null,
            idempotencyKey: m.idempotencyKey,
        });
    }
}

export function computeWebhooksDiff(config: any, state: any, refMap: any, diff: any): void {
    if (!Array.isArray(config.webhooks)) return;
    if (!refMap.webhooks) refMap.webhooks = {};
    for (const w of config.webhooks) {
        const channelId = resolveChannel(w.channel, refMap, state);
        const existing = findById(state.webhooks ?? [], refMap.webhooks[w.ref]);
        if (existing) {
            const changes = webhookDiff(w, existing, channelId);
            if (Object.keys(changes).length > 0) {
                diff.webhooks.update.push({ id: existing.id, ref: w.ref, name: w.name, changes });
            }
        } else {
            diff.webhooks.create.push({ ref: w.ref, channel: w.channel, channelId, name: w.name });
        }
    }
}

function collectCategoryChildren(catId: string, state: any): { id: string; name: string }[] {
    return state.channels.filter((c: any) => c.parentId === catId).map((c: any) => ({ id: c.id, name: c.name }));
}

export function computeDeleteDiff(config: any, state: any, diff: any): void {
    if (!config.delete) return;
    if (Array.isArray(config.delete.channels)) {
        for (const id of config.delete.channels) {
            const ch = state.channels.find((c: any) => c.id === id);
            if (ch) diff.delete.channels.push({ id, name: ch.name, hasMessages: false });
        }
    }
    if (Array.isArray(config.delete.categories)) {
        for (const id of config.delete.categories) {
            const cat = state.categories.find((c: any) => c.id === id);
            if (cat) {
                diff.delete.categories.push({ id, name: cat.name, children: collectCategoryChildren(id, state) });
            }
        }
    }
    if (Array.isArray(config.delete.roles)) {
        for (const id of config.delete.roles) {
            const role = state.roles.find((r: any) => r.id === id);
            if (role) diff.delete.roles.push({ id, name: role.name });
        }
    }
}
