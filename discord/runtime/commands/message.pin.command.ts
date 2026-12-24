import { defineVerb } from "../../core/registries/verb.registry.ts";
import { fetchMessage } from "./message.command.ts";

export const messagePin = defineVerb({
    meta: {
        name: "message:pin",
        summary: "pin a message in its channel (max 50 pins per channel)",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "id", type: "string", required: true, description: "message id" },
        ],
        examples: ["csdiscord message:pin --channel 12345 --id 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel || !flags.id) {
            throw new Error("message:pin requires --channel and --id");
        }
        const { ch, msg } = await fetchMessage(bridge, flags.channel, flags.id);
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
        const { msg } = await fetchMessage(bridge, plan.channelId, plan.messageId);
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

export const messageUnpin = defineVerb({
    meta: {
        name: "message:unpin",
        summary: "unpin a message in its channel",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "id", type: "string", required: true, description: "message id" },
        ],
        examples: ["csdiscord message:unpin --channel 12345 --id 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel || !flags.id) {
            throw new Error("message:unpin requires --channel and --id");
        }
        const { ch, msg } = await fetchMessage(bridge, flags.channel, flags.id);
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
        const { msg } = await fetchMessage(bridge, plan.channelId, plan.messageId);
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
