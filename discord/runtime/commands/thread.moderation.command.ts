import { defineVerb } from "../../core/registries/verb.registry.ts";
import type { VerbFlag } from "../../core/types/verb.types.ts";
import { tagChannel } from "../../core/formatters/markup.formatter.ts";
import { fetchThread } from "./thread.command.ts";

const ID_FLAG = { name: "id", type: "string", required: true, description: "thread id" } as const satisfies VerbFlag;
const REASON_FLAG = { name: "reason", type: "string", description: "audit-log reason" } as const satisfies VerbFlag;

export const threadLock = defineVerb({
    meta: {
        name: "thread:lock",
        summary: "lock a thread (only mods can post), or unlock with --unlock",
        destructive: true,
        flags: [ID_FLAG, { name: "unlock", type: "boolean", description: "unlock instead of lock" }, REASON_FLAG],
        examples: ["csdiscord thread:lock --id 12345 --apply", "csdiscord thread:lock --id 12345 --unlock --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("thread:lock requires --id");
        }
        const thread = await fetchThread(bridge, flags.id);
        const wantLocked = !flags.unlock;
        return {
            action: wantLocked ? "lock thread" : "unlock thread",
            id: flags.id,
            name: thread.name,
            currentlyLocked: Boolean(thread.locked),
            wantLocked,
            reason: flags.reason ?? null,
            description: `${wantLocked ? "lock" : "unlock"} thread ${tagChannel(flags.id)} (${thread.name})`,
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
        const thread = await fetchThread(bridge, plan.id);
        await thread.setLocked(plan.wantLocked, plan.reason ?? undefined);
        return {
            result: { id: plan.id, locked: plan.wantLocked, changed: true },
            inverse: { verb: "thread:lock", args: { id: plan.id, unlock: plan.wantLocked } },
            summary: `${plan.wantLocked ? "locked" : "unlocked"} thread ${tagChannel(plan.id)}`,
        };
    },
});

export const threadArchive = defineVerb({
    meta: {
        name: "thread:archive",
        summary: "archive (close) a thread, or unarchive it with --unarchive",
        destructive: true,
        flags: [ID_FLAG, { name: "unarchive", type: "boolean", description: "reopen instead of archive" }, REASON_FLAG],
        examples: [
            "csdiscord thread:archive --id 12345 --apply",
            "csdiscord thread:archive --id 12345 --unarchive --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("thread:archive requires --id");
        }
        const thread = await fetchThread(bridge, flags.id);
        const wantArchived = !flags.unarchive;
        return {
            action: wantArchived ? "archive thread" : "unarchive thread",
            id: flags.id,
            name: thread.name,
            currentlyArchived: Boolean(thread.archived),
            wantArchived,
            reason: flags.reason ?? null,
            description: `${wantArchived ? "archive" : "unarchive"} thread ${tagChannel(flags.id)} (${thread.name})`,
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
        const thread = await fetchThread(bridge, plan.id);
        await thread.setArchived(plan.wantArchived, plan.reason ?? undefined);
        return {
            result: { id: plan.id, archived: plan.wantArchived, changed: true },
            inverse: { verb: "thread:archive", args: { id: plan.id, unarchive: plan.wantArchived } },
            summary: `${plan.wantArchived ? "archived" : "unarchived"} thread ${tagChannel(plan.id)}`,
        };
    },
});

export const threadPin = defineVerb({
    meta: {
        name: "thread:pin",
        summary: "pin a thread to the top of its forum/media parent channel (forum-channel posts only)",
        destructive: true,
        flags: [ID_FLAG, REASON_FLAG],
        examples: ["csdiscord thread:pin --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("thread:pin requires --id");
        }
        const thread = await fetchThread(bridge, flags.id);
        return {
            action: "pin thread",
            id: flags.id,
            name: thread.name,
            reason: flags.reason ?? null,
            description: `pin thread ${tagChannel(flags.id)} (${thread.name})`,
        };
    },
    async apply({ bridge, plan }) {
        const thread = await fetchThread(bridge, plan.id);
        await thread.pin(plan.reason ?? undefined);
        return {
            result: { id: plan.id, pinned: true },
            inverse: { verb: "thread:unpin", args: { id: plan.id } },
            summary: `pinned thread ${tagChannel(plan.id)}`,
        };
    },
});

export const threadUnpin = defineVerb({
    meta: {
        name: "thread:unpin",
        summary: "unpin a thread from its forum/media parent channel",
        destructive: true,
        flags: [ID_FLAG, REASON_FLAG],
        examples: ["csdiscord thread:unpin --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("thread:unpin requires --id");
        }
        const thread = await fetchThread(bridge, flags.id);
        return {
            action: "unpin thread",
            id: flags.id,
            name: thread.name,
            reason: flags.reason ?? null,
            description: `unpin thread ${tagChannel(flags.id)} (${thread.name})`,
        };
    },
    async apply({ bridge, plan }) {
        const thread = await fetchThread(bridge, plan.id);
        await thread.unpin(plan.reason ?? undefined);
        return {
            result: { id: plan.id, pinned: false },
            inverse: { verb: "thread:pin", args: { id: plan.id } },
            summary: `unpinned thread ${tagChannel(plan.id)}`,
        };
    },
});
