import { defineVerb } from "../../core/registries/verb.registry.ts";
import { tagChannel, tagUser } from "../../core/formatters/markup.formatter.ts";
import { fetchRole } from "../readers/guild.reader.ts";
import { fetchThread } from "./thread.command.ts";

interface AssignResult {
    memberId: string;
    roleId: string;
    changed: boolean;
    action?: string;
}

function assignText(memberTag: string, roleName: string, add: boolean, has: boolean): string {
    if (add === has) {
        return `no-op: ${memberTag} ${has ? "already has" : "does not have"} role ${roleName}`;
    }
    return `${add ? "add" : "remove"} role ${roleName} ${add ? "→" : "←"} ${memberTag}`;
}

export const roleAssign = defineVerb({
    meta: {
        name: "role:assign",
        summary: "add or remove a role from a member",
        destructive: true,
        flags: [
            { name: "member", type: "string", required: true, description: "member user id" },
            { name: "role", type: "string", required: true, description: "role id" },
            { name: "add", type: "boolean", default: true, description: "true to add, false to remove" },
        ],
        examples: [
            "csdiscord role:assign --member 12345 --role 67890 --apply",
            "csdiscord role:assign --member 12345 --role 67890 --add false --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.member || !flags.role) {
            throw new Error("role:assign requires --member and --role");
        }
        const guild = await bridge.getGuild();
        const member = await guild.members.fetch(flags.member);
        const role = await fetchRole(guild, flags.role);
        const add = flags.add !== false;
        const has = member.roles.cache.has(role.id);
        return {
            action: add ? "add role" : "remove role",
            memberId: flags.member,
            memberTag: member.user.tag,
            roleId: flags.role,
            roleName: role.name,
            add,
            currentlyHas: has,
            noop: add === has,
            description: assignText(member.user.tag, role.name, add, has),
        };
    },
    async apply({ bridge, plan }) {
        if (plan.noop) {
            const unchanged: AssignResult = { memberId: plan.memberId, roleId: plan.roleId, changed: false };
            return { result: unchanged, inverse: null, summary: plan.description };
        }
        const guild = await bridge.getGuild();
        const member = await guild.members.fetch(plan.memberId);
        if (plan.add) {
            await member.roles.add(plan.roleId, "csdiscord role:assign add");
        } else {
            await member.roles.remove(plan.roleId, "csdiscord role:assign remove");
        }
        const action = plan.add ? "added" : "removed";
        const changed: AssignResult = { memberId: plan.memberId, roleId: plan.roleId, changed: true, action };
        return {
            result: changed,
            inverse: { verb: "role:assign", args: { member: plan.memberId, role: plan.roleId, add: !plan.add } },
            summary: `${action} role ${plan.roleName} ${plan.add ? "→" : "←"} ${plan.memberTag}`,
        };
    },
});

export const participantAdd = defineVerb({
    meta: {
        name: "thread:add-member",
        summary:
            "add a member to a thread (typically used for private threads: anyone with channel access can join a public thread)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "user", type: "string", required: true, description: "user id to add" },
        ],
        examples: ["csdiscord thread:add-member --id 12345 --user 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id || !flags.user) {
            throw new Error("thread:add-member requires --id and --user");
        }
        const thread = await fetchThread(bridge, flags.id);
        return {
            action: "add member to thread",
            threadId: flags.id,
            threadName: thread.name,
            userId: flags.user,
            description: `add user ${flags.user} to thread ${tagChannel(flags.id)}`,
        };
    },
    async apply({ bridge, plan }) {
        const thread = await fetchThread(bridge, plan.threadId);
        await thread.members.add(plan.userId);
        return {
            result: { threadId: plan.threadId, userId: plan.userId, added: true },
            inverse: { verb: "thread:remove-member", args: { id: plan.threadId, user: plan.userId } },
            summary: `added ${tagUser(plan.userId)} to thread ${tagChannel(plan.threadId)}`,
        };
    },
});

export const participantRemove = defineVerb({
    meta: {
        name: "thread:remove-member",
        summary: "remove a member from a thread",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "thread id" },
            { name: "user", type: "string", required: true, description: "user id to remove" },
        ],
        examples: ["csdiscord thread:remove-member --id 12345 --user 67890 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id || !flags.user) {
            throw new Error("thread:remove-member requires --id and --user");
        }
        const thread = await fetchThread(bridge, flags.id);
        return {
            action: "remove member from thread",
            threadId: flags.id,
            threadName: thread.name,
            userId: flags.user,
            description: `remove user ${flags.user} from thread ${tagChannel(flags.id)}`,
        };
    },
    async apply({ bridge, plan }) {
        const thread = await fetchThread(bridge, plan.threadId);
        await thread.members.remove(plan.userId);
        return {
            result: { threadId: plan.threadId, userId: plan.userId, removed: true },
            inverse: { verb: "thread:add-member", args: { id: plan.threadId, user: plan.userId } },
            summary: `removed ${tagUser(plan.userId)} from thread ${tagChannel(plan.threadId)}`,
        };
    },
});
