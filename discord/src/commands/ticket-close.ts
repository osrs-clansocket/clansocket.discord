import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "ticket:close",
        summary: "close a ticket thread (posts optional reason, then locks + archives)",
        destructive: true,
        flags: [
            { name: "threadId", type: "string", required: true, description: "ticket thread id" },
            { name: "reason", type: "string", description: "optional closing message posted to the thread" },
        ],
        examples: [
            "csd ticket:close --threadId 12345 --apply",
            'csd ticket:close --threadId 12345 --reason "Resolved — API key rotated" --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.threadId) throw new Error("ticket:close requires --threadId");
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(flags.threadId);
        if (!thread) throw new Error(`thread ${flags.threadId} not found`);
        if (!thread.isThread?.()) throw new Error(`channel ${flags.threadId} is not a thread`);
        const reasonSuffix = flags.reason ? ` — ${flags.reason}` : "";
        return {
            action: "close ticket",
            threadId: flags.threadId,
            threadName: thread.name,
            wasArchived: Boolean(thread.archived),
            wasLocked: Boolean(thread.locked),
            reason: flags.reason ?? null,
            description: `close ticket <#${flags.threadId}>${reasonSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(plan.threadId);
        if (plan.reason) {
            await thread.send({ content: `🎫 Ticket closed — ${plan.reason}` });
        }
        if (!plan.wasLocked) await thread.setLocked(true, "ticket:close");
        if (!plan.wasArchived) await thread.setArchived(true, "ticket:close");
        return {
            result: { threadId: plan.threadId, locked: true, archived: true },
            inverse: {
                verb: "thread:archive",
                args: { id: plan.threadId, unarchive: true },
            },
            summary: `closed ticket <#${plan.threadId}>`,
        };
    },
});
