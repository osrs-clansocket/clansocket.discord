import type { VALID_MODES } from "../constants/preset.constants.ts";
import type { POLICY_KEYS, POLICY_VALUES } from "../constants/orphan.constants.ts";
import type { ForumReaction, ForumTag } from "./guild.types.ts";

export type Mode = (typeof VALID_MODES)[number];

export interface RefMap {
    roles: Record<string, string>;
    categories: Record<string, string>;
    channels: Record<string, string>;
    webhooks: Record<string, string>;
}

export type Policy = Record<(typeof POLICY_KEYS)[number], (typeof POLICY_VALUES)[number]>;

export interface Orphan {
    id: string;
    name: string;
    kind: "role" | "channel" | "category" | "webhook";
}

export interface PatchEntryMarker {
    _new?: boolean;
}

export type PermissionList = string | string[];

export interface ConfigEntity {
    id?: string | undefined;
    ref: string;
    name: string;
    _external?: boolean | undefined;
}

export interface ConfigRole extends ConfigEntity {
    color?: string | undefined;
    perms?: PermissionList | undefined;
    hoist?: boolean | string | undefined;
    mentionable?: boolean | string | undefined;
    position?: number | undefined;
}

export interface ConfigChannel extends ConfigEntity {
    type?: string | undefined;
    topic?: string | undefined;
    slowmode?: number | undefined;
    nsfw?: boolean | undefined;
    position?: number | undefined;
    tags?: ForumTag[] | undefined;
    defaultReaction?: ForumReaction | null | undefined;
    defaultSort?: string | number | undefined;
    defaultLayout?: string | number | undefined;
    webhookExpected?: boolean | undefined;
}

export interface ConfigCategory extends ConfigEntity {
    position?: number | undefined;
    channels?: ConfigChannel[] | undefined;
    intentionallyDivergent?: boolean | undefined;
}

export interface ConfigPermission {
    channel: string;
    role: string;
    allow?: PermissionList | undefined;
    deny?: PermissionList | undefined;
}

export interface ConfigMessage {
    channel: string;
    content?: string | undefined;
    embed?: unknown;
    components?: unknown;
    idempotencyKey: string;
}

export interface ConfigWebhook extends ConfigEntity {
    channel: string;
}

export interface ConfigGuild {
    name?: string | undefined;
    description?: string | undefined;
    verification?: string | undefined;
    filter?: string | undefined;
    notifications?: string | undefined;
    icon?: string | undefined;
    banner?: string | undefined;
    splash?: string | undefined;
}

export interface ConfigPromptOption {
    title?: string | undefined;
    channels?: string[] | undefined;
    channelIds?: string[] | undefined;
    roles?: string[] | undefined;
    roleIds?: string[] | undefined;
    [key: string]: unknown;
}

export interface ConfigPrompt {
    title?: string | undefined;
    options?: ConfigPromptOption[] | undefined;
    [key: string]: unknown;
}

export interface ConfigOnboarding {
    mode?: number | string | null | undefined;
    enabled?: boolean | undefined;
    prompts?: ConfigPrompt[] | undefined;
    defaultChannels?: string[] | undefined;
    defaultChannelIds?: string[] | undefined;
}

export interface ConfigDelete {
    channels?: string[] | undefined;
    categories?: string[] | undefined;
    roles?: string[] | undefined;
}

export interface GuildConfig {
    mode?: string | undefined;
    policy?: Partial<Policy> | undefined;
    brand?: unknown;
    guild?: ConfigGuild | undefined;
    roles?: ConfigRole[] | undefined;
    categories?: ConfigCategory[] | undefined;
    rootChannels?: ConfigChannel[] | undefined;
    permissions?: ConfigPermission[] | undefined;
    messages?: ConfigMessage[] | undefined;
    webhooks?: ConfigWebhook[] | undefined;
    delete?: ConfigDelete | undefined;
    onboarding?: ConfigOnboarding | undefined;
}
