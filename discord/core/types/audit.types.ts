import type { APIEmbed, MessageCreateOptions } from "discord.js";

export interface AuditPayload {
    content?: string;
    embeds?: APIEmbed[];
    components?: NonNullable<MessageCreateOptions["components"]>;
}

export interface DecodedPerms {
    bits: string;
    names: string[];
}

export interface CaptureOverwrite {
    targetId: string;
    targetType: "role" | "member";
    allow: DecodedPerms;
    deny: DecodedPerms;
}

export interface AuditRole {
    id: string;
    name: string;
    position: number;
    managed: boolean;
    permissions: DecodedPerms;
}

export interface AuditCategory {
    id: string;
    name: string;
    type: string;
    overwrites: CaptureOverwrite[];
}

export interface AuditChannel extends AuditCategory {
    parentId: string | null;
    topic: string | null;
}

export interface AuditWebhook {
    id: string;
    name: string;
    type: number;
    channelId: string | null;
}

export interface AuditInvite {
    code: string;
    uses: number;
}

export interface AuditAutomodRule {
    triggerType: number;
}

export interface AuditState {
    guild: { id: string; name: string };
    roles: AuditRole[];
    categories: AuditCategory[];
    channels: AuditChannel[];
    webhooks?: AuditWebhook[] | undefined;
    invites?: AuditInvite[] | undefined;
    automod?: AuditAutomodRule[] | undefined;
}
