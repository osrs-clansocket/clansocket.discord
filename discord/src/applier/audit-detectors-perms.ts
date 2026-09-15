import type { Finding } from "../types/audit-findings-types.ts";
import {
    isKnownModRole,
    isBotMetaRole,
    isOwnerRole,
    maxNonManagedPosition,
    collectCategoryHintMap,
} from "./audit-helpers.ts";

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

function pushDangerousOverwrite(ch: any, allowedNames: string[], everyoneId: string, findings: Finding[]): void {
    for (const p of allowedNames) {
        if (!DANGEROUS.includes(p)) continue;
        findings.push({
            severity: "critical",
            check: "dangerous-everyone-overwrite",
            message: `@everyone has ${p} allowed on ${ch.name}`,
            entityId: ch.id,
            entityName: ch.name,
            entityKind: ch.parentId === undefined ? "category" : "channel",
        });
    }
}

export function detectDangerousEveryonePerms(state: any): Finding[] {
    const findings: Finding[] = [];
    const everyoneId = state.guild.id;
    for (const ch of [...state.channels, ...state.categories]) {
        for (const o of ch.overwrites ?? []) {
            if (o.targetId !== everyoneId) continue;
            pushDangerousOverwrite(ch, o.allow.names, everyoneId, findings);
        }
    }
    const everyoneRole = state.roles.find((r: any) => r.id === everyoneId);
    if (everyoneRole) {
        for (const p of everyoneRole.permissions.names) {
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
    }
    return findings;
}

export function detectRoleInflation(state: any): Finding[] {
    const findings: Finding[] = [];
    const maxPos = maxNonManagedPosition(state.roles);
    for (const r of state.roles) {
        if (r.managed) continue;
        if (r.name === "@everyone") continue;
        if (isKnownModRole(r.name)) continue;
        if (isBotMetaRole(r.name)) continue;
        if (isOwnerRole(r, state.guild.name, maxPos)) continue;
        for (const p of r.permissions.names) {
            if (MGMT_CRIT.includes(p)) {
                findings.push({
                    severity: "critical",
                    check: "role-inflation",
                    message: `role "${r.name}" has ${p} in base permissions (non-mod / non-bot-meta / non-owner)`,
                    entityId: r.id,
                    entityName: r.name,
                    entityKind: "role",
                });
            } else if (MGMT_WARN.includes(p)) {
                findings.push({
                    severity: "warning",
                    check: "role-inflation",
                    message: `role "${r.name}" has ${p} in base permissions`,
                    entityId: r.id,
                    entityName: r.name,
                    entityKind: "role",
                });
            }
        }
    }
    return findings;
}

export function detectCategoryChildDivergence(state: any, config: any): Finding[] {
    const findings: Finding[] = [];
    const everyoneId = state.guild.id;
    const catHints = collectCategoryHintMap(config);
    for (const cat of state.categories) {
        const hint = catHints.get(cat.id);
        if (hint?.intentionallyDivergent) continue;
        const catEv = cat.overwrites?.find((o: any) => o.targetId === everyoneId);
        if (!catEv) continue;
        const catAllows = catEv.allow.names.includes("ViewChannel");
        const catDenies = catEv.deny.names.includes("ViewChannel");
        for (const child of state.channels.filter((c: any) => c.parentId === cat.id)) {
            const childEv = child.overwrites?.find((o: any) => o.targetId === everyoneId);
            if (!childEv) continue;
            const childAllows = childEv.allow.names.includes("ViewChannel");
            const childDenies = childEv.deny.names.includes("ViewChannel");
            if (catAllows && childDenies) {
                findings.push({
                    severity: "warning",
                    check: "cat-child-view-divergence",
                    message: `@everyone ViewChannel: cat "${cat.name}" allows but child "${child.name}" denies (mark cat intentionallyDivergent to mute)`,
                    entityId: child.id,
                    entityName: child.name,
                    entityKind: "channel",
                });
            }
            if (catDenies && childAllows) {
                findings.push({
                    severity: "warning",
                    check: "cat-child-view-divergence",
                    message: `@everyone ViewChannel: cat "${cat.name}" denies but child "${child.name}" allows (mark cat intentionallyDivergent to mute)`,
                    entityId: child.id,
                    entityName: child.name,
                    entityKind: "channel",
                });
            }
        }
    }
    return findings;
}

export function detectBotHierarchy(state: any, botRoleNameHint?: string): Finding[] {
    const findings: Finding[] = [];
    if (!botRoleNameHint) return findings;
    const botRole = state.roles.find((r: any) => r.name === botRoleNameHint);
    if (!botRole) return findings;
    const maxPos = maxNonManagedPosition(state.roles);
    if (botRole.position < maxPos) {
        findings.push({
            severity: "warning",
            check: "bot-hierarchy",
            message: `bot role "${botRoleNameHint}" position ${botRole.position} is below highest non-managed role (${maxPos}). Bot cannot manage roles at or above position ${botRole.position}. Hoist higher if you need role:* operations.`,
            entityId: botRole.id,
            entityName: botRole.name,
            entityKind: "role",
        });
    }
    return findings;
}
