import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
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
            "csd role:assign --member 12345 --role 67890 --apply",
            "csd role:assign --member 12345 --role 67890 --add false --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.member) throw new Error("role:assign requires --member");
        if (!flags.role) throw new Error("role:assign requires --role");
        const guild = await bridge.getGuild();
        const member = await guild.members.fetch(flags.member);
        if (!member) throw new Error(`member ${flags.member} not found`);
        const role = await guild.roles.fetch(flags.role);
        if (!role) throw new Error(`role ${flags.role} not found`);
        const add = flags.add !== false && flags.add !== "false";
        const has = member.roles.cache.has(role.id);
        const noop = (add && has) || (!add && !has);
        const action = add ? "add role" : "remove role";
        const verb = add ? "add" : "remove";
        const arrow = add ? "→" : "←";
        const possession = has ? "already has" : "does not have";
        const noopDescription = `no-op: ${member.user.tag} ${possession} role ${role.name}`;
        const actionDescription = `${verb} role ${role.name} ${arrow} ${member.user.tag}`;
        return {
            action,
            memberId: flags.member,
            memberTag: member.user.tag,
            roleId: flags.role,
            roleName: role.name,
            add,
            currentlyHas: has,
            noop,
            description: noop ? noopDescription : actionDescription,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.noop) {
            return {
                result: { memberId: plan.memberId, roleId: plan.roleId, changed: false },
                inverse: null,
                summary: plan.description,
            };
        }
        const guild = await bridge.getGuild();
        const member = await guild.members.fetch(plan.memberId);
        if (plan.add) {
            await member.roles.add(plan.roleId, "csd role:assign add");
        } else {
            await member.roles.remove(plan.roleId, "csd role:assign remove");
        }
        const pastVerb = plan.add ? "added" : "removed";
        const arrow = plan.add ? "→" : "←";
        return {
            result: {
                memberId: plan.memberId,
                roleId: plan.roleId,
                changed: true,
                action: pastVerb,
            },
            inverse: { verb: "role:assign", args: { member: plan.memberId, role: plan.roleId, add: !plan.add } },
            summary: `${pastVerb} role ${plan.roleName} ${arrow} ${plan.memberTag}`,
        };
    },
});
