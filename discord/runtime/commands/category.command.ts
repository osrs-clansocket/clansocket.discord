import { ChannelType, RESTJSONErrorCodes, type Guild } from "discord.js";
import { absentOn } from "../adapters/bridge.adapter.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { tagChannel } from "../../core/formatters/markup.formatter.ts";
import { FieldEdit, flagBoolean, isPresent, noOpEditResult, requireNamed } from "../../core/rules/difference.rule.ts";
import { creationRights, rightsOf } from "../../core/rules/permission.rule.ts";
import { fetchCategoryRights, fetchChannel, fetchPlacedChannel } from "../readers/guild.reader.ts";
import { needsPreview } from "../resolvers/setting.resolver.ts";
import type { NamedEntity } from "../../core/types/difference.types.ts";

export const categoryCreate = defineVerb({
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
            { name: "rights", type: "string", description: "JSON array of overwrites" },
        ],
        examples: [
            'csdiscord category:create --name "📢Updates"',
            'csdiscord category:create --name "🛟Support" --position 1 --apply',
        ],
    },
    async plan({ flags }) {
        if (!flags.name) {
            throw new Error("category:create requires --name");
        }
        const position = isPresent(flags.position) ? Number(flags.position) : null;
        const positionSuffix = position === null ? " at end" : ` at position ${position}`;
        return {
            action: "create category",
            name: flags.name,
            position,
            rights: flags.rights ? rightsOf(flags.rights) : [],
            description: `create category "${flags.name}"${positionSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const cat = await guild.channels.create({
            name: plan.name,
            type: ChannelType.GuildCategory,
            ...(plan.position === null ? {} : { position: plan.position }),
            ...(plan.rights.length > 0 ? { permissionOverwrites: creationRights([], plan.rights) } : {}),
        });
        return {
            result: { id: cat.id, name: cat.name, position: cat.rawPosition },
            inverse: { verb: "category:delete", args: { id: cat.id } },
            summary: `created category ${tagChannel(cat.id)} \`${cat.id}\``,
        };
    },
});

async function fetchCategory(guild: Guild, id: string) {
    const cat = await fetchPlacedChannel(guild, id, "category");
    if (cat.type !== ChannelType.GuildCategory) {
        throw new Error(`channel ${id} is not a category (type ${cat.type})`);
    }
    return cat;
}

export const categoryEdit = defineVerb({
    meta: {
        name: "category:edit",
        summary: "edit category name or position (preserves id and child channels)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "category id" },
            { name: "name", type: "string", description: "new name" },
            { name: "position", type: "number", description: "new position" },
        ],
        examples: [
            'csdiscord category:edit --id 12345 --name "📢News"',
            "csdiscord category:edit --id 12345 --position 2 --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("category:edit requires --id");
        }
        const cat = await fetchCategory(await bridge.getGuild(), flags.id);
        const edit = new FieldEdit<{ name?: string; position?: number }>();
        edit.field("name", flags.name, cat.name);
        edit.field("position", flags.position, cat.rawPosition);
        return {
            action: "edit category",
            id: flags.id,
            currentName: cat.name,
            changes: edit.changes,
            prior: edit.prior,
            description: edit.empty
                ? `no-op on ${cat.name}`
                : `edit category ${cat.name}: ${Object.keys(edit.changes).join(", ")}`,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) {
            return noOpEditResult(plan);
        }
        const cat = await fetchCategory(await bridge.getGuild(), plan.id);
        await cat.edit(plan.changes);
        return {
            result: { id: cat.id, name: cat.name, changed: Object.keys(plan.changes) },
            inverse: { verb: "category:edit", args: { id: plan.id, ...plan.prior } },
            summary: `edited category ${tagChannel(cat.id)}: changed \`${Object.keys(plan.changes).join("`, `")}\``,
        };
    },
});

function childrenOf(guild: Guild, parentId: string) {
    const children = guild.channels.cache.filter((c) => c.parentId === parentId);
    return [...children.values()].map((c) => ({ id: c.id, name: c.name, type: c.type }));
}

function admitChildren(subject: string, count: number, cascade: boolean): void {
    if (count > 0 && !cascade) {
        throw new Error(`${subject} has ${count} children; pass --cascade to delete them too`);
    }
}

async function deleteChildren(guild: Guild, categoryId: string, children: NamedEntity[]): Promise<number> {
    const deleted: string[] = [];
    try {
        for (const child of children) {
            const c = await guild.channels.fetch(child.id).catch(absentOn(RESTJSONErrorCodes.UnknownChannel));
            await c?.delete(`cascade delete via csdiscord category:delete ${categoryId}`);
            deleted.push(...(c ? [`#${child.name} (${child.id})`] : []));
        }
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new Error(`${reason}. Channels already deleted: ${deleted.join(", ") || "none"}`, { cause: err });
    }
    return deleted.length;
}

export const categoryDelete = defineVerb({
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
            {
                name: "deletes",
                type: "string",
                description: "deletes of the preview, required with --cascade --apply",
            },
        ],
        examples: [
            "csdiscord category:delete --id 12345",
            "csdiscord category:delete --id 12345 --cascade --deletes 678,679 --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("category:delete requires --id");
        }
        const guild = await bridge.getGuild();
        const cat = await fetchCategory(guild, flags.id);
        const childIds = childrenOf(guild, cat.id);
        const cascade = flagBoolean(flags.cascade);
        const subject = `category "${cat.name}"`;
        admitChildren(subject, childIds.length, cascade);
        const withChildren = cascade && childIds.length > 0;
        return {
            action: withChildren ? "delete category + children" : "delete category",
            id: flags.id,
            name: cat.name,
            position: cat.rawPosition,
            rights: await fetchCategoryRights(guild, cat.id),
            childCount: childIds.length,
            children: childIds,
            deletes: childIds.map((c) => c.id).join(","),
            cascade,
            description: withChildren ? `delete ${subject} and ${childIds.length} children` : `delete ${subject}`,
        };
    },
    async apply({ bridge, plan, flags }) {
        if (needsPreview(bridge.config)) {
            requireNamed(new Map(plan.children.map((c) => [c.id, `#${c.name}`])), flags.deletes);
        }
        const guild = await bridge.getGuild();
        const childrenDeleted = plan.cascade ? await deleteChildren(guild, plan.id, plan.children) : 0;
        const cat = await fetchChannel(guild, plan.id, "category");
        await cat.delete("csdiscord category:delete");
        const rights = plan.rights.length > 0 ? JSON.stringify(plan.rights) : undefined;
        const restore = { verb: "category:create", args: { name: plan.name, position: plan.position, rights } };
        return {
            result: { id: plan.id, name: plan.name, childrenDeleted },
            inverse: plan.childCount === 0 ? restore : null,
            summary:
                plan.cascade && plan.childCount > 0
                    ? `deleted category \`${plan.name}\` \`${plan.id}\` + ${childrenDeleted} children (no inverse)`
                    : `deleted category \`${plan.name}\` \`${plan.id}\``,
        };
    },
});
