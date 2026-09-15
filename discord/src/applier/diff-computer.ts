import { buildRefMap } from "./refs-bootstrap.ts";
import { computeGuildDiff } from "./guild-section.ts";
import { computeRolesDiff } from "./roles-section.ts";
import { computeCategoriesDiff, computeRootChannelsDiff } from "./channels-section.ts";
import {
    computePermissionsDiff,
    computeOnboardingDiff,
    computeMessagesDiff,
    computeWebhooksDiff,
    computeDeleteDiff,
} from "./misc-sections.ts";
import { detectOrphans, mergePolicy } from "./orphan-detector.ts";

function mergeOrphansIntoDelete(orphans: any, diff: any): void {
    for (const ch of orphans.channels) {
        diff.delete.channels.push({ id: ch.id, name: ch.name, hasMessages: false, reason: "orphan" });
    }
    for (const cat of orphans.categories) {
        diff.delete.categories.push({ id: cat.id, name: cat.name, children: cat.children, reason: "orphan" });
    }
    for (const r of orphans.roles) {
        diff.delete.roles.push({ id: r.id, name: r.name, reason: "orphan" });
    }
}

export function computeDiff(config: any, state: any, persisted?: any) {
    const refMap = buildRefMap(config, state, persisted);
    const diff: Record<string, any> = {
        roles: { create: [], update: [], position: [] },
        categories: { create: [], update: [] },
        channels: { create: [], update: [] },
        permissions: { set: [] },
        guild: computeGuildDiff(config, state),
        onboarding: computeOnboardingDiff(config, state),
        messages: { send: [], skipped: [] },
        delete: { channels: [], categories: [], roles: [] },
        webhooks: { create: [], update: [] },
        orphans: { channels: [], categories: [], roles: [], webhooks: [] },
    };

    computeRolesDiff(config, state, refMap, diff);
    computeCategoriesDiff(config, state, refMap, diff);
    computeRootChannelsDiff(config, state, refMap, diff);
    computePermissionsDiff(config, state, refMap, diff);
    computeMessagesDiff(config, state, refMap, diff);
    computeWebhooksDiff(config, state, refMap, diff);
    computeDeleteDiff(config, state, diff);

    if (config.mode === "preset") {
        const policy = mergePolicy(config.policy);
        const orphans = detectOrphans(config, state, refMap, policy);
        diff.orphans = orphans;
        mergeOrphansIntoDelete(orphans, diff);
    }

    return { diff, refMap };
}
