import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "role:delete",
        summary: "delete a role (inverse restores role; member assignments NOT restored)",
        destructive: true,
        flags: [{ name: "id", type: "string", required: true, description: "role id" }],
        examples: ["csd role:delete --id 12345", "csd role:delete --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("role:delete requires --id");
        const guild = await bridge.getGuild();
        const role = await guild.roles.fetch(flags.id);
        if (!role) throw new Error(`role ${flags.id} not found`);
        await guild.members.fetch();
        const memberCount = guild.members.cache.filter((m) => m.roles.cache.has(role.id)).size;
        const memberSuffix =
            memberCount > 0
                ? ` (carried by ${memberCount} member(s) — assignments will not be restored on inverse)`
                : "";
        return {
            action: "delete role",
            id: flags.id,
            name: role.name,
            color: role.hexColor,
            permsBits: role.permissions.bitfield.toString(),
            hoist: role.hoist,
            mentionable: role.mentionable,
            position: role.position,
            memberCount,
            description: `delete role "${role.name}"${memberSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const role = await guild.roles.fetch(plan.id);
        await role.delete("csd role:delete");
        const canRestore = plan.memberCount === 0;
        return {
            result: { id: plan.id, name: plan.name },
            inverse: canRestore
                ? {
                      verb: "role:create",
                      args: {
                          name: plan.name,
                          color: plan.color,
                          perms: plan.permsBits,
                          hoist: plan.hoist,
                          mentionable: plan.mentionable,
                      },
                  }
                : null,
            summary: canRestore
                ? `deleted role \`${plan.name}\` \`${plan.id}\` (restorable)`
                : `deleted role \`${plan.name}\` \`${plan.id}\` (no inverse — had members)`,
        };
    },
});
