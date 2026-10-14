import messageSend from "../commands/message-send.ts";
import { readJournal } from "../bridge/mutation-journal.ts";
import type { ExecutorContext } from "../types/applier-types.ts";

const RECENT_MESSAGE_LIMIT = 100;

function sameMessage(existing: any, m: any): boolean {
    if ((existing.content ?? "") !== (m.content ?? "")) return false;
    const [embed] = existing.embeds;
    if (!m.embed) return !embed;
    return (
        Boolean(embed) && embed.title === (m.embed.title ?? null) && embed.description === (m.embed.description ?? null)
    );
}

async function checkAlreadySent(channelId: string, m: any, ctx: ExecutorContext): Promise<boolean> {
    const entries = readJournal({ guildId: ctx.bridge.config.guildId });
    const sent = entries.find(
        (e: any) =>
            e.verb === "message:send" &&
            e.plan?.channelId === channelId &&
            e.plan?.idempotencyKey === m.idempotencyKey &&
            e.result?.messageId,
    );
    const guild = await ctx.bridge.getGuild();
    const ch = await guild.channels.fetch(channelId).catch(() => null);
    if (!ch?.isTextBased?.()) return Boolean(sent);
    if (sent && (await ch.messages.fetch(sent.result.messageId).catch(() => null))) return true;
    const botId = guild.client.user?.id;
    const recent = await ch.messages.fetch({ limit: RECENT_MESSAGE_LIMIT }).catch(() => null);
    return Boolean(recent?.some((msg: any) => msg.author.id === botId && sameMessage(msg, m)));
}

export async function applyMessages(ctx: ExecutorContext): Promise<void> {
    for (const m of ctx.diff.messages.send) {
        const channelId = m.channelId ?? ctx.refMap.channels[m.channel];
        if (!channelId) {
            ctx.errors.push({
                label: `message.send:${m.channel}/${m.idempotencyKey}`,
                message: `unresolved channel ref ${m.channel}`,
            });
            continue;
        }
        const alreadySent = await checkAlreadySent(channelId, m, ctx);
        if (alreadySent) {
            ctx.ops.push({
                label: `message.send:${m.channel}/${m.idempotencyKey}`,
                verb: "message:send",
                skipped: true,
                summary: `idempotent skip (key=${m.idempotencyKey})`,
            });
            continue;
        }
        await ctx.run(`message.send:${m.channel}/${m.idempotencyKey}`, messageSend, {
            channel: channelId,
            content: m.content ?? undefined,
            embed: m.embed ? JSON.stringify(m.embed) : undefined,
            components: m.components ? JSON.stringify(m.components) : undefined,
            idempotencyKey: m.idempotencyKey,
        });
    }
}
