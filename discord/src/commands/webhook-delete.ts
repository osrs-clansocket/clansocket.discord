import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "webhook:delete",
        summary: "delete a webhook (inverse creates a new one with the same name but NEW token)",
        destructive: true,
        flags: [{ name: "id", type: "string", required: true, description: "webhook id" }],
        examples: ["csd webhook:delete --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("webhook:delete requires --id");
        const client = await bridge.getClient();
        const wh = await client.fetchWebhook(flags.id).catch(() => null);
        if (!wh) throw new Error(`webhook ${flags.id} not found`);
        return {
            action: "delete webhook",
            id: flags.id,
            name: wh.name,
            channelId: wh.channelId,
            description: `delete webhook "${wh.name}" (id=${flags.id})`,
        };
    },
    async apply({ bridge, plan }) {
        const client = await bridge.getClient();
        const wh = await client.fetchWebhook(plan.id);
        await wh.delete("csd webhook:delete");
        return {
            result: { id: plan.id, name: plan.name, deleted: true },
            inverse: { verb: "webhook:create", args: { channel: plan.channelId, name: plan.name } },
            summary: `deleted webhook "${plan.name}" (id=${plan.id}). consumers of the prior URL must be re-pointed at the inverse-created webhook.`,
        };
    },
});
