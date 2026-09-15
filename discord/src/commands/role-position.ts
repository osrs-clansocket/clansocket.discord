import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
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
        examples: ["csd role:position --id 12345 --position 5 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("role:position requires --id");
        if (flags.position === undefined || flags.position === null)
            throw new Error("role:position requires --position");
        const guild = await bridge.getGuild();
        const role = await guild.roles.fetch(flags.id);
        if (!role) throw new Error(`role ${flags.id} not found`);
        const newPos = Number(flags.position);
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
        const guild = await bridge.getGuild();
        const role = await guild.roles.fetch(plan.id);
        await role.setPosition(plan.newPosition);
        return {
            result: { id: role.id, name: role.name, position: role.position },
            inverse: { verb: "role:position", args: { id: plan.id, position: plan.currentPosition } },
            summary: `moved role <@&${plan.id}> position \`${plan.currentPosition}\` → \`${plan.newPosition}\``,
        };
    },
});
