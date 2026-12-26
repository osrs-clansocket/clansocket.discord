export interface ExtractOptions {
    sections?: string[] | undefined;
    maskSecrets?: boolean | undefined;
    maxBans?: number | undefined;
    maxAuditEntries?: number | undefined;
    maxMembers?: number | undefined;
}

export interface ForumTag {
    id?: string | undefined;
    name: string;
    emoji?: ForumReaction | null | undefined;
    moderated?: boolean | undefined;
}

export interface ForumReaction {
    id?: string | null | undefined;
    name?: string | null | undefined;
}

export interface StateOverwrite {
    targetId: string;
    targetType: "role" | "member";
    allowBits: string;
    denyBits: string;
}

export interface StateRole {
    id: string;
    name: string;
    color: string;
    permsBits: string;
    hoist: boolean;
    mentionable: boolean;
    position: number;
    managed: boolean;
}

export interface StateCategory {
    id: string;
    name: string;
    position: number;
    overwrites: StateOverwrite[];
}

export interface StateChannel {
    id: string;
    name: string;
    type: string;
    parentId: string | null;
    position: number;
    topic: string | null;
    slowmode: number | null;
    nsfw: boolean;
    availableTags?: ForumTag[] | null | undefined;
    defaultReactionEmoji?: ForumReaction | null | undefined;
    defaultSortOrder?: number | null | undefined;
    defaultForumLayout?: number | null | undefined;
    overwrites: StateOverwrite[];
}

export interface StateWebhook {
    id: string;
    name: string;
    channelId: string;
}

export interface StatePromptOption {
    id: string;
    title: string;
    description: string | null;
    emoji: string | null;
    channelIds: string[];
    roleIds: string[];
}

export type StatePrompt = {
    id: string;
    title: string;
    type: number;
    singleSelect: boolean;
    required: boolean;
    inOnboarding: boolean;
    options: StatePromptOption[];
};

export interface StateOnboarding {
    enabled: boolean;
    mode: number | null;
    prompts: StatePrompt[];
    defaultChannelIds: string[];
}

export interface StateGuild {
    id: string;
    name: string;
    description: string | null;
    verification: number;
    filter: number;
    notifications: number;
    iconUrl: string | null;
    bannerUrl: string | null;
    splashUrl: string | null;
}

export interface NamedRow {
    id: string;
    name: string;
}

export interface ParentedRow extends NamedRow {
    parentId: string | null;
}

export interface HookRow extends NamedRow {
    channelId: string;
}

export interface LookupState {
    roles: NamedRow[];
    categories: NamedRow[];
    channels: ParentedRow[];
}

export interface RefState extends LookupState {
    guild: { id: string };
    webhooks?: HookRow[] | undefined;
}

export interface OrphanState extends LookupState {
    guild: { id: string };
    roles: (NamedRow & { managed: boolean; position: number })[];
    webhooks?: HookRow[] | undefined;
}

export interface GuildState {
    guild: StateGuild;
    roles: StateRole[];
    categories: StateCategory[];
    channels: StateChannel[];
    webhooks: StateWebhook[];
    onboarding: StateOnboarding | null;
}
