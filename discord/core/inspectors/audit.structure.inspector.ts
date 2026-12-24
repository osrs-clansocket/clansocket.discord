import type { Finding } from "../types/finding.types.ts";
import type { AuditState } from "../types/audit.types.ts";
import { findById } from "../resolvers/reference.resolver.ts";
import { slugBody as slugify } from "../formatters/slug.formatter.ts";
import { sampled } from "../formatters/finding.formatter.ts";

const INCOMING_WEBHOOK = 1;
const TOPIC_SAMPLE = 15;
const ROLE_SAMPLE = 20;
const TOPICLESS_TYPES = new Set(["voice", "stage", "category"]);

interface Named {
    name: string;
    managed?: boolean;
}

function overwrittenEntities(state: AuditState) {
    return [...state.channels, ...state.categories];
}

export function detectStaleOverwrites(state: AuditState): Finding[] {
    const liveIds = new Set<string>([
        state.guild.id,
        ...state.roles.map((r) => r.id),
        ...state.channels.map((c) => c.id),
        ...state.categories.map((c) => c.id),
    ]);
    return overwrittenEntities(state).flatMap((ch) =>
        ch.overwrites
            .filter((o) => o.targetType === "role" && !liveIds.has(o.targetId))
            .map((o): Finding => ({
                severity: "warning",
                check: "stale-overwrite",
                message: `stale role overwrite on ${ch.name}: targetId ${o.targetId} no longer exists`,
                entityId: ch.id,
                entityName: ch.name,
            })),
    );
}

export function detectOrphanWebhooks(state: AuditState): Finding[] {
    return (state.webhooks ?? [])
        .filter((w) => w.type === INCOMING_WEBHOOK && !findById(state.channels, w.channelId))
        .map((w) => ({
            severity: "warning",
            check: "orphan-webhook",
            message: `orphan webhook "${w.name}" (${w.id}) → deleted channel ${w.channelId}`,
            entityId: w.id,
            entityName: w.name,
            entityKind: "webhook",
        }));
}

function grouped<T>(
    items: T[],
    keyOf: (item: T) => string | null,
    valueOf: (item: T) => string,
): Map<string, string[]> {
    const groups = new Map<string, string[]>();
    for (const item of items) {
        const key = keyOf(item);
        if (key) {
            groups.set(key, [...(groups.get(key) ?? []), valueOf(item)]);
        }
    }
    return groups;
}

export function detectDuplicateWebhooks(state: AuditState): Finding[] {
    const byKey = grouped(
        state.webhooks ?? [],
        (w) => `${w.channelId}::${w.name}`,
        (w) => w.id,
    );
    return [...byKey.entries()]
        .filter(([, ids]) => ids.length > 1)
        .map(([key, ids]) => ({
            severity: "warning",
            check: "duplicate-webhook",
            message: `duplicate webhook in same channel: ${key} (${ids.length} webhooks, ids: ${ids.join(",")})`,
            entityKind: "webhook",
        }));
}

function detectSlugCollisionsInKind(entities: Named[], kind: string): Finding[] {
    const bySlug = grouped(
        entities.filter((e) => !e.managed && e.name !== "@everyone"),
        (e) => slugify(e.name) || null,
        (e) => e.name,
    );
    return [...bySlug.entries()]
        .filter(([, names]) => names.length > 1)
        .map(([slug, names]) => ({
            severity: "warning",
            check: "slug-collision",
            message: `${kind} slug collision "${slug}": ${names.join(" | ")}`,
        }));
}

export function detectSlugCollisions(state: AuditState): Finding[] {
    return [
        ...detectSlugCollisionsInKind(state.roles, "role"),
        ...detectSlugCollisionsInKind(state.channels, "channel"),
        ...detectSlugCollisionsInKind(state.categories, "category"),
    ];
}

export function detectMissingTopics(state: AuditState): Finding[] {
    const missing = state.channels.filter((c) => !TOPICLESS_TYPES.has(c.type) && !c.topic).map((c) => c.name);
    if (missing.length === 0) {
        return [];
    }
    return [
        {
            severity: "info",
            check: "missing-topic",
            message: `channels missing topic (${missing.length}): ${sampled(missing, TOPIC_SAMPLE)}`,
        },
    ];
}

export function detectUnusedRoles(state: AuditState): Finding[] {
    const overwriteRoleIds = new Set(
        overwrittenEntities(state).flatMap((ch) =>
            ch.overwrites.filter((o) => o.targetType === "role").map((o) => o.targetId),
        ),
    );
    const unused = state.roles
        .filter(
            (r) => !r.managed && r.name !== "@everyone" && !overwriteRoleIds.has(r.id) && r.permissions.bits === "0",
        )
        .map((r) => r.name);
    if (unused.length === 0) {
        return [];
    }
    return [
        {
            severity: "info",
            check: "unused-role",
            message: `roles with no overwrites AND no base perms (${unused.length}): ${sampled(unused, ROLE_SAMPLE)}`,
        },
    ];
}
