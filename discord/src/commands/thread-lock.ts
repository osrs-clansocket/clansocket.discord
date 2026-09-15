import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "thread:lock",
        summary: "lock a thread (only mods can post), or unlock with --unlock",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "unlock", type: "boolean", description: "unlock instead of lock" },
            { name: "reason", type: "string", description: "audit-log reason" },
        ],
        examples: ["csd thread:lock --id 12345 --apply", "csd thread:lock --id 12345 --unlock --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("thread:lock requires --id");
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(flags.id);
        if (!thread) throw new Error(`thread ${flags.id} not found`);
        if (!thread.isThread?.()) throw new Error(`channel ${flags.id} is not a thread (type ${thread.type})`);
        const wantLocked = !flags.unlock;
        return {
            action: wantLocked ? "lock thread" : "unlock thread",
            id: flags.id,
            name: thread.name,
            currentlyLocked: Boolean(thread.locked),
            wantLocked,
            reason: flags.reason ?? null,
            description: `${wantLocked ? "lock" : "unlock"} thread <#${flags.id}> (${thread.name})`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.currentlyLocked === plan.wantLocked) {
            return {
                result: { id: plan.id, locked: plan.wantLocked, changed: false },
                inverse: null,
                summary: `no-op: thread already ${plan.wantLocked ? "locked" : "unlocked"}`,
            };
        }
        const guild = await bridge.getGuild();
        const thread = await guild.channels.fetch(plan.id);
        await thread.setLocked(plan.wantLocked, plan.reason ?? undefined);
        return {
            result: { id: plan.id, locked: plan.wantLocked, changed: true },
            inverse: { verb: "thread:lock", args: { id: plan.id, unlock: plan.wantLocked } },
            summary: `${plan.wantLocked ? "locked" : "unlocked"} thread <#${plan.id}>`,
        };
    },
});
