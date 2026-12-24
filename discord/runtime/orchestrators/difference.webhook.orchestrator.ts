import { webhookCreate, webhookEdit } from "../commands/webhook.command.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

export async function applyWebhookUpdates(ctx: ExecutorContext): Promise<void> {
    for (const w of ctx.diff.webhooks.update) {
        await ctx.run(`webhook.update:${w.ref}`, webhookEdit, { id: w.id, ...w.changes });
    }
}

export async function applyWebhooks(ctx: ExecutorContext): Promise<void> {
    for (const w of ctx.diff.webhooks.create) {
        const channelId = w.channelId ?? ctx.refMap.channels[w.channel];
        if (!channelId) {
            ctx.errors.push({
                label: `webhook.create:${w.ref}`,
                verb: "webhook:create",
                message: `unresolved channel ref ${w.channel}`,
            });
            continue;
        }
        const result = await ctx.run(`webhook.create:${w.ref}`, webhookCreate, { channel: channelId, name: w.name });
        if (result?.result.id) {
            ctx.refMap.webhooks[w.ref] = result.result.id;
        }
    }
}
