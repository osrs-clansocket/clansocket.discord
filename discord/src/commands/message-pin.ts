import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "message:pin",
        summary: "pin a message in its channel (max 50 pins per channel)",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "id", type: "string", required: true, description: "message id" },
        ],
        examples: ["csd message:pin --channel 12345 --id 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("message:pin requires --channel");
        if (!flags.id) throw new Error("message:pin requires --id");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        const msg = await ch.messages.fetch(flags.id);
        if (!msg) throw new Error(`message ${flags.id} not found`);
        return {
            action: "pin message",
            channelId: flags.channel,
            channelName: ch.name,
            messageId: flags.id,
            alreadyPinned: Boolean(msg.pinned),
            description: `pin message ${flags.id} in #${ch.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.channelId);
        const msg = await ch.messages.fetch(plan.messageId);
        await msg.pin();
        return {
            result: { channelId: plan.channelId, messageId: plan.messageId, pinned: true },
            inverse: plan.alreadyPinned
                ? null
                : { verb: "message:unpin", args: { channel: plan.channelId, id: plan.messageId } },
            summary: `pinned message ${plan.messageId} in #${plan.channelName}`,
        };
    },
});
