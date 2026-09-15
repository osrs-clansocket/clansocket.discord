import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "thread:pin",
        summary: "pin a thread to the top of its forum/media parent channel (forum-channel posts only)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "reason", type: "string", description: "audit-log reason" },
        ],
        examples: ["csd thread:pin --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("thread:pin requires --id");
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(flags.id);
        if (!thread) throw new Error(`thread ${flags.id} not found`);
        if (!thread.isThread?.()) throw new Error(`channel ${flags.id} is not a thread`);
        return {
            action: "pin thread",
            id: flags.id,
            name: thread.name,
            reason: flags.reason ?? null,
            description: `pin thread <#${flags.id}> (${thread.name})`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(plan.id);
        await thread.pin(plan.reason ?? undefined);
        return {
            result: { id: plan.id, pinned: true },
            inverse: { verb: "thread:unpin", args: { id: plan.id } },
            summary: `pinned thread <#${plan.id}>`,
        };
    },
});
