import { defineVerb } from "../bridge/verb-registry.ts";
import { parseAttachFlag, loadAttachments, attachmentSummary } from "../applier/attachment-loader.ts";

export default defineVerb({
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
            'csd message:send --channel 12345 --content "hello world" --apply',
            'csd message:send --channel 12345 --content "see image" --attach ./screenshot.png --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("message:send requires --channel");
        const attachPaths = parseAttachFlag(flags.attach);
        if (!flags.content && !flags.embed && !flags.components && attachPaths.length === 0)
            throw new Error("message:send requires at least one of: --content, --embed, --components, --attach");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        let embed = null,
            components = null;
        try {
            if (flags.embed) embed = JSON.parse(flags.embed);
        } catch (err: any) {
            throw new Error(`--embed must be valid JSON: ${err.message}`, { cause: err });
        }
        try {
            if (flags.components) components = JSON.parse(flags.components);
        } catch (err: any) {
            throw new Error(`--components must be valid JSON: ${err.message}`, { cause: err });
        }
        const attachInfo = attachPaths.length > 0 ? attachmentSummary(loadAttachments(attachPaths)) : null;
        const contentSuffix = flags.content ? `: "${flags.content.slice(0, 60)}..."` : "";
        const embedSuffix = embed ? " [+embed]" : "";
        const componentsSuffix = components ? " [+components]" : "";
        const attachSuffix = attachInfo ? ` [+${attachInfo.count} attach]` : "";
        const ellipsis = flags.content && flags.content.length > 100 ? "…" : "";
        const contentPreview = flags.content ? flags.content.slice(0, 100) + ellipsis : null;
        return {
            action: "send message",
            channelId: flags.channel,
            channelName: ch.name,
            contentPreview,
            contentFull: flags.content ?? null,
            embed,
            components,
            attachPaths,
            attachInfo,
            idempotencyKey: flags.idempotencyKey ?? null,
            description: `send message to #${ch.name}${contentSuffix}${embedSuffix}${componentsSuffix}${attachSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.channelId);
        const payload: Record<string, any> = {};
        if (plan.contentFull) payload.content = plan.contentFull;
        if (plan.embed) payload.embeds = [plan.embed];
        if (plan.components) payload.components = plan.components;
        if (plan.attachPaths && plan.attachPaths.length > 0) {
            payload.files = loadAttachments(plan.attachPaths).map((a) => a.builder);
        }
        const msg = await ch.send(payload);
        return {
            result: { channelId: plan.channelId, messageId: msg.id, url: msg.url },
            inverse: { verb: "message:delete", args: { channel: plan.channelId, id: msg.id } },
            summary: `sent message ${msg.id} to #${plan.channelName}`,
        };
    },
});
