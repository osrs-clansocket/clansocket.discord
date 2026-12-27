import { SnowflakeUtil, type FetchMessagesOptions, type GuildTextBasedChannel, type Message } from "discord.js";
import { isSnowflake } from "../../core/predicates/snowflake.predicate.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { fetchTextChannel } from "../readers/guild.reader.ts";
import { needsPreview } from "../resolvers/setting.resolver.ts";

const DEFAULT_COUNT = 100;
const MAX_COUNT = 100;
const PAGE_SIZE = 100;
const DEFAULT_CLEAN_CAP = 10000;
const BULK_AGE_DAYS = 14;
const MS_PER_DAY = 86_400_000;
const TWO_WEEKS_MS = BULK_AGE_DAYS * MS_PER_DAY;

function snowflakeAge(id: string): number {
    return Date.now() - SnowflakeUtil.timestampFrom(id);
}

function isFresh(m: Message): boolean {
    return snowflakeAge(m.id) < TWO_WEEKS_MS;
}

function boundOf(name: string, id: string): bigint {
    if (!isSnowflake(id)) {
        throw new Error(`--${name} takes a message id: ${id}`);
    }
    return BigInt(id);
}

function upTo(newest: string | undefined): { before?: string } {
    return newest ? { before: String(boundOf("newest", newest) + BigInt(1)) } : {};
}

async function messagesUpTo(channel: GuildTextBasedChannel, limit: number, newest?: string): Promise<Message[]> {
    const page = await channel.messages.fetch({ limit, ...upTo(newest) });
    return [...page.values()];
}

async function messagesNamed(channel: GuildTextBasedChannel, deletes: string): Promise<Message[]> {
    const named = new Set(deletes.split(","));
    const newest = [...named].map((id) => boundOf("deletes", id)).reduce((a, b) => (a > b ? a : b));
    const page = await messagesUpTo(channel, MAX_COUNT, String(newest));
    return page.filter((m) => named.has(m.id));
}

function holdToPreview(bridge: Bridge, name: string, value: string | undefined): void {
    if (needsPreview(bridge.config) && !value) {
        throw new Error(`the deletion is irreversible: pass --${name} from the preview`);
    }
}

async function deleteMessages(
    channel: GuildTextBasedChannel,
    msgs: Message[],
): Promise<{ bulk: number; single: number }> {
    const fresh = msgs.filter(isFresh);
    const old = msgs.filter((m) => !isFresh(m));
    let bulk = 0;
    if (fresh.length >= 2) {
        await channel.bulkDelete(fresh, true);
        bulk = fresh.length;
    } else if (fresh[0]) {
        await fresh[0].delete();
        bulk = 1;
    }
    const settled = await Promise.allSettled(old.map((m) => m.delete()));
    const single = settled.filter((s) => s.status === "fulfilled").length;
    return { bulk, single };
}

export const messagePurge = defineVerb({
    meta: {
        name: "message:purge",
        summary:
            "bulk-delete recent messages in a channel (max 100/call, Discord limit). messages older than 14 days are skipped. IRREVERSIBLE",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "count", type: "number", description: "max messages to delete (default 100, max 100)" },
            { name: "user", type: "string", description: "only delete messages from this user id" },
            { name: "deletes", type: "string", description: "deletes of the preview, required with --apply" },
        ],
        examples: [
            "csdiscord message:purge --channel 12345 --count 50",
            "csdiscord message:purge --channel 12345 --deletes 23456,13456 --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) {
            throw new Error("message:purge requires --channel");
        }
        const count = Math.min(flags.count ?? DEFAULT_COUNT, MAX_COUNT);
        const ch = await fetchTextChannel(await bridge.getGuild(), flags.channel);
        const all = await (flags.deletes ? messagesNamed(ch, flags.deletes) : messagesUpTo(ch, count));
        const fresh = all.filter(isFresh);
        const skippedOld = all.length - fresh.length;
        const targets = flags.user ? fresh.filter((m) => m.author.id === flags.user) : fresh;
        const userSuffix = flags.user ? ` (user=${flags.user})` : "";
        const ageSuffix = skippedOld > 0 ? `; skipping ${skippedOld} older than 14d` : "";
        const targetIds = targets.map((m) => m.id);
        return {
            action: "purge messages",
            channelId: flags.channel,
            channelName: ch.name,
            targetIds,
            deletes: targetIds.join(","),
            skippedOld,
            userFilter: flags.user ?? null,
            description: `purge ${targets.length} message(s) from #${ch.name}${userSuffix}${ageSuffix}`,
        };
    },
    async apply({ bridge, plan, flags }) {
        if (plan.targetIds.length === 0) {
            return {
                result: { channelId: plan.channelId, deleted: 0 },
                inverse: null,
                summary: `no messages matched in #${plan.channelName}`,
            };
        }
        holdToPreview(bridge, "deletes", flags.deletes);
        const ch = await fetchTextChannel(await bridge.getGuild(), plan.channelId);
        await ch.bulkDelete(plan.targetIds, true);
        return {
            result: { channelId: plan.channelId, deleted: plan.targetIds.length },
            inverse: null,
            summary: `purged ${plan.targetIds.length} message(s) from #${plan.channelName} (irreversible)`,
        };
    },
});

interface CleanTally {
    bulk: number;
    single: number;
    scanned: number;
}

async function cleanChannel(channel: GuildTextBasedChannel, maxCap: number, newest: string): Promise<CleanTally> {
    const tally: CleanTally = { bulk: 0, single: 0, scanned: 0 };
    let start = upTo(newest);
    while (tally.scanned < maxCap) {
        const fetchOpts: FetchMessagesOptions = { limit: Math.min(PAGE_SIZE, maxCap - tally.scanned), ...start };
        const msgs = [...(await channel.messages.fetch(fetchOpts)).values()];
        const last = msgs.at(-1);
        if (!last) {
            break;
        }
        tally.scanned += msgs.length;
        start = { before: last.id };
        const { bulk, single } = await deleteMessages(channel, msgs);
        tally.bulk += bulk;
        tally.single += single;
        if (msgs.length < (fetchOpts.limit ?? PAGE_SIZE)) {
            break;
        }
    }
    return tally;
}

export const channelClean = defineVerb({
    meta: {
        name: "channel:clean",
        summary: "delete all messages in a channel (paginated, works around 14-day bulk-delete limit). IRREVERSIBLE",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id to clean" },
            { name: "max", type: "number", description: "safety cap on total messages to delete (default 10000)" },
            { name: "newest", type: "string", description: "newestId of the preview, required with --apply" },
        ],
        examples: [
            "csdiscord channel:clean --channel 12345 --max 500",
            'csdiscord channel:clean --channel 12345 --newest 23456 --reason "resetting clan ad" --apply',
        ],
    },
    async plan({ bridge, flags }) {
        const channel = await fetchTextChannel(await bridge.getGuild(), String(flags.channel));
        const maxCap = flags.max ?? DEFAULT_CLEAN_CAP;
        const [last] = await messagesUpTo(channel, 1, flags.newest);
        const newestId = last?.id ?? null;
        return {
            action: "clean channel",
            channelId: channel.id,
            channelName: channel.name,
            maxCap,
            newestId,
            description: `delete ALL messages from #${channel.name} (irreversible, up to ${maxCap} cap)`,
        };
    },
    async apply({ bridge, plan, flags }) {
        const tally: CleanTally = { bulk: 0, single: 0, scanned: 0 };
        if (plan.newestId) {
            holdToPreview(bridge, "newest", flags.newest);
            const channel = await fetchTextChannel(await bridge.getGuild(), plan.channelId);
            Object.assign(tally, await cleanChannel(channel, plan.maxCap, plan.newestId));
        }
        const total = tally.bulk + tally.single;
        return {
            result: {
                channelId: plan.channelId,
                bulkDeleted: tally.bulk,
                singleDeleted: tally.single,
                totalDeleted: total,
                scanned: tally.scanned,
            },
            inverse: null,
            summary: `cleaned #${plan.channelName}: ${total} deleted (${tally.bulk} bulk + ${tally.single} single)`,
        };
    },
});
