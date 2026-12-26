import type { ChannelType } from "discord.js";
import type { Bridge } from "./bridge.types.ts";
import type { ConfigOnboarding, PermissionList, RefMap } from "./preset.types.ts";
import type { StateOnboarding, StateOverwrite } from "./guild.types.ts";
import type { FlagsOf, VerbApplyResult, VerbFlag, VerbModule } from "./verb.types.ts";

export interface FieldChanges {
    [field: string]: unknown;
}

export interface RoleChanges {
    name?: string;
    color?: string;
    hoist?: boolean;
    mentionable?: boolean;
    perms?: PermissionList;
}

export interface ForumChanges {
    tags?: unknown[];
    defaultReaction?: { id: string | null; name: string | null } | null;
    defaultSort?: number;
    defaultLayout?: number;
}

export interface ChannelChanges extends ForumChanges {
    name?: string;
    parent?: string;
    topic?: string;
    slowmode?: number;
    nsfw?: boolean;
    type?: string;
}

export interface ForumReactionEdit {
    id: string | null;
    name: string | null;
}

export interface ForumTagEdit {
    id?: string;
    name: string;
    emoji: ForumReactionEdit;
    moderated: boolean;
}

export type InPlaceChannelType = ChannelType.GuildText | ChannelType.GuildAnnouncement;

export interface ChannelEdit {
    name?: string;
    topic?: string;
    rateLimitPerUser?: number;
    nsfw?: boolean;
    position?: number;
    parent?: string | null;
    type?: InPlaceChannelType;
    availableTags?: ForumTagEdit[];
    defaultReactionEmoji?: ForumReactionEdit | null;
    defaultSortOrder?: number | null;
    defaultForumLayout?: number;
}

export interface RoleEdit {
    name?: string;
    color?: string;
    permissions?: string;
    hoist?: boolean;
    mentionable?: boolean;
}

export interface CategoryChanges {
    name?: string;
    position?: number;
}

export interface WebhookChanges {
    name?: string;
    channel?: string;
}

export interface Updated<C> {
    id: string;
    ref: string;
    name: string;
    changes: C;
}

export interface RoleCreate {
    ref: string;
    name: string;
    color: string | null;
    perms: PermissionList | null;
    hoist: boolean;
    mentionable: boolean;
    position: number | null;
}

export interface RolePosition {
    id: string;
    ref: string;
    name: string;
    newPosition: number;
    currentPosition: number;
}

export interface CategoryCreate {
    ref: string;
    name: string;
    position: number | null;
}

export interface ChannelCreate {
    ref: string;
    name: string;
    type: string;
    parentRef: string | null;
    topic: string | null;
    slowmode: number | null;
    nsfw: boolean;
    replacesId: string | null;
    formerRights?: StateOverwrite[];
}

export interface ChannelTarget {
    channel: string;
    channelId: string | null;
}

export interface PermissionSet {
    channel: string;
    channelId: string | null;
    role: string;
    roleId: string | null;
    targetType: "role";
    allowBits: string;
    denyBits: string;
    allowNames: PermissionList;
    denyNames: PermissionList;
    priorAllow: string | null;
    priorDeny: string | null;
}

export interface MessageSend {
    channel: string;
    channelId: string | null;
    content: string | null;
    embed: unknown;
    components: unknown;
    idempotencyKey: string;
}

export interface NamedEntity {
    id: string;
    name: string;
}

export interface ChannelDelete extends NamedEntity {
    hasMessages: boolean;
    reason?: string;
    replacedBy?: string;
}

export interface CategoryDelete extends NamedEntity {
    children: NamedEntity[];
    reason?: string;
}

export interface RoleDelete extends NamedEntity {
    reason?: string;
}

export interface WebhookCreate {
    ref: string;
    channel: string;
    channelId: string | null;
    name: string;
}

export interface ImageChange {
    path: string;
}

export interface GuildChanges {
    name?: string;
    description?: string;
    verification?: string;
    filter?: string;
    notifications?: string;
}

export interface GuildDiff {
    changes: Partial<GuildChanges>;
    prior: FieldChanges;
    icon: ImageChange | null;
    banner: ImageChange | null;
    splash: ImageChange | null;
}

export interface OnboardingDiff {
    payload: ConfigOnboarding;
    priorConfig: StateOnboarding | null;
}

export interface OrphanLists {
    channels: NamedEntity[];
    categories: (NamedEntity & { children: NamedEntity[] })[];
    roles: NamedEntity[];
    webhooks: (NamedEntity & { channelId: string })[];
}

export interface Diff {
    roles: { create: RoleCreate[]; update: Updated<RoleChanges>[]; position: RolePosition[] };
    categories: { create: CategoryCreate[]; update: Updated<CategoryChanges>[] };
    channels: { create: ChannelCreate[]; update: Updated<ChannelChanges>[] };
    permissions: { set: PermissionSet[] };
    guild: GuildDiff | null;
    onboarding: OnboardingDiff | null;
    messages: { send: MessageSend[]; skipped: MessageSend[] };
    delete: { channels: ChannelDelete[]; categories: CategoryDelete[]; roles: RoleDelete[] };
    webhooks: { create: WebhookCreate[]; update: Updated<WebhookChanges>[] };
    orphans: OrphanLists;
}

export interface AppliedOp {
    label: string;
    verb: string;
    result?: unknown;
    skipped?: boolean;
    summary: string;
}

export interface FailedOp {
    label: string;
    verb: string;
    message: string;
}

export type VerbRun = <Fs extends readonly VerbFlag[], P, R>(
    label: string,
    verb: VerbModule<Fs, P, R>,
    flags: FlagsOf<Fs>,
) => Promise<VerbApplyResult<R> | null>;

export interface ExecutorContext {
    bridge: Bridge;
    diff: Diff;
    refMap: RefMap;
    ops: AppliedOp[];
    errors: FailedOp[];
    run: VerbRun;
}
