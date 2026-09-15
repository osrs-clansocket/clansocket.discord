export type Mode = "preset" | "patch" | "legacy";

export interface RefMap {
    roles: Record<string, string>;
    categories: Record<string, string>;
    channels: Record<string, string>;
    webhooks: Record<string, string>;
}

export interface Policy {
    orphanRoles: "keep" | "delete";
    orphanChannels: "keep" | "delete";
    orphanCategories: "keep" | "delete";
    orphanWebhooks: "keep" | "delete";
}

export interface Orphan {
    id: string;
    name: string;
    kind: "role" | "channel" | "category" | "webhook";
}

export interface PatchEntryMarker {
    _new?: boolean;
}

export interface ExtractOptions {
    sections?: string[];
    maskSecrets?: boolean;
    maxBans?: number;
    maxAuditEntries?: number;
    maxMembers?: number;
}

export type EmbedTone = "default" | "info" | "success" | "warning" | "error";

export interface BrandColors {
    default?: number;
    info?: number;
    success?: number;
    warning?: number;
    error?: number;
}

export interface BrandFooter {
    text: string;
    iconUrl?: string;
}

export interface BrandAuthor {
    name: string;
    iconUrl?: string;
    url?: string;
}

export interface BrandConfig {
    name?: string;
    colors?: BrandColors;
    footer?: BrandFooter;
    author?: BrandAuthor;
    thumbnailUrl?: string;
}
