import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "role:list",
        summary: "list every role in the guild with id, name, color, position, permissions",
        destructive: false,
        flags: [
            { name: "pretty", type: "boolean", description: "pretty-print JSON output" },
            { name: "decoded", type: "boolean", description: "include permissions as named array (slower)" },
        ],
        examples: ["csd role:list", "csd role:list --decoded --pretty"],
    },
    async run({ bridge, flags }) {
        const { decodePermissions } = await import("../bridge/permissions-encoder.ts");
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
