import type { Finding } from "../types/audit-findings-types.ts";
import { slugify, findChannelById } from "./audit-helpers.ts";

export function detectStaleOverwrites(state: any): Finding[] {
    const findings: Finding[] = [];
    const liveIds = new Set<string>([
        state.guild.id,
        ...state.roles.map((r: any) => r.id),
        ...state.channels.map((c: any) => c.id),
        ...state.categories.map((c: any) => c.id),
    ]);
    for (const ch of [...state.channels, ...state.categories]) {
        for (const o of ch.overwrites ?? []) {
            if (o.targetType === "role" && !liveIds.has(o.targetId)) {
                findings.push({
                    severity: "warning",
                    check: "stale-overwrite",
                    message: `stale role overwrite on ${ch.name}: targetId ${o.targetId} no longer exists`,
                    entityId: ch.id,
                    entityName: ch.name,
                });
            }
        }
    }
    return findings;
}

export function detectOrphanWebhooks(state: any): Finding[] {
    const findings: Finding[] = [];
    for (const w of state.webhooks ?? []) {
        if (w.type !== 1) continue;
        if (!findChannelById(state.channels, w.channelId)) {
            findings.push({
                severity: "warning",
                check: "orphan-webhook",
                message: `orphan webhook "${w.name}" (${w.id}) → deleted channel ${w.channelId}`,
                entityId: w.id,
                entityName: w.name,
                entityKind: "webhook",
            });
        }
    }
    return findings;
}

export function detectDuplicateWebhooks(state: any): Finding[] {
    const findings: Finding[] = [];
    const byKey = new Map<string, string[]>();
    for (const w of state.webhooks ?? []) {
        const key = `${w.channelId}::${w.name}`;
        const existing = byKey.get(key) ?? [];
        existing.push(w.id);
        byKey.set(key, existing);
    }
    for (const [key, ids] of byKey.entries()) {
        if (ids.length > 1) {
            findings.push({
                severity: "warning",
                check: "duplicate-webhook",
                message: `duplicate webhook in same channel: ${key} (${ids.length} webhooks, ids: ${ids.join(",")})`,
                entityKind: "webhook",
            });
        }
    }
    return findings;
}

function detectSlugCollisionsInKind(entities: any[], kind: string): Finding[] {
    const findings: Finding[] = [];
    const byslug = new Map<string, string[]>();
    for (const e of entities) {
        if (e.managed) continue;
        if (e.name === "@everyone") continue;
        const s = slugify(e.name);
        if (!s) continue;
        const existing = byslug.get(s) ?? [];
        existing.push(e.name);
        byslug.set(s, existing);
    }
    for (const [slug, names] of byslug.entries()) {
        if (names.length > 1) {
            findings.push({
                severity: "warning",
                check: "slug-collision",
                message: `${kind} slug collision "${slug}": ${names.join(" | ")}`,
            });
        }
    }
    return findings;
}

export function detectSlugCollisions(state: any): Finding[] {
    return [
        ...detectSlugCollisionsInKind(state.roles, "role"),
        ...detectSlugCollisionsInKind(state.channels, "channel"),
        ...detectSlugCollisionsInKind(state.categories, "category"),
    ];
}

export function detectMissingTopics(state: any): Finding[] {
    const skip: string[] = [];
    for (const c of state.channels) {
        if (c.type === "voice" || c.type === "stage" || c.type === "category") continue;
        if (!c.topic) skip.push(c.name);
    }
    if (skip.length === 0) return [];
    const sample = skip.slice(0, 15).join(", ");
    const suffix = skip.length > 15 ? ` ... +${skip.length - 15} more` : "";
    return [
        {
            severity: "info",
            check: "missing-topic",
            message: `channels missing topic (${skip.length}): ${sample}${suffix}`,
        },
    ];
}

export function detectUnusedRoles(state: any): Finding[] {
    const overwriteRoleIds = new Set<string>();
    for (const ch of [...state.channels, ...state.categories]) {
        for (const o of ch.overwrites ?? []) {
            if (o.targetType === "role") overwriteRoleIds.add(o.targetId);
        }
    }
    const unused: string[] = [];
    for (const r of state.roles) {
        if (r.managed) continue;
        if (r.name === "@everyone") continue;
        if (overwriteRoleIds.has(r.id)) continue;
        if (r.permissions.bits !== "0") continue;
        unused.push(r.name);
    }
    if (unused.length === 0) return [];
    const sample = unused.slice(0, 20).join(", ");
    const suffix = unused.length > 20 ? ` ... +${unused.length - 20} more` : "";
    return [
        {
            severity: "info",
            check: "unused-role",
            message: `roles with no overwrites AND no base perms (${unused.length}): ${sample}${suffix}`,
        },
    ];
}
