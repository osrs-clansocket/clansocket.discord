import type { Finding, Severity } from "../types/finding.types.ts";
import type { AuditCategory, AuditChannel, AuditRole, AuditState, CaptureOverwrite } from "../types/audit.types.ts";
import type { GuildConfig } from "../types/preset.types.ts";
import { isKnownModRole, isBotMetaRole, isOwnerRole, maxNonManagedPosition } from "../rules/role.rule.ts";
import { collectCategoryHintMap } from "../resolvers/hint.resolver.ts";
import { findById } from "../resolvers/reference.resolver.ts";

const DANGEROUS = [
    "Administrator",
    "ManageGuild",
    "ManageRoles",
    "ManageChannels",
    "ManageWebhooks",
    "ManageMessages",
    "BanMembers",
    "KickMembers",
    "MentionEveryone",
];
const MGMT_WARN = [
    "ManageRoles",
    "ManageChannels",
    "ManageWebhooks",
    "ManageMessages",
    "ModerateMembers",
    "ManageThreads",
];
const MGMT_CRIT = ["Administrator", "ManageGuild", "BanMembers", "KickMembers"];
const VIEW = "ViewChannel";

function everyoneOverwrite(entity: AuditCategory, everyoneId: string): CaptureOverwrite | undefined {
    return entity.overwrites.find((o) => o.targetId === everyoneId);
}

function dangerousOverwrites(ch: AuditChannel | AuditCategory, allowedNames: string[]): Finding[] {
    return allowedNames
        .filter((p) => DANGEROUS.includes(p))
        .map((p) => ({
            severity: "critical",
            check: "dangerous-everyone-overwrite",
            message: `@everyone has ${p} allowed on ${ch.name}`,
            entityId: ch.id,
            entityName: ch.name,
            entityKind: "parentId" in ch ? "channel" : "category",
        }));
}

export function detectDangerousEveryonePerms(state: AuditState): Finding[] {
    const everyoneId = state.guild.id;
    const findings = [...state.channels, ...state.categories].flatMap((ch) =>
        ch.overwrites.filter((o) => o.targetId === everyoneId).flatMap((o) => dangerousOverwrites(ch, o.allow.names)),
    );
    const everyoneRole = findById(state.roles, everyoneId);
    for (const p of everyoneRole?.permissions.names ?? []) {
        if (DANGEROUS.includes(p)) {
            findings.push({
                severity: "critical",
                check: "dangerous-everyone-base-perm",
                message: `@everyone has ${p} in guild-wide BASE permissions`,
                entityId: everyoneId,
                entityName: "@everyone",
                entityKind: "role",
            });
        }
    }
    return findings;
}

function inflationSeverity(p: string): Severity | null {
    if (MGMT_CRIT.includes(p)) {
        return "critical";
    }
    return MGMT_WARN.includes(p) ? "warning" : null;
}

function inflationOf(r: AuditRole, p: string): Finding | null {
    const severity = inflationSeverity(p);
    if (severity === null) {
        return null;
    }
    const detail = severity === "critical" ? " (non-mod / non-bot-meta / non-owner)" : "";
    return {
        severity,
        check: "role-inflation",
        message: `role "${r.name}" has ${p} in base permissions${detail}`,
        entityId: r.id,
        entityName: r.name,
        entityKind: "role",
    };
}

function isExemptRole(r: AuditRole, guildName: string, maxPos: number): boolean {
    return (
        r.managed ||
        r.name === "@everyone" ||
        isKnownModRole(r.name) ||
        isBotMetaRole(r.name) ||
        isOwnerRole(r, guildName, maxPos)
    );
}

export function detectRoleInflation(state: AuditState): Finding[] {
    const maxPos = maxNonManagedPosition(state.roles);
    return state.roles
        .filter((r) => !isExemptRole(r, state.guild.name, maxPos))
        .flatMap((r) => r.permissions.names.map((p) => inflationOf(r, p)))
        .filter((f): f is Finding => f !== null);
}

function divergence(cat: AuditCategory, child: AuditChannel, catAllows: boolean): Finding {
    const [catVerb, childVerb] = catAllows ? ["allows", "denies"] : ["denies", "allows"];
    return {
        severity: "warning",
        check: "cat-child-view-divergence",
        message: `@everyone ViewChannel: cat "${cat.name}" ${catVerb} but child "${child.name}" ${childVerb} (mark cat intentionallyDivergent to mute)`,
        entityId: child.id,
        entityName: child.name,
        entityKind: "channel",
    };
}

function childDivergences(cat: AuditCategory, catEv: CaptureOverwrite, state: AuditState): Finding[] {
    const catAllows = catEv.allow.names.includes(VIEW);
    const catDenies = catEv.deny.names.includes(VIEW);
    return state.channels
        .filter((c) => c.parentId === cat.id)
        .flatMap((child) => {
            const childEv = everyoneOverwrite(child, state.guild.id);
            if (!childEv) {
                return [];
            }
            const found: Finding[] = [];
            if (catAllows && childEv.deny.names.includes(VIEW)) {
                found.push(divergence(cat, child, true));
            }
            if (catDenies && childEv.allow.names.includes(VIEW)) {
                found.push(divergence(cat, child, false));
            }
            return found;
        });
}

export function detectCategoryChildDivergence(state: AuditState, config: GuildConfig | undefined): Finding[] {
    const catHints = collectCategoryHintMap(config);
    return state.categories.flatMap((cat) => {
        const catEv = catHints.get(cat.id)?.intentionallyDivergent ? undefined : everyoneOverwrite(cat, state.guild.id);
        return catEv ? childDivergences(cat, catEv, state) : [];
    });
}

export function detectBotHierarchy(state: AuditState, botRoleNameHint?: string): Finding[] {
    const botRole = botRoleNameHint ? state.roles.find((r) => r.name === botRoleNameHint) : undefined;
    if (!botRole) {
        return [];
    }
    const maxPos = maxNonManagedPosition(state.roles);
    if (botRole.position >= maxPos) {
        return [];
    }
    return [
        {
            severity: "warning",
            check: "bot-hierarchy",
            message: `bot role "${botRoleNameHint}" position ${botRole.position} is below highest non-managed role (${maxPos}). Bot cannot manage roles at or above position ${botRole.position}. Hoist higher if you need role:* operations.`,
            entityId: botRole.id,
            entityName: botRole.name,
            entityKind: "role",
        },
    ];
}
