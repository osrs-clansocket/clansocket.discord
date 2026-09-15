import { defineVerb } from "../bridge/verb-registry.ts";

const BULK_DELETE_AGE_CUTOFF_MS = 14 * 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100;

function snowflakeAge(id: string): number {
    const ms = (BigInt(id) >> 22n) + 1420070400000n;
    return Date.now() - Number(ms);
}

async function deleteMessages(channel: any, msgs: any[]): Promise<{ bulk: number; single: number }> {
    const fresh = msgs.filter((m) => snowflakeAge(m.id) < BULK_DELETE_AGE_CUTOFF_MS);
    const old = msgs.filter((m) => snowflakeAge(m.id) >= BULK_DELETE_AGE_CUTOFF_MS);
    let bulk = 0;
    if (fresh.length >= 2) {
        await channel.bulkDelete(fresh, true);
        bulk = fresh.length;
    } else if (fresh.length === 1) {
        await fresh[0].delete();
        bulk = 1;
    }
    const settled = await Promise.allSettled(old.map((m: any) => m.delete()));
    const single = settled.filter((s) => s.status === "fulfilled").length;
    return { bulk, single };
}

export default defineVerb({
    meta: {
        name: "channel:clean",
        summary: "delete all messages in a channel (paginated, works around 14-day bulk-delete limit). IRREVERSIBLE",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id to clean" },
            {
                name: "max",
                type: "number",
                description: "safety cap on total messages to delete (default 10000)",
            },
        ],
        examples: [
            'csd channel:clean --channel 12345 --reason "resetting clan ad" --apply',
            "csd channel:clean --channel 12345 --max 500 --apply",
        ],
    },
    async plan({ bridge, flags }) {
        const guild = await bridge.getGuild();
        const channel = await guild.channels.fetch(String(flags.channel));
        if (!channel) throw new Error(`channel not found: ${flags.channel}`);
        if (typeof channel.messages?.fetch !== "function") {
            throw new Error(`channel ${flags.channel} does not support message fetch`);
        }
        return {
            action: "clean channel",
            channelId: channel.id,
            channelName: channel.name,
            maxCap: Number(flags.max ?? 10000),
            description: `delete ALL messages from #${channel.name} (irreversible, up to ${Number(flags.max ?? 10000)} cap)`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const channel = await guild.channels.fetch(plan.channelId);
        if (!channel) throw new Error(`channel disappeared: ${plan.channelId}`);
        let totalBulk = 0;
        let totalSingle = 0;
        let totalScanned = 0;
        let lastId: string | undefined;
        while (totalScanned < plan.maxCap) {
            const remaining = plan.maxCap - totalScanned;
            const fetchOpts: any = { limit: Math.min(PAGE_SIZE, remaining) };
            if (lastId) fetchOpts.before = lastId;
            const page = await channel.messages.fetch(fetchOpts);
            const msgs = [...page.values()];
            if (msgs.length === 0) break;
            totalScanned += msgs.length;
            lastId = msgs[msgs.length - 1].id;
            const { bulk, single } = await deleteMessages(channel, msgs);
            totalBulk += bulk;
            totalSingle += single;
            if (msgs.length < fetchOpts.limit) break;
        }
        return {
            result: {
                channelId: plan.channelId,
                bulkDeleted: totalBulk,
                singleDeleted: totalSingle,
                totalDeleted: totalBulk + totalSingle,
                scanned: totalScanned,
            },
            inverse: null,
            summary: `cleaned #${plan.channelName}: ${totalBulk + totalSingle} deleted (${totalBulk} bulk + ${totalSingle} single)`,
        };
    },
});
