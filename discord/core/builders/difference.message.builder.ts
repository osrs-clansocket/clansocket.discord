import { followReplaced, resolveChannel } from "../resolvers/reference.resolver.ts";
import type { Diff } from "../types/difference.types.ts";
import type { GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

export function computeMessagesDiff(config: GuildConfig, state: GuildState, refMap: RefMap, diff: Diff): void {
    for (const m of config.messages ?? []) {
        const held = { channel: m.channel, channelId: resolveChannel(m.channel, refMap, state) };
        diff.messages.send.push({
            ...followReplaced(held, diff.channels.create),
            content: m.content ?? null,
            embed: m.embed ?? null,
            components: m.components ?? null,
            idempotencyKey: m.idempotencyKey,
        });
    }
}
