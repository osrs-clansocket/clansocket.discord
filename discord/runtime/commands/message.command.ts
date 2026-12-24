import type { APIEmbed, FetchMessagesOptions, GuildTextBasedChannel, Message, MessageCreateOptions } from "discord.js";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { projectMessage, parseJsonFlag } from "../../core/converters/message.converter.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { parseAttachFlag, loadAttachments, attachmentSummary } from "../readers/attachment.reader.ts";
import { fetchTextChannel } from "../readers/guild.reader.ts";
import { CONTENT_PREVIEW, previewOf, sendSuffix } from "../../core/formatters/message.formatter.ts";

type Components = NonNullable<MessageCreateOptions["components"]>;

const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 100;

export async function fetchMessage(
    bridge: Bridge,
    channelId: string,
    messageId: string,
): Promise<{ ch: GuildTextBasedChannel; msg: Message }> {
    const ch = await fetchTextChannel(await bridge.getGuild(), channelId);
    const msg = await ch.messages.fetch(messageId);
    return { ch, msg };
}

interface SendFlags {
    content?: string | undefined;
    embed?: string | undefined;
    components?: string | undefined;
    attach?: string | undefined;
}

function sendPartsOf(flags: SendFlags) {
    const attachPaths = parseAttachFlag(flags.attach);
    if (!flags.content && !flags.embed && !flags.components && attachPaths.length === 0) {
        throw new Error("message:send requires at least one of: --content, --embed, --components, --attach");
    }
    const embed = parseJsonFlag<APIEmbed>(flags.embed, "embed");
    const components = parseJsonFlag<Components>(flags.components, "components");
    const attachInfo = attachPaths.length > 0 ? attachmentSummary(loadAttachments(attachPaths)) : null;
    const attachCount = attachInfo?.count ?? null;
    const suffix = sendSuffix({ content: flags.content, embed, components, attachCount });
    return { embed, components, attachPaths, attachInfo, suffix };
}

export const messageSend = defineVerb({
    meta: {
        name: "message:send",
        summary: "send a message to a channel (text, embed, attachments, or with button/select components)",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "content", type: "string", description: "message text" },
            { name: "embed", type: "string", description: "JSON-encoded embed object" },
            {
                name: "components",
                type: "string",
                description: "JSON-encoded components array (rows with buttons / selects)",
            },
            {
                name: "attach",
                type: "string",
                description: "comma-separated local file paths to upload as attachments",
            },
            {
                name: "idempotencyKey",
                type: "string",
                description: "optional key recorded in journal; applier uses it to skip re-sends",
            },
        ],
        examples: [
            'csdiscord message:send --channel 12345 --content "hello world" --apply',
            'csdiscord message:send --channel 12345 --content "see image" --attach ./screenshot.png --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) {
            throw new Error("message:send requires --channel");
        }
        const parts = sendPartsOf(flags);
        const ch = await fetchTextChannel(await bridge.getGuild(), flags.channel);
        const { suffix, ...body } = parts;
        return {
            action: "send message",
            channelId: flags.channel,
            channelName: ch.name,
            contentPreview: previewOf(flags.content),
            contentFull: flags.content ?? null,
            ...body,
            idempotencyKey: flags.idempotencyKey ?? null,
            description: `send message to #${ch.name}${suffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const ch = await fetchTextChannel(await bridge.getGuild(), plan.channelId);
        const msg = await ch.send({
            ...(plan.contentFull ? { content: plan.contentFull } : {}),
            ...(plan.embed ? { embeds: [plan.embed] } : {}),
            ...(plan.components ? { components: plan.components } : {}),
            ...(plan.attachPaths.length > 0 ? { files: loadAttachments(plan.attachPaths).map((a) => a.builder) } : {}),
        });
        return {
            result: { channelId: plan.channelId, messageId: msg.id, url: msg.url },
            inverse: { verb: "message:delete", args: { channel: plan.channelId, id: msg.id } },
            summary: `sent message ${msg.id} to #${plan.channelName}`,
        };
    },
});

export const messageEdit = defineVerb({
    meta: {
        name: "message:edit",
        summary: "edit an existing message (text, embeds, components). preserves message id + creation timestamp",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "id", type: "string", required: true, description: "message id" },
            { name: "content", type: "string", description: "new message text (use empty string to clear)" },
            { name: "embed", type: "string", description: "JSON-encoded embed object (or array of up to 10 embeds)" },
            { name: "components", type: "string", description: "JSON-encoded components array" },
        ],
        examples: [
            'csdiscord message:edit --channel 12345 --id 67890 --content "updated text" --apply',
            'csdiscord message:edit --channel 12345 --id 67890 --embed \'{"title":"new title"}\' --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel || !flags.id) {
            throw new Error("message:edit requires --channel and --id");
        }
        const { ch, msg } = await fetchMessage(bridge, flags.channel, flags.id);
        const { content, embeds, components } = projectMessage(msg);
        return {
            action: "edit message",
            channelId: flags.channel,
            channelName: ch.name,
            messageId: flags.id,
            newContent: flags.content ?? null,
            newEmbed: parseJsonFlag<APIEmbed | APIEmbed[]>(flags.embed, "embed"),
            newComponents: parseJsonFlag<Components>(flags.components, "components"),
            prior: { content, embeds, components },
            description: `edit message ${flags.id} in #${ch.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const { msg } = await fetchMessage(bridge, plan.channelId, plan.messageId);
        const embeds = Array.isArray(plan.newEmbed) ? plan.newEmbed : [plan.newEmbed];
        const payload = {
            ...(plan.newContent === null ? {} : { content: plan.newContent }),
            ...(plan.newEmbed ? { embeds: embeds.filter((e): e is APIEmbed => e !== null) } : {}),
            ...(plan.newComponents ? { components: plan.newComponents } : {}),
        };
        await msg.edit(payload);
        return {
            result: { channelId: plan.channelId, messageId: plan.messageId, edited: Object.keys(payload) },
            inverse: {
                verb: "message:edit",
                args: {
                    channel: plan.channelId,
                    id: plan.messageId,
                    content: plan.prior.content,
                    embed: plan.prior.embeds.length > 0 ? JSON.stringify(plan.prior.embeds) : undefined,
                    components: plan.prior.components.length > 0 ? JSON.stringify(plan.prior.components) : undefined,
                },
            },
            summary: `edited message ${plan.messageId} in #${plan.channelName}`,
        };
    },
});

export const messageDelete = defineVerb({
    meta: {
        name: "message:delete",
        summary: "delete a message (no inverse: messages cannot be restored)",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "id", type: "string", required: true, description: "message id" },
        ],
        examples: ["csdiscord message:delete --channel 12345 --id 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel || !flags.id) {
            throw new Error("message:delete requires --channel and --id");
        }
        const ch = await fetchTextChannel(await bridge.getGuild(), flags.channel);
        const msg = await ch.messages.fetch(flags.id).catch(() => null);
        if (!msg) {
            throw new Error(`message ${flags.id} not found in #${ch.name}`);
        }
        return {
            action: "delete message",
            channelId: flags.channel,
            channelName: ch.name,
            messageId: flags.id,
            authorTag: msg.author.tag,
            contentPreview: msg.content.slice(0, CONTENT_PREVIEW),
            description: `delete message ${flags.id} from #${ch.name} (author=${msg.author.tag})`,
        };
    },
    async apply({ bridge, plan }) {
        const { msg } = await fetchMessage(bridge, plan.channelId, plan.messageId);
        await msg.delete();
        return {
            result: { channelId: plan.channelId, messageId: plan.messageId, deleted: true },
            inverse: null,
            summary: `deleted message ${plan.messageId} from #${plan.channelName} (no inverse)`,
        };
    },
});

interface ListFlags {
    limit?: number | undefined;
    before?: string | undefined;
    after?: string | undefined;
    around?: string | undefined;
}

function listOptions(flags: ListFlags): FetchMessagesOptions {
    return {
        limit: Math.min(flags.limit ?? DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT),
        ...(flags.before ? { before: flags.before } : {}),
        ...(flags.after ? { after: flags.after } : {}),
        ...(flags.around ? { around: flags.around } : {}),
    };
}

export const messageList = defineVerb({
    meta: {
        name: "message:list",
        summary: "list recent messages from a channel or thread (newest-first by default)",
        destructive: false,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel or thread id" },
            { name: "limit", type: "number", description: "max messages to fetch (default 50, max 100 per Discord)" },
            { name: "before", type: "string", description: "message id to paginate before (older than this id)" },
            { name: "after", type: "string", description: "message id to paginate after (newer than this id)" },
            { name: "around", type: "string", description: "message id to fetch around" },
            { name: "pretty", type: "boolean", description: "pretty-print JSON output" },
        ],
        examples: [
            "csdiscord message:list --channel 12345 --pretty",
            "csdiscord message:list --channel 12345 --limit 100",
            "csdiscord message:list --channel 12345 --before 67890 --limit 50",
        ],
    },
    async run({ bridge, flags }) {
        const channel = await fetchTextChannel(await bridge.getGuild(), String(flags.channel));
        const page = await channel.messages.fetch(listOptions(flags));
        const messages = [...page.values()].map(projectMessage);
        return { channelId: channel.id, channelName: channel.name, count: messages.length, messages };
    },
});
