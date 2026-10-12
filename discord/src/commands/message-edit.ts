import { defineVerb } from "../bridge/verb-registry.ts";

function parseJsonFlag(value: any, flagName: string): any {
    if (value === undefined || value === null) return null;
    try {
        return JSON.parse(value);
    } catch (err: any) {
        throw new Error(`--${flagName} must be valid JSON: ${err.message}`, { cause: err });
    }
}

export default defineVerb({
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
            'csd message:edit --channel 12345 --id 67890 --content "updated text" --apply',
            'csd message:edit --channel 12345 --id 67890 --embed \'{"title":"new title"}\' --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("message:edit requires --channel");
        if (!flags.id) throw new Error("message:edit requires --id");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        const msg = await ch.messages.fetch(flags.id);
        if (!msg) throw new Error(`message ${flags.id} not found in channel ${flags.channel}`);
        const embed = parseJsonFlag(flags.embed, "embed");
        const components = parseJsonFlag(flags.components, "components");
        const newContent = flags.content !== undefined ? String(flags.content) : null;
        const prior = {
            content: msg.content,
            embeds: msg.embeds.map((e: any) => e.toJSON?.() ?? e),
            components: msg.components.map((c: any) => c.toJSON?.() ?? c),
        };
        return {
            action: "edit message",
            channelId: flags.channel,
            channelName: ch.name,
            messageId: flags.id,
            newContent,
            newEmbed: embed,
            newComponents: components,
            prior,
            description: `edit message ${flags.id} in #${ch.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.channelId);
        const msg = await ch.messages.fetch(plan.messageId);
        const payload: Record<string, any> = {};
        if (plan.newContent !== null) payload.content = plan.newContent;
        if (plan.newEmbed) payload.embeds = Array.isArray(plan.newEmbed) ? plan.newEmbed : [plan.newEmbed];
        if (plan.newComponents) payload.components = plan.newComponents;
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
