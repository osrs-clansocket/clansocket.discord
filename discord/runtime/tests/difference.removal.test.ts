import { describe, expect, it } from "vitest";
import { applyDeletes } from "../orchestrators/difference.removal.orchestrator.ts";
import { applyWebhookUpdates } from "../orchestrators/difference.webhook.orchestrator.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

interface Ran {
    label: string;
    flags: object;
}

const contextOf = function contextOf(channelId: string) {
    const ran: Ran[] = [];
    const errors: { label: string }[] = [];
    const stub = {
        diff: {
            delete: {
                categories: [],
                channels: [{ hasMessages: false, id: "OLD", name: "news", reason: "type-change", replacedBy: "news" }],
                roles: [],
            },
            webhooks: {
                create: [],
                update: [{ changes: { channel: "pending:news" }, id: "WH1", name: "g", ref: "gh" }],
            },
        },
        errors,
        refMap: { categories: {}, channels: { news: channelId }, roles: {}, webhooks: {} },
        run: async (label: string, _verb: unknown, flags: object) => {
            await Promise.resolve();
            ran.push({ flags, label });
            return null;
        },
    };
    return { context: stub as unknown as ExecutorContext, errors, ran };
};

describe("a channel replaced for its type", () => {
    it("leaves once the new one stands, and its webhook lands on the new one", async () => {
        const { context, errors, ran } = contextOf("NEW");
        await applyWebhookUpdates(context);
        await applyDeletes(context);
        expect(ran).toEqual([
            { flags: { channel: "NEW", id: "WH1" }, label: "webhook.update:gh" },
            { flags: { id: "OLD" }, label: "channel.delete:news" },
        ]);
        expect(errors).toHaveLength(0);
    });

    it("stays when the new one was not created", async () => {
        const { context, errors, ran } = contextOf("OLD");
        await applyDeletes(context);
        expect(ran).toHaveLength(0);
        expect(errors.map((error) => error.label)).toEqual(["channel.delete:news"]);
    });
});
