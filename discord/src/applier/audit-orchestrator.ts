import type { Finding, AuditReport, AuditOptions } from "../types/audit-findings-types.ts";
import {
    detectDangerousEveryonePerms,
    detectRoleInflation,
    detectCategoryChildDivergence,
    detectBotHierarchy,
} from "./audit-detectors-perms.ts";
import {
    detectStaleOverwrites,
    detectOrphanWebhooks,
    detectDuplicateWebhooks,
    detectSlugCollisions,
    detectMissingTopics,
    detectUnusedRoles,
} from "./audit-detectors-structure.ts";
import {
    detectUnusedInvites,
    detectMissingAutomod,
    detectFeedChannelsWithoutWebhook,
    detectAnnouncementOpenToEveryone,
} from "./audit-detectors-extras.ts";

const CHECK_NAMES = [
    "dangerous-everyone-perms",
    "role-inflation",
    "cat-child-view-divergence",
    "bot-hierarchy",
    "stale-overwrites",
    "orphan-webhooks",
    "duplicate-webhooks",
    "slug-collisions (kind-scoped)",
    "missing-topics",
    "unused-roles",
    "unused-invites",
    "missing-automod",
    "feed-channels-missing-webhook",
    "announcement-open-posting",
];

function countBySeverity(findings: Finding[]): { critical: number; warning: number; info: number; total: number } {
    let critical = 0;
    let warning = 0;
    let info = 0;
    for (const f of findings) {
        if (f.severity === "critical") critical++;
        else if (f.severity === "warning") warning++;
        else info++;
    }
    return { critical, warning, info, total: findings.length };
}

export function runAudit(state: any, opts: AuditOptions = {}): AuditReport {
    const findings: Finding[] = [
        ...detectDangerousEveryonePerms(state),
        ...detectRoleInflation(state),
        ...detectCategoryChildDivergence(state, opts.config),
        ...detectBotHierarchy(state, opts.botRoleNameHint),
        ...detectStaleOverwrites(state),
        ...detectOrphanWebhooks(state),
        ...detectDuplicateWebhooks(state),
        ...detectSlugCollisions(state),
        ...detectMissingTopics(state),
        ...detectUnusedRoles(state),
        ...detectUnusedInvites(state),
        ...detectMissingAutomod(state),
        ...detectFeedChannelsWithoutWebhook(state, opts.config),
        ...detectAnnouncementOpenToEveryone(state),
    ];
    return {
        auditedAt: new Date().toISOString(),
        guildId: state.guild.id,
        counts: countBySeverity(findings),
        findings,
        checks: CHECK_NAMES,
    };
}
