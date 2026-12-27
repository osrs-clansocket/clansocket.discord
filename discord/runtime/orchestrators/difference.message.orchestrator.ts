import { absentOn } from "../adapters/bridge.adapter.ts";
import { messageSend } from "../commands/message.command.ts";
import { readJournal } from "../storage/journal.storage.ts";
import { RESTJSONErrorCodes, type APIEmbed, type Message } from "discord.js";
import type { ExecutorContext, MessageSend } from "../../core/types/difference.types.ts";
import type { JournalEntry } from "../../core/types/journal.types.ts";

const RECENT_MESSAGE_LIMIT = 100;

function embedOf(m: MessageSend): Partial<APIEmbed> | null {
    return typeof m.embed === "object" && m.embed !== null ? m.embed : null;
}

function sameMessage(existing: Message, m: MessageSend): boolean {
    if (existing.content !== (m.content ?? "")) {
        return false;
    }
    const [embed] = existing.embeds;
    const desired = embedOf(m);
    if (!desired) {
        return !embed;
    }
    return (
        Boolean(embed) &&
        embed?.title === (desired.title ?? null) &&
        embed?.description === (desired.description ?? null)
    );
}

function messageIdOf(result: unknown): string | null {
    if (typeof result !== "object" || result === null || !("messageId" in result)) {
        return null;
    }
    return typeof result.messageId === "string" && result.messageId ? result.messageId : null;
}

function sentMessageId(entries: JournalEntry[], channelId: string, key: string): string | null {
    const sent = entries.find(
        (e) =>
            e.verb === "message:send" &&
            e.plan?.["channelId"] === channelId &&
            e.plan["idempotencyKey"] === key &&
            messageIdOf(e.result) !== null,
    );
    return sent ? messageIdOf(sent.result) : null;
}

async function checkAlreadySent(channelId: string, m: MessageSend, ctx: ExecutorContext): Promise<boolean> {
    const sentId = sentMessageId(readJournal({ guildId: ctx.bridge.config.guildId }), channelId, m.idempotencyKey);
    const guild = await ctx.bridge.getGuild();
    const ch = await guild.channels.fetch(channelId).catch(absentOn(RESTJSONErrorCodes.UnknownChannel));
    if (!ch?.isTextBased()) {
        return sentId !== null;
    }
    if (sentId && (await ch.messages.fetch(sentId).catch(absentOn(RESTJSONErrorCodes.UnknownMessage)))) {
        return true;
    }
    const botId = guild.client.user.id;
    const recent = await ch.messages.fetch({ limit: RECENT_MESSAGE_LIMIT });
    return recent.some((msg) => msg.author.id === botId && sameMessage(msg, m));
}

async function sentState(channelId: string, m: MessageSend, ctx: ExecutorContext): Promise<boolean | string> {
    try {
        return await checkAlreadySent(channelId, m, ctx);
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

function sendingOf(m: MessageSend, channel: string) {
    return {
        channel,
        content: m.content ?? undefined,
        embed: m.embed ? JSON.stringify(m.embed) : undefined,
        components: m.components ? JSON.stringify(m.components) : undefined,
        idempotencyKey: m.idempotencyKey,
    };
}

async function applyMessage(m: MessageSend, ctx: ExecutorContext): Promise<void> {
    const label = `message.send:${m.channel}/${m.idempotencyKey}`;
    const channelId = m.channelId ?? ctx.refMap.channels[m.channel];
    if (!channelId) {
        ctx.errors.push({ label, verb: "message:send", message: `unresolved channel ref ${m.channel}` });
        return;
    }
    const sent = await sentState(channelId, m, ctx);
    if (typeof sent === "string") {
        const message = `not sent: the channel's messages could not be read: ${sent}`;
        ctx.errors.push({ label, verb: "message:send", message });
        return;
    }
    if (sent) {
        const summary = `idempotent skip (key=${m.idempotencyKey})`;
        ctx.ops.push({ label, verb: "message:send", skipped: true, summary });
        return;
    }
    await ctx.run(label, messageSend, sendingOf(m, channelId));
}

export async function applyMessages(ctx: ExecutorContext): Promise<void> {
    for (const m of ctx.diff.messages.send) {
        await applyMessage(m, ctx);
    }
}
