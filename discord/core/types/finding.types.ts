import type { GuildConfig } from "./preset.types.ts";

export type Severity = "critical" | "warning" | "info";

export interface Finding {
    severity: Severity;
    check: string;
    message: string;
    entityId?: string;
    entityName?: string;
    entityKind?: "role" | "channel" | "category" | "webhook" | "invite" | "guild";
}

export interface AuditReport {
    auditedAt: string;
    guildId: string;
    counts: { critical: number; warning: number; info: number; total: number };
    findings: Finding[];
    checks: string[];
}

export interface AuditOptions {
    config?: GuildConfig | undefined;
    botRoleNameHint?: string | undefined;
}
