import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "category:create",
        summary: "create a new category in the guild",
        destructive: true,
        flags: [
            {
                name: "name",
                type: "string",
                required: true,
                description: "category name (emoji-prefixed Title Case per workspace convention)",
            },
            { name: "position", type: "number", description: "category position; defaults to end" },
        ],
        examples: [
            'csd category:create --name "📢Updates"',
            'csd category:create --name "🛟Support" --position 1 --apply',
        ],
    },
    async plan({ bridge: _bridge, flags }) {
        if (!flags.name) throw new Error("category:create requires --name");
        const hasPosition = flags.position !== undefined && flags.position !== null;
        const positionSuffix = hasPosition ? ` at position ${flags.position}` : " at end";
        return {
            action: "create category",
            name: flags.name,
            position: hasPosition ? Number(flags.position) : null,
            description: `create category "${flags.name}"${positionSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const opts: Record<string, any> = { name: plan.name, type: ChannelType.GuildCategory };
        if (plan.position !== undefined && plan.position !== null) opts.position = plan.position;
        const cat = await guild.channels.create(opts);
        return {
            result: { id: cat.id, name: cat.name, position: cat.rawPosition },
            inverse: { verb: "category:delete", args: { id: cat.id } },
            summary: `created category <#${cat.id}> \`${cat.id}\``,
        };
    },
});
