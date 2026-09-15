import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "message:delete",
        summary: "delete a message (no inverse — messages cannot be restored)",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "id", type: "string", required: true, description: "message id" },
        ],
        examples: ["csd message:delete --channel 12345 --id 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("message:delete requires --channel");
        if (!flags.id) throw new Error("message:delete requires --id");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        if (!ch.isTextBased?.()) throw new Error(`channel ${flags.channel} is not text-based`);
        const msg = await ch.messages.fetch(flags.id).catch(() => null);
        if (!msg) throw new Error(`message ${flags.id} not found in #${ch.name}`);
        return {
            action: "delete message",
            channelId: flags.channel,
            channelName: ch.name,
            messageId: flags.id,
            authorTag: msg.author?.tag ?? "unknown",
            contentPreview: msg.content ? msg.content.slice(0, 100) : "",
            description: `delete message ${flags.id} from #${ch.name} (author=${msg.author?.tag ?? "?"})`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.channelId);
        const msg = await ch.messages.fetch(plan.messageId);
        await msg.delete();
        return {
            result: { channelId: plan.channelId, messageId: plan.messageId, deleted: true },
            inverse: null,
            summary: `deleted message ${plan.messageId} from #${plan.channelName} (no inverse)`,
        };
    },
});
