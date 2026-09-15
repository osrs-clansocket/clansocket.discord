import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "thread:add-member",
        summary:
            "add a member to a thread (typically used for private threads — public threads anyone with channel access can join)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "user", type: "string", required: true, description: "user id to add" },
        ],
        examples: ["csd thread:add-member --id 12345 --user 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("thread:add-member requires --id");
        if (!flags.user) throw new Error("thread:add-member requires --user");
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(flags.id);
        if (!thread) throw new Error(`thread ${flags.id} not found`);
        if (!thread.isThread?.()) throw new Error(`channel ${flags.id} is not a thread`);
        return {
            action: "add member to thread",
            threadId: flags.id,
            threadName: thread.name,
            userId: flags.user,
            description: `add user ${flags.user} to thread <#${flags.id}>`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(plan.threadId);
        await thread.members.add(plan.userId);
        return {
            result: { threadId: plan.threadId, userId: plan.userId, added: true },
            inverse: { verb: "thread:remove-member", args: { id: plan.threadId, user: plan.userId } },
            summary: `added <@${plan.userId}> to thread <#${plan.threadId}>`,
        };
    },
});
