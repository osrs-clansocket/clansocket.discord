import { encodePermissions } from "../converters/permission.converter.ts";
import { forumDiff } from "./forum.rule.ts";
import type {
    CategoryChanges,
    ChannelChanges,
    FieldChanges,
    RoleChanges,
    WebhookChanges,
} from "../types/difference.types.ts";
import type {
    ConfigCategory,
    ConfigChannel,
    ConfigOnboarding,
    ConfigRole,
    ConfigWebhook,
} from "../types/preset.types.ts";
import type { StateCategory, StateChannel, StateOnboarding, StateRole, StateWebhook } from "../types/guild.types.ts";

export function isPresent<T>(v: T | null | undefined): v is T {
    return v !== undefined && v !== null;
}

export function flagBoolean(value: unknown): boolean {
    return value === true || value === "true";
}

export class FieldEdit<T extends object = FieldChanges> {
    readonly changes: Partial<T> = {};
    readonly prior: FieldChanges = {};

    field<K extends keyof T & string>(
        key: K,
        desired: T[K] | null | undefined,
        current: T[K],
        flag: string = key,
    ): void {
        if (isPresent(desired) && desired !== current) {
            this.changes[key] = desired;
            this.prior[flag] = current;
        }
    }

    nullable<K extends keyof T & string>(key: K, desired: T[K] | undefined, current: T[K], flag: string = key): void {
        if (desired !== undefined && desired !== current) {
            this.changes[key] = desired;
            this.prior[flag] = current ?? "null";
        }
    }

    get empty(): boolean {
        return Object.keys(this.changes).length === 0;
    }
}

export interface EditPlan {
    id: string;
    currentName: string;
}

export function noOpEditResult(plan: EditPlan) {
    return {
        result: { id: plan.id, name: plan.currentName, changed: [] as string[] },
        inverse: null,
        summary: `no-op on ${plan.currentName}`,
    };
}

function differs(desired: unknown, current: unknown): boolean {
    return isPresent(desired) && Boolean(desired) !== current;
}

export function roleDiff(desired: ConfigRole, current: StateRole): RoleChanges {
    const changes: RoleChanges = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    if (desired.color && desired.color.toLowerCase() !== current.color.toLowerCase()) {
        changes.color = desired.color;
    }
    if (differs(desired.hoist, current.hoist)) {
        changes.hoist = Boolean(desired.hoist);
    }
    if (differs(desired.mentionable, current.mentionable)) {
        changes.mentionable = Boolean(desired.mentionable);
    }
    if (isPresent(desired.perms) && encodePermissions(desired.perms).toString() !== current.permsBits) {
        changes.perms = desired.perms;
    }
    return changes;
}

function parentChange(
    current: StateChannel,
    desiredParentId: string | null | undefined,
    pendingParentRef: string | null | undefined,
): string | undefined {
    if (pendingParentRef) {
        return `pending:${pendingParentRef}`;
    }
    if (desiredParentId !== undefined && desiredParentId !== current.parentId) {
        return desiredParentId ?? "null";
    }
    return undefined;
}

export function channelDiff(
    desired: ConfigChannel,
    current: StateChannel,
    desiredParentId?: string | null,
    pendingParentRef?: string | null,
): ChannelChanges {
    const changes: ChannelChanges = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    const parent = parentChange(current, desiredParentId, pendingParentRef);
    if (parent !== undefined) {
        changes.parent = parent;
    }
    return Object.assign(changes, settingChanges(desired, current), forumDiff(desired, current));
}

function settingChanges(desired: ConfigChannel, current: StateChannel): ChannelChanges {
    const changes: ChannelChanges = {};
    if (isPresent(desired.topic) && desired.topic !== (current.topic ?? "")) {
        changes.topic = desired.topic;
    }
    if (isPresent(desired.slowmode) && desired.slowmode !== (current.slowmode ?? 0)) {
        changes.slowmode = desired.slowmode;
    }
    if (isPresent(desired.nsfw) && Boolean(desired.nsfw) !== Boolean(current.nsfw)) {
        changes.nsfw = Boolean(desired.nsfw);
    }
    return changes;
}

export function categoryDiff(desired: ConfigCategory, current: StateCategory): CategoryChanges {
    const changes: CategoryChanges = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    if (isPresent(desired.position) && desired.position !== current.position) {
        changes.position = desired.position;
    }
    return changes;
}

export function webhookDiff(
    desired: ConfigWebhook,
    current: StateWebhook,
    desiredChannelId?: string | null,
): WebhookChanges {
    const changes: WebhookChanges = {};
    if (desired.name && desired.name !== current.name) {
        changes.name = desired.name;
    }
    if (desiredChannelId && desiredChannelId !== current.channelId) {
        changes.channel = desiredChannelId;
    }
    return changes;
}

export function labelOf(map: Record<string, number>, value: number, fallback: string): string {
    return Object.entries(map).find(([, n]) => n === value)?.[0] ?? fallback;
}

export function sameOnboarding(desired: ConfigOnboarding, current: StateOnboarding | null): boolean {
    if (!current || desired.mode !== current.mode) {
        return false;
    }
    if ((desired.prompts?.length ?? 0) !== current.prompts.length) {
        return false;
    }
    const desiredDefaults = desired.defaultChannelIds ?? desired.defaultChannels ?? [];
    return desiredDefaults.length === current.defaultChannelIds.length;
}
