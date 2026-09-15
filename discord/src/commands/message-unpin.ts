import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "message:unpin",
        summary: "unpin a message in its channel",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "id", type: "string", required: true, description: "message id" },
        ],
        examples: ["csd message:unpin --channel 12345 --id 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("message:unpin requires --channel");
        if (!flags.id) throw new Error("message:unpin requires --id");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        const msg = await ch.messages.fetch(flags.id);
        if (!msg) throw new Error(`message ${flags.id} not found`);
        return {
            action: "unpin message",
            channelId: flags.channel,
            channelName: ch.name,
            messageId: flags.id,
            wasPinned: Boolean(msg.pinned),
            description: `unpin message ${flags.id} in #${ch.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.channelId);
        const msg = await ch.messages.fetch(plan.messageId);
        await msg.unpin();
        return {
            result: { channelId: plan.channelId, messageId: plan.messageId, pinned: false },
            inverse: plan.wasPinned
                ? { verb: "message:pin", args: { channel: plan.channelId, id: plan.messageId } }
                : null,
            summary: `unpinned message ${plan.messageId} in #${plan.channelName}`,
        };
    },
});
