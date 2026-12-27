import type { Finding, AuditReport, AuditOptions } from "../types/finding.types.ts";
import type { AuditState } from "../types/audit.types.ts";
import {
    detectDangerousEveryonePerms,
    detectRoleInflation,
    detectCategoryChildDivergence,
    detectBotHierarchy,
} from "../inspectors/audit.permission.inspector.ts";
import {
    detectStaleOverwrites,
    detectOrphanWebhooks,
    detectDuplicateWebhooks,
    detectSlugCollisions,
    detectMissingTopics,
    detectUnusedRoles,
} from "../inspectors/audit.structure.inspector.ts";
import {
    detectUnusedInvites,
    detectMissingAutomod,
    detectFeedChannelsWithoutWebhook,
    detectAnnouncementOpenToEveryone,
} from "../inspectors/audit.exposure.inspector.ts";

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

const SECTION_OF_CHECK = new Map<string, "webhooks" | "invites" | "automod">([
    ["orphan-webhooks", "webhooks"],
    ["duplicate-webhooks", "webhooks"],
    ["feed-channels-missing-webhook", "webhooks"],
    ["unused-invites", "invites"],
    ["missing-automod", "automod"],
]);

function checksOver(state: AuditState): string[] {
    return CHECK_NAMES.filter((name) => {
        const section = SECTION_OF_CHECK.get(name);
        return section === undefined || state[section] !== undefined;
    });
}

function countBySeverity(findings: Finding[]): AuditReport["counts"] {
    const counts = { critical: 0, warning: 0, info: 0, total: findings.length };
    for (const f of findings) {
        counts[f.severity]++;
    }
    return counts;
}

export function runAudit(state: AuditState, auditedAt: string, opts: AuditOptions = {}): AuditReport {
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
        auditedAt,
        guildId: state.guild.id,
        counts: countBySeverity(findings),
        findings,
        checks: checksOver(state),
    };
}
