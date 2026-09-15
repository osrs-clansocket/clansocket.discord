import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "category:delete",
        summary: "delete a category (refuses if children exist unless --cascade)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "category id" },
            {
                name: "cascade",
                type: "boolean",
                description: "also delete child channels (irreversible for those children)",
            },
        ],
        examples: ["csd category:delete --id 12345", "csd category:delete --id 12345 --cascade --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("category:delete requires --id");
        const guild = await bridge.getGuild();
        const cat = await guild.channels.fetch(flags.id);
        if (!cat) throw new Error(`category ${flags.id} not found`);
        if (cat.type !== ChannelType.GuildCategory)
            throw new Error(`channel ${flags.id} is not a category (type=${cat.type})`);
        const children = guild.channels.cache.filter((c) => c.parentId === cat.id);
        const childIds = [...children.values()].map((c) => ({ id: c.id, name: c.name, type: c.type }));
        const cascade = flags.cascade === true || flags.cascade === "true";
        if (childIds.length > 0 && !cascade) {
            throw new Error(
                `category "${cat.name}" has ${childIds.length} children; pass --cascade to delete them too`,
            );
        }
        return {
            action: cascade && childIds.length > 0 ? "delete category + children" : "delete category",
            id: flags.id,
            name: cat.name,
            position: cat.rawPosition,
            childCount: childIds.length,
            children: childIds,
            cascade,
            description:
                cascade && childIds.length > 0
                    ? `delete category "${cat.name}" and ${childIds.length} children`
                    : `delete category "${cat.name}"`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        if (plan.cascade) {
            for (const child of plan.children) {
                const c = await guild.channels.fetch(child.id).catch(() => null);
                if (c) await c.delete(`cascade delete via csd category:delete ${plan.id}`);
            }
        }
        const cat = await guild.channels.fetch(plan.id);
        await cat.delete("csd category:delete");
        const canRestore = plan.childCount === 0;
        return {
            result: { id: plan.id, name: plan.name, childrenDeleted: plan.cascade ? plan.children.length : 0 },
            inverse: canRestore
                ? { verb: "category:create", args: { name: plan.name, position: plan.position } }
                : null,
            summary:
                plan.cascade && plan.childCount > 0
                    ? `deleted category \`${plan.name}\` \`${plan.id}\` + ${plan.childCount} children (no inverse)`
                    : `deleted category \`${plan.name}\` \`${plan.id}\``,
        };
    },
});
