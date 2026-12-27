import type { Diff } from "../types/difference.types.ts";

function summarizeOps(counts: Record<string, number>): { total: number; summary: string } {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const summary =
        Object.entries(counts)
            .filter(([_, n]) => n > 0)
            .map(([k, n]) => `${k}=${n}`)
            .join(", ") || "none";
    return { total, summary };
}

export function countOps(diff: Diff) {
    const { guild } = diff;
    const counts = {
        roleCreate: diff.roles.create.length,
        roleUpdate: diff.roles.update.length,
        rolePosition: diff.roles.position.length,
        categoryCreate: diff.categories.create.length,
        categoryUpdate: diff.categories.update.length,
        channelCreate: diff.channels.create.length,
        channelUpdate: diff.channels.update.length,
        permSet: diff.permissions.set.length,
        guild: guild ? 1 : 0,
        guildAssets: [guild?.icon, guild?.banner, guild?.splash].filter(Boolean).length,
        onboarding: diff.onboarding ? 1 : 0,
        messages: diff.messages.send.length,
        webhookCreate: diff.webhooks.create.length,
        webhookUpdate: diff.webhooks.update.length,
        channelDelete: diff.delete.channels.length,
        categoryDelete: diff.delete.categories.length,
        roleDelete: diff.delete.roles.length,
        webhookDelete: diff.delete.webhooks.length,
    };
    return { ...counts, ...summarizeOps(counts) };
}
