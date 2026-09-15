import { defineVerb } from "../bridge/verb-registry.ts";

const DEFAULT_COUNT = 100;
const MAX_COUNT = 100;
const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

function isOlderThanTwoWeeks(createdAt: any): boolean {
    if (!createdAt) return false;
    const ms = typeof createdAt === "number" ? createdAt : (createdAt.getTime?.() ?? 0);
    return Date.now() - ms > TWO_WEEKS_MS;
}

export default defineVerb({
    meta: {
        name: "message:purge",
        summary:
            "bulk-delete recent messages in a channel (max 100/call, Discord limit). messages older than 14 days are skipped. IRREVERSIBLE",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "count", type: "number", description: "max messages to delete (default 100, max 100)" },
            { name: "user", type: "string", description: "only delete messages from this user id" },
        ],
        examples: [
            "csd message:purge --channel 12345 --count 50 --apply",
            "csd message:purge --channel 12345 --user 98765 --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("message:purge requires --channel");
        const count = Math.min(Number(flags.count ?? DEFAULT_COUNT), MAX_COUNT);
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        if (!ch.isTextBased?.()) throw new Error(`channel ${flags.channel} is not text-based`);
        const recent = await ch.messages.fetch({ limit: count });
        const all = [...recent.values()];
        const fresh = all.filter((m: any) => !isOlderThanTwoWeeks(m.createdAt));
        const skippedOld = all.length - fresh.length;
        const targets = flags.user ? fresh.filter((m: any) => m.author?.id === flags.user) : fresh;
        const userSuffix = flags.user ? ` (user=${flags.user})` : "";
        const ageSuffix = skippedOld > 0 ? `; skipping ${skippedOld} older than 14d` : "";
        return {
            action: "purge messages",
            channelId: flags.channel,
            channelName: ch.name,
            targetIds: targets.map((m: any) => m.id),
            skippedOld,
            userFilter: flags.user ?? null,
            description: `purge ${targets.length} message(s) from #${ch.name}${userSuffix}${ageSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.targetIds.length === 0) {
            return {
                result: { channelId: plan.channelId, deleted: 0 },
                inverse: null,
                summary: `no messages matched in #${plan.channelName}`,
            };
        }
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.channelId);
        await ch.bulkDelete(plan.targetIds, true);
        return {
            result: { channelId: plan.channelId, deleted: plan.targetIds.length },
            inverse: null,
            summary: `purged ${plan.targetIds.length} message(s) from #${plan.channelName} (irreversible)`,
        };
    },
});
