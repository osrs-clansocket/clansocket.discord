import { encodePermissions } from "../bridge/permissions-encoder.ts";
import { isSnowflake } from "../bridge/validation-helpers.ts";

function isPresent(v: any): boolean {
    return v !== undefined && v !== null;
}

export function diffField(changes: any, prior: any, key: string, desired: any, current: any): void {
    if (isPresent(desired) && desired !== current) {
        changes[key] = desired;
        prior[key] = current;
    }
}

export function diffBoolField(changes: any, prior: any, key: string, desired: any, current: boolean): void {
    if (!isPresent(desired)) return;
    const desiredBool = desired === true || desired === "true";
    if (desiredBool === current) return;
    changes[key] = desiredBool;
    prior[key] = current;
}

export function diffNumberField(changes: any, prior: any, key: string, desired: any, current: number): void {
    if (!isPresent(desired)) return;
    const desiredNum = Number(desired);
    if (desiredNum === current) return;
    changes[key] = desiredNum;
    prior[key] = current;
}

export function noOpEditResult(plan: any) {
    return {
        result: { id: plan.id, name: plan.currentName, changed: [] },
        inverse: null,
        summary: `no-op on ${plan.currentName}`,
    };
}

export function findById(arr: any[], id: string | undefined | null): any | null {
    if (!id) return null;
    return arr.find((x) => x.id === id) ?? null;
}

export function roleDiff(desired: any, current: any) {
    const changes: Record<string, any> = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    if (desired.color && desired.color.toLowerCase() !== current.color.toLowerCase()) {
        changes.color = desired.color;
    }
    if (desired.hoist !== undefined && desired.hoist !== null && Boolean(desired.hoist) !== current.hoist) {
        changes.hoist = Boolean(desired.hoist);
    }
    if (
        desired.mentionable !== undefined &&
        desired.mentionable !== null &&
        Boolean(desired.mentionable) !== current.mentionable
    ) {
        changes.mentionable = Boolean(desired.mentionable);
    }
    if (desired.perms !== undefined && desired.perms !== null) {
        const desiredBits = encodePermissions(desired.perms).toString();
        if (desiredBits !== current.permsBits) changes.perms = desired.perms;
    }
    return changes;
}

import { forumDiff } from "./forum-field-helpers.ts";

export function channelDiff(
    desired: any,
    current: any,
    desiredParentId?: string | null,
    pendingParentRef?: string | null,
) {
    const changes: Record<string, any> = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    if (pendingParentRef) {
        changes.parent = `pending:${pendingParentRef}`;
    } else if (desiredParentId !== undefined && desiredParentId !== current.parentId) {
        changes.parent = desiredParentId ?? "null";
    }
    if (desired.topic !== undefined && desired.topic !== null && desired.topic !== (current.topic ?? "")) {
        changes.topic = desired.topic;
    }
    if (desired.slowmode !== undefined && desired.slowmode !== null && desired.slowmode !== (current.slowmode ?? 0)) {
        changes.slowmode = desired.slowmode;
    }
    if (desired.nsfw !== undefined && desired.nsfw !== null && Boolean(desired.nsfw) !== Boolean(current.nsfw)) {
        changes.nsfw = Boolean(desired.nsfw);
    }
    const forumChanges = forumDiff(desired, current);
    for (const [k, v] of Object.entries(forumChanges)) changes[k] = v;
    return changes;
}

export function categoryDiff(desired: any, current: any) {
    const changes: Record<string, any> = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    if (desired.position !== undefined && desired.position !== null && desired.position !== current.position) {
        changes.position = desired.position;
    }
    return changes;
}

export function webhookDiff(desired: any, current: any, desiredChannelId?: string | null) {
    const changes: Record<string, any> = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    if (desiredChannelId && desiredChannelId !== current.channelId) {
        changes.channel = desiredChannelId;
    }
    return changes;
}

export function resolveChannel(ref: string, refMap: any, state: any): string | null {
    if (refMap.channels[ref]) return refMap.channels[ref];
    if (refMap.categories[ref]) return refMap.categories[ref];
    if (isSnowflake(ref)) return ref;
    const ch = state.channels.find((c: any) => c.name === ref);
    if (ch) return ch.id;
    const cat = state.categories.find((c: any) => c.name === ref);
    if (cat) return cat.id;
    return null;
}

export function resolveRole(ref: string, refMap: any, state: any): string | null {
    if (refMap.roles[ref]) return refMap.roles[ref];
    if (isSnowflake(ref)) return ref;
    const r = state.roles.find((x: any) => x.name === ref);
    if (r) return r.id;
    return null;
}

export function labelOf(map: Record<string, number>, value: number, fallback: string): string {
    return Object.entries(map).find(([_, n]) => n === value)?.[0] ?? fallback;
}

export function sameOnboarding(desired: any, current: any): boolean {
    if (!current) return false;
    if (desired.mode !== current.mode) return false;
    if ((desired.prompts?.length ?? 0) !== (current.prompts?.length ?? 0)) return false;
    const desiredDefaults = desired.defaultChannelIds ?? desired.defaultChannels ?? [];
    const currentDefaults = current.defaultChannelIds ?? [];
    if (desiredDefaults.length !== currentDefaults.length) return false;
    return true;
}
