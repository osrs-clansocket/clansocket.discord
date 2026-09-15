import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "thread:remove-member",
        summary: "remove a member from a thread",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "user", type: "string", required: true, description: "user id to remove" },
        ],
        examples: ["csd thread:remove-member --id 12345 --user 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("thread:remove-member requires --id");
        if (!flags.user) throw new Error("thread:remove-member requires --user");
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(flags.id);
        if (!thread) throw new Error(`thread ${flags.id} not found`);
        if (!thread.isThread?.()) throw new Error(`channel ${flags.id} is not a thread`);
        return {
            action: "remove member from thread",
            threadId: flags.id,
            threadName: thread.name,
            userId: flags.user,
            description: `remove user ${flags.user} from thread <#${flags.id}>`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(plan.threadId);
        await thread.members.remove(plan.userId);
        return {
            result: { threadId: plan.threadId, userId: plan.userId, removed: true },
            inverse: { verb: "thread:add-member", args: { id: plan.threadId, user: plan.userId } },
            summary: `removed <@${plan.userId}> from thread <#${plan.threadId}>`,
        };
    },
});
