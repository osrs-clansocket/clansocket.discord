import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "thread:unpin",
        summary: "unpin a thread from its forum/media parent channel",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "reason", type: "string", description: "audit-log reason" },
        ],
        examples: ["csd thread:unpin --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("thread:unpin requires --id");
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(flags.id);
        if (!thread) throw new Error(`thread ${flags.id} not found`);
        if (!thread.isThread?.()) throw new Error(`channel ${flags.id} is not a thread`);
        return {
            action: "unpin thread",
            id: flags.id,
            name: thread.name,
            reason: flags.reason ?? null,
            description: `unpin thread <#${flags.id}> (${thread.name})`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(plan.id);
        await thread.unpin(plan.reason ?? undefined);
        return {
            result: { id: plan.id, pinned: false },
            inverse: { verb: "thread:pin", args: { id: plan.id } },
            summary: `unpinned thread <#${plan.id}>`,
        };
    },
});
