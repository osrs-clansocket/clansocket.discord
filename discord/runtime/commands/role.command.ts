import { encodePermissions, decodePermissions } from "../../core/converters/permission.converter.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { tagRole } from "../../core/formatters/markup.formatter.ts";
import { flagBoolean, isPresent, noOpEditResult } from "../../core/rules/difference.rule.ts";
import { roleOverwritesOf } from "../../core/rules/permission.rule.ts";
import { diffRole, hexColorOf, roleEditOptions, roleRecreationOf } from "../../core/rules/role.rule.ts";
import { fetchRole, fetchRoleOverwrites } from "../readers/guild.reader.ts";
import { placeRole } from "../writers/role.writer.ts";

export const roleCreate = defineVerb({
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
            { name: "color", type: "string", description: "hex color, such as #5865F2" },
            {
                name: "perms",
                type: "string",
                description: "comma-separated permission names, such as ManageMessages,KickMembers",
            },
            { name: "hoist", type: "boolean", description: "display role separately in member list" },
            { name: "mentionable", type: "boolean", description: "allow @mentioning the role" },
            { name: "position", type: "number", description: "role position (lower = lower in hierarchy)" },
            { name: "overwrites", type: "string", description: "JSON array of the role's overwrites by channel" },
        ],
        examples: [
            'csdiscord role:create --name "Verified User" --color "#5865F2"',
            'csdiscord role:create --name "Mod" --color "#ED4245" --perms "ManageMessages,KickMembers,BanMembers" --hoist true --apply',
        ],
    },
    async plan({ flags }) {
        if (!flags.name) {
            throw new Error("role:create requires --name");
        }
        const permsBits = encodePermissions(flags.perms ?? null);
        const color = hexColorOf(flags.color) ?? null;
        const colorSuffix = color ? ` color=${color}` : "";
        const permsSuffix = flags.perms ? ` perms=${flags.perms}` : "";
        return {
            action: "create role",
            name: flags.name,
            color,
            permsBits: permsBits.toString(),
            permsNames: flags.perms ?? "",
            hoist: flagBoolean(flags.hoist),
            mentionable: flagBoolean(flags.mentionable),
            position: isPresent(flags.position) ? Number(flags.position) : null,
            overwrites: flags.overwrites ? roleOverwritesOf(flags.overwrites) : [],
            description: `create role "${flags.name}"${colorSuffix}${permsSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const role = await guild.roles.create({
            name: plan.name,
            permissions: BigInt(plan.permsBits),
            hoist: plan.hoist,
            mentionable: plan.mentionable,
            ...(plan.color ? { colors: { primaryColor: plan.color } } : {}),
        });
        const missed = await placeRole(bridge, role, plan);
        const loss = missed.length > 0 ? ` (not set: ${missed.join("; ")})` : "";
        return {
            result: { id: role.id, name: role.name, color: role.hexColor, position: role.position, missed },
            inverse: { verb: "role:delete", args: { id: role.id } },
            summary: `created role ${tagRole(role.id)} \`${role.id}\`${loss}`,
        };
    },
});

function editDescriptionOf(name: string, changed: string[]): string {
    return changed.length === 0 ? `no-op on ${name}` : `edit role ${name}: ${changed.join(", ")}`;
}

export const roleEdit = defineVerb({
    meta: {
        name: "role:edit",
        summary: "edit role name, color, perms, hoist, or mentionable",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "role id" },
            { name: "name", type: "string", description: "new name" },
            { name: "color", type: "string", description: "new hex color" },
            { name: "perms", type: "string", description: "new perms (names, replaces existing)" },
            { name: "hoist", type: "boolean", description: "hoist setting" },
            { name: "mentionable", type: "boolean", description: "mentionable setting" },
        ],
        examples: ['csdiscord role:edit --id 12345 --color "#ff0000" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("role:edit requires --id");
        }
        const role = await fetchRole(await bridge.getGuild(), flags.id);
        hexColorOf(flags.color);
        const { changes, prior } = diffRole(flags, role, encodePermissions);
        return {
            action: "edit role",
            id: flags.id,
            currentName: role.name,
            changes,
            prior,
            description: editDescriptionOf(role.name, Object.keys(changes)),
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) {
            return noOpEditResult(plan);
        }
        const role = await fetchRole(await bridge.getGuild(), plan.id);
        await role.edit(roleEditOptions(plan.changes));
        return {
            result: { id: role.id, name: role.name, changed: Object.keys(plan.changes) },
            inverse: { verb: "role:edit", args: { id: plan.id, ...plan.prior } },
            summary: `edited role ${tagRole(plan.id)}: changed \`${Object.keys(plan.changes).join("`, `")}\``,
        };
    },
});

function memberSuffixOf(count: number): string {
    return count > 0 ? ` (carried by ${count} member(s): assignments will not be restored on inverse)` : "";
}

export const roleDelete = defineVerb({
    meta: {
        name: "role:delete",
        summary: "delete a role (inverse restores role; member assignments NOT restored)",
        destructive: true,
        flags: [{ name: "id", type: "string", required: true, description: "role id" }],
        examples: ["csdiscord role:delete --id 12345", "csdiscord role:delete --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("role:delete requires --id");
        }
        const guild = await bridge.getGuild();
        const role = await fetchRole(guild, flags.id);
        await guild.members.fetch();
        const memberCount = guild.members.cache.filter((m) => m.roles.cache.has(role.id)).size;
        return {
            action: "delete role",
            id: flags.id,
            name: role.name,
            color: role.hexColor,
            permsBits: role.permissions.bitfield.toString(),
            hoist: role.hoist,
            mentionable: role.mentionable,
            position: role.position,
            overwrites: await fetchRoleOverwrites(guild, role.id),
            memberCount,
            description: `delete role "${role.name}"${memberSuffixOf(memberCount)}`,
        };
    },
    async apply({ bridge, plan }) {
        const role = await fetchRole(await bridge.getGuild(), plan.id);
        await role.delete("csdiscord role:delete");
        const canRestore = plan.memberCount === 0;
        const state = canRestore ? "restorable" : "no inverse: it had members";
        return {
            result: { id: plan.id, name: plan.name },
            inverse: canRestore ? roleRecreationOf(plan) : null,
            summary: `deleted role \`${plan.name}\` \`${plan.id}\` (${state})`,
        };
    },
});

export const roleList = defineVerb({
    meta: {
        name: "role:list",
        summary: "list every role in the guild with id, name, color, position, permissions",
        destructive: false,
        flags: [
            { name: "pretty", type: "boolean", description: "pretty-print JSON output" },
            { name: "decoded", type: "boolean", description: "include permissions as named array (slower)" },
        ],
        examples: ["csdiscord role:list", "csdiscord role:list --decoded --pretty"],
    },
    async run({ bridge, flags }) {
        const guild = await bridge.getGuild();
        const all = await guild.roles.fetch();
        return [...all.values()]
            .sort((a, b) => b.position - a.position)
            .map((r) => ({
                id: r.id,
                name: r.name,
                color: r.hexColor,
                position: r.position,
                mentionable: r.mentionable,
                hoist: r.hoist,
                managed: r.managed,
                permissions: r.permissions.bitfield.toString(),
                ...(flags.decoded ? { permissionsDecoded: decodePermissions(r.permissions.bitfield) } : {}),
            }));
    },
});

export const rolePosition = defineVerb({
    meta: {
        name: "role:position",
        summary: "move a role up or down the hierarchy",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "role id" },
            {
                name: "position",
                type: "number",
                required: true,
                description: "new position (0 = lowest, higher = above other roles)",
            },
        ],
        examples: ["csdiscord role:position --id 12345 --position 5 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id || flags.position === undefined) {
            throw new Error("role:position requires --id and --position");
        }
        const role = await fetchRole(await bridge.getGuild(), flags.id);
        const newPos = flags.position;
        return {
            action: "reposition role",
            id: flags.id,
            name: role.name,
            currentPosition: role.position,
            newPosition: newPos,
            description: `move role "${role.name}" from position ${role.position} to ${newPos}`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.currentPosition === plan.newPosition) {
            return {
                result: { id: plan.id, name: plan.name, position: plan.currentPosition },
                inverse: null,
                summary: `no-op: role ${plan.name} already at position ${plan.currentPosition}`,
            };
        }
        const role = await fetchRole(await bridge.getGuild(), plan.id);
        await role.setPosition(plan.newPosition);
        return {
            result: { id: role.id, name: role.name, position: role.position },
            inverse: { verb: "role:position", args: { id: plan.id, position: plan.currentPosition } },
            summary: `moved role ${tagRole(plan.id)} position \`${plan.currentPosition}\` → \`${plan.newPosition}\``,
        };
    },
});
