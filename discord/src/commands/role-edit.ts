import { encodePermissions } from "../bridge/permissions-encoder.ts";
import { defineVerb } from "../bridge/verb-registry.ts";
import { noOpEditResult } from "../applier/diff-helpers.ts";

export default defineVerb({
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
        examples: ['csd role:edit --id 12345 --color "#ff0000" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("role:edit requires --id");
        const guild = await bridge.getGuild();
        const role = await guild.roles.fetch(flags.id);
        if (!role) throw new Error(`role ${flags.id} not found`);
        const changes: Record<string, any> = {};
        const prior: Record<string, any> = {};
        if (flags.name !== undefined && flags.name !== null && flags.name !== role.name) {
            changes.name = flags.name;
            prior.name = role.name;
        }
        if (flags.color !== undefined && flags.color !== null && flags.color !== role.hexColor) {
            changes.color = flags.color;
            prior.color = role.hexColor;
        }
        if (flags.perms !== undefined && flags.perms !== null) {
            const newBits = encodePermissions(flags.perms);
            if (newBits.toString() !== role.permissions.bitfield.toString()) {
                changes.permissions = newBits;
                prior.perms = role.permissions.bitfield.toString();
            }
        }
        if (flags.hoist !== undefined && flags.hoist !== null) {
            const h = flags.hoist === true || flags.hoist === "true";
            if (h !== role.hoist) {
                changes.hoist = h;
                prior.hoist = role.hoist;
            }
        }
        if (flags.mentionable !== undefined && flags.mentionable !== null) {
            const m = flags.mentionable === true || flags.mentionable === "true";
            if (m !== role.mentionable) {
                changes.mentionable = m;
                prior.mentionable = role.mentionable;
            }
        }
        return {
            action: "edit role",
            id: flags.id,
            currentName: role.name,
            changes: Object.fromEntries(
                Object.entries(changes).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v]),
            ),
            prior,
            description:
                Object.keys(changes).length === 0
                    ? `no-op on ${role.name}`
                    : `edit role ${role.name}: ${Object.keys(changes).join(", ")}`,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) return noOpEditResult(plan);
        const guild = await bridge.getGuild();
        const role = await guild.roles.fetch(plan.id);
        const editOpts: Record<string, any> = { ...plan.changes };
        if (editOpts.permissions) editOpts.permissions = BigInt(editOpts.permissions);
        await role.edit(editOpts);
        return {
            result: { id: role.id, name: role.name, changed: Object.keys(plan.changes) },
            inverse: { verb: "role:edit", args: { id: plan.id, ...plan.prior } },
            summary: `edited role <@&${plan.id}> — changed: \`${Object.keys(plan.changes).join("`, `")}\``,
        };
    },
});
