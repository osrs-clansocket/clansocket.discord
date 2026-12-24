import { webhookDiff } from "../rules/difference.rule.ts";
import { findById, resolveChannel } from "../resolvers/reference.resolver.ts";
import type { Diff } from "../types/difference.types.ts";
import type { GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

export function computeWebhooksDiff(config: GuildConfig, state: GuildState, refMap: RefMap, diff: Diff): void {
    for (const w of config.webhooks ?? []) {
        const channelId = resolveChannel(w.channel, refMap, state);
        const existing = findById(state.webhooks, refMap.webhooks[w.ref]);
        if (!existing) {
            diff.webhooks.create.push({ ref: w.ref, channel: w.channel, channelId, name: w.name });
            continue;
        }
        const changes = webhookDiff(w, existing, channelId);
        if (Object.keys(changes).length > 0) {
            diff.webhooks.update.push({ id: existing.id, ref: w.ref, name: w.name, changes });
        }
    }
}
