import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";
import { diffField, diffNumberField, noOpEditResult } from "../applier/diff-helpers.ts";

export default defineVerb({
    meta: {
        name: "category:edit",
        summary: "edit category name or position (preserves id and child channels)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "category id" },
            { name: "name", type: "string", description: "new name" },
            { name: "position", type: "number", description: "new position" },
        ],
        examples: ['csd category:edit --id 12345 --name "📢News"', "csd category:edit --id 12345 --position 2 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("category:edit requires --id");
        const guild = await bridge.getGuild();
        const cat = await guild.channels.fetch(flags.id);
        if (!cat) throw new Error(`category ${flags.id} not found`);
        if (cat.type !== ChannelType.GuildCategory) {
            throw new Error(`channel ${flags.id} is not a category (type ${cat.type})`);
        }
        const changes: Record<string, any> = {};
        const prior: Record<string, any> = {};
        diffField(changes, prior, "name", flags.name, cat.name);
        diffNumberField(changes, prior, "position", flags.position, cat.rawPosition);
        return {
            action: "edit category",
            id: flags.id,
            currentName: cat.name,
            changes,
            prior,
            description:
                Object.keys(changes).length === 0
                    ? `no-op on ${cat.name}`
                    : `edit category ${cat.name}: ${Object.keys(changes).join(", ")}`,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) return noOpEditResult(plan);
        const guild = await bridge.getGuild();
        const cat = await guild.channels.fetch(plan.id);
        await cat.edit(plan.changes);
        return {
            result: { id: cat.id, name: cat.name, changed: Object.keys(plan.changes) },
            inverse: { verb: "category:edit", args: { id: plan.id, ...plan.prior } },
            summary: `edited category <#${cat.id}> — changed: \`${Object.keys(plan.changes).join("`, `")}\``,
        };
    },
});
