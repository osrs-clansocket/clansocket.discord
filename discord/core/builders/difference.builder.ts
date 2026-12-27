import { buildRefMap } from "./reference.builder.ts";
import { computeGuildDiff } from "./difference.guild.builder.ts";
import { computeRolesDiff } from "./difference.role.builder.ts";
import { computeCategoriesDiff, computeRootChannelsDiff } from "./difference.channel.builder.ts";
import { computePermissionsDiff } from "./difference.permission.builder.ts";
import { computeOnboardingDiff } from "./difference.onboarding.builder.ts";
import { computeMessagesDiff } from "./difference.message.builder.ts";
import { computeWebhooksDiff } from "./difference.webhook.builder.ts";
import { computeDeleteDiff, unlisted } from "./difference.removal.builder.ts";
import { detectOrphans, mergePolicy } from "../inspectors/orphan.inspector.ts";
import type { Diff, OrphanLists } from "../types/difference.types.ts";
import type { GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

function mergeOrphansIntoDelete(orphans: OrphanLists, diff: Diff): void {
    const { channels, categories, roles, webhooks } = diff.delete;
    for (const { id, name } of unlisted(orphans.channels, channels)) {
        channels.push({ id, name, reason: "orphan" });
    }
    for (const { id, name } of unlisted(orphans.categories, categories)) {
        categories.push({ id, name, children: [], reason: "orphan" });
    }
    for (const { id, name } of unlisted(orphans.roles, roles)) {
        roles.push({ id, name, reason: "orphan" });
    }
    for (const { id, name } of orphans.webhooks) {
        webhooks.push({ id, name });
    }
}

function emptyDiff(config: GuildConfig, state: GuildState): Diff {
    return {
        roles: { create: [], update: [], position: [] },
        categories: { create: [], update: [] },
        channels: { create: [], update: [] },
        permissions: { set: [] },
        guild: computeGuildDiff(config, state),
        onboarding: null,
        messages: { send: [], skipped: [] },
        delete: { channels: [], categories: [], roles: [], webhooks: [] },
        webhooks: { create: [], update: [] },
        orphans: { channels: [], categories: [], roles: [], webhooks: [] },
    };
}

export function computeDiff(
    config: GuildConfig,
    state: GuildState,
    persisted?: Partial<RefMap> | null,
): { diff: Diff; refMap: RefMap } {
    const refMap = buildRefMap(config, state, persisted);
    const diff = emptyDiff(config, state);
    computeRolesDiff(config, state, refMap, diff);
    computeCategoriesDiff(config, state, refMap, diff);
    computeRootChannelsDiff(config, state, refMap, diff);
    computePermissionsDiff(config, state, refMap, diff);
    computeOnboardingDiff(config, state, refMap, diff);
    computeMessagesDiff(config, state, refMap, diff);
    computeWebhooksDiff(config, state, refMap, diff);
    computeDeleteDiff(config, state, diff);
    if (config.mode === "preset") {
        const orphans = detectOrphans(config, state, refMap, mergePolicy(config.policy));
        diff.orphans = orphans;
        mergeOrphansIntoDelete(orphans, diff);
    }
    return { diff, refMap };
}
