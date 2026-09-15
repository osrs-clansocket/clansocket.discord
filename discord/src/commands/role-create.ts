import { encodePermissions } from "../bridge/permissions-encoder.ts";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "role:create",
        summary: "create a new role (perms by name, not bitfield)",
        destructive: true,
        flags: [
            {
                name: "name",
                type: "string",
                required: true,
                description: "role name (TitleCase per workspace convention)",
            },
            { name: "color", type: "string", description: "hex color, e.g. #5865F2" },
            {
                name: "perms",
                type: "string",
                description: "comma-separated permission names, e.g. ManageMessages,KickMembers",
            },
            { name: "hoist", type: "boolean", description: "display role separately in member list" },
            { name: "mentionable", type: "boolean", description: "allow @mentioning the role" },
            { name: "position", type: "number", description: "role position (lower = lower in hierarchy)" },
        ],
        examples: [
            'csd role:create --name "Verified User" --color "#5865F2"',
            'csd role:create --name "Mod" --color "#ED4245" --perms "ManageMessages,KickMembers,BanMembers" --hoist true --apply',
        ],
    },
    async plan({ bridge: _bridge, flags }) {
        if (!flags.name) throw new Error("role:create requires --name");
        const permsBits = encodePermissions(flags.perms ?? null);
        const colorSuffix = flags.color ? ` color=${flags.color}` : "";
        const permsSuffix = flags.perms ? ` perms=${flags.perms}` : "";
        return {
            action: "create role",
            name: flags.name,
            color: flags.color ?? null,
            permsBits: permsBits.toString(),
            permsNames: flags.perms ?? "",
            hoist: flags.hoist === true || flags.hoist === "true",
            mentionable: flags.mentionable === true || flags.mentionable === "true",
            position: flags.position !== undefined && flags.position !== null ? Number(flags.position) : null,
            description: `create role "${flags.name}"${colorSuffix}${permsSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const opts: Record<string, any> = {
            name: plan.name,
            permissions: BigInt(plan.permsBits),
            hoist: plan.hoist,
            mentionable: plan.mentionable,
        };
        if (plan.color) opts.color = plan.color;
        if (plan.position !== undefined && plan.position !== null) opts.position = plan.position;
        const role = await guild.roles.create(opts);
        return {
            result: { id: role.id, name: role.name, color: role.hexColor, position: role.position },
            inverse: { verb: "role:delete", args: { id: role.id } },
            summary: `created role <@&${role.id}> \`${role.id}\``,
        };
    },
});
