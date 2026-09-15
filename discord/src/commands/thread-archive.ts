import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "thread:archive",
        summary: "archive (close) a thread, or unarchive it with --unarchive",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "unarchive", type: "boolean", description: "reopen instead of archive" },
            { name: "reason", type: "string", description: "audit-log reason" },
        ],
        examples: ["csd thread:archive --id 12345 --apply", "csd thread:archive --id 12345 --unarchive --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("thread:archive requires --id");
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(flags.id);
        if (!thread) throw new Error(`thread ${flags.id} not found`);
        if (!thread.isThread?.()) throw new Error(`channel ${flags.id} is not a thread (type ${thread.type})`);
        const wantArchived = !flags.unarchive;
        return {
            action: wantArchived ? "archive thread" : "unarchive thread",
            id: flags.id,
            name: thread.name,
            currentlyArchived: Boolean(thread.archived),
            wantArchived,
            reason: flags.reason ?? null,
            description: `${wantArchived ? "archive" : "unarchive"} thread <#${flags.id}> (${thread.name})`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.currentlyArchived === plan.wantArchived) {
            return {
                result: { id: plan.id, archived: plan.wantArchived, changed: false },
                inverse: null,
                summary: `no-op: thread already ${plan.wantArchived ? "archived" : "open"}`,
            };
        }
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(plan.id);
        await thread.setArchived(plan.wantArchived, plan.reason ?? undefined);
        return {
            result: { id: plan.id, archived: plan.wantArchived, changed: true },
            inverse: { verb: "thread:archive", args: { id: plan.id, unarchive: plan.wantArchived } },
            summary: `${plan.wantArchived ? "archived" : "unarchived"} thread <#${plan.id}>`,
        };
    },
});
