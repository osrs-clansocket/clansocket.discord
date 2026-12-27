import type { GuildBasedChannel } from "discord.js";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { CHANNEL_TYPES, CHANNEL_LABELS, THREAD_LABELS } from "../../core/constants/channel.constants.ts";
import { channelEditOf, channelTypeOf, recreationOf } from "../../core/rules/channel.rule.ts";
import { tagChannel } from "../../core/formatters/markup.formatter.ts";
import { flagBoolean, isPresent, noOpEditResult } from "../../core/rules/difference.rule.ts";
import { creationRights, rightsOf } from "../../core/rules/permission.rule.ts";
import type { ChannelEdit } from "../../core/types/difference.types.ts";
import { fetchCategoryRights, fetchChannel, fetchExactRights } from "../readers/guild.reader.ts";

const LIST_LABELS: Record<number, string> = { ...CHANNEL_LABELS, ...THREAD_LABELS };

export const channelCreate = defineVerb({
    meta: {
        name: "channel:create",
        summary: "create a new channel under an optional parent category",
        destructive: true,
        flags: [
            {
                name: "name",
                type: "string",
                required: true,
                description: "channel name (emoji-prefixed lowercase-kebab per workspace convention)",
            },
            {
                name: "type",
                type: "string",
                default: "text",
                description: `one of: ${Object.keys(CHANNEL_TYPES).join("|")}`,
            },
            { name: "parent", type: "string", description: "parent category id" },
            { name: "topic", type: "string", description: "channel topic / description" },
            { name: "slowmode", type: "number", description: "slowmode rate-limit in seconds" },
            { name: "nsfw", type: "boolean", description: "mark channel as NSFW" },
            { name: "rights", type: "string", description: "JSON array of overwrites, joined with the category's" },
        ],
        examples: [
            'csdiscord channel:create --name "🚀release-notes" --type text --parent 12345',
            'csdiscord channel:create --name "💡suggestions" --type forum --parent 12345 --apply',
        ],
    },
    async plan({ flags }) {
        if (!flags.name) {
            throw new Error("channel:create requires --name");
        }
        const type = (flags.type ?? "text").toLowerCase();
        channelTypeOf(type);
        const parentSuffix = flags.parent ? ` under category ${flags.parent}` : " at root";
        return {
            action: "create channel",
            name: flags.name,
            type,
            parentId: flags.parent ?? null,
            topic: flags.topic ?? null,
            slowmode: isPresent(flags.slowmode) ? Number(flags.slowmode) : null,
            nsfw: flagBoolean(flags.nsfw),
            rights: flags.rights ? rightsOf(flags.rights) : [],
            description: `create ${type} channel "${flags.name}"${parentSuffix}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const category = plan.rights.length > 0 ? await fetchCategoryRights(guild, plan.parentId) : [];
        const ch = await guild.channels.create({
            name: plan.name,
            type: channelTypeOf(plan.type),
            ...(plan.parentId ? { parent: plan.parentId } : {}),
            ...(plan.topic ? { topic: plan.topic } : {}),
            ...(plan.slowmode === null ? {} : { rateLimitPerUser: plan.slowmode }),
            ...(plan.nsfw ? { nsfw: true } : {}),
            ...(plan.rights.length > 0 ? { permissionOverwrites: creationRights(category, plan.rights) } : {}),
        });
        return {
            result: { id: ch.id, name: ch.name, type: plan.type, parentId: ch.parentId, position: ch.rawPosition },
            inverse: { verb: "channel:delete", args: { id: ch.id } },
            summary: `created ${plan.type} channel ${tagChannel(ch.id)} \`${ch.id}\``,
        };
    },
});

async function editChannel(ch: GuildBasedChannel, changes: Partial<ChannelEdit>): Promise<void> {
    if (ch.isThread()) {
        await ch.edit({
            ...(changes.name === undefined ? {} : { name: changes.name }),
            ...(changes.rateLimitPerUser === undefined ? {} : { rateLimitPerUser: changes.rateLimitPerUser }),
        });
        return;
    }
    await ch.edit(changes);
}

export const channelEdit = defineVerb({
    meta: {
        name: "channel:edit",
        summary:
            "edit channel properties (name, topic, slowmode, nsfw, position, parent, type, forum tags/reaction/sort/layout)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "channel id" },
            { name: "name", type: "string", description: "new name" },
            { name: "topic", type: "string", description: "new topic" },
            { name: "slowmode", type: "number", description: "new slowmode rate-limit in seconds" },
            { name: "nsfw", type: "boolean", description: "mark NSFW" },
            { name: "position", type: "number", description: "new position" },
            { name: "parent", type: "string", description: 'new parent category id (or "null" to detach)' },
            {
                name: "type",
                type: "string",
                description: "convert channel type (text↔announcement supported in-place; others require recreate)",
            },
            {
                name: "tags",
                type: "string",
                description: "forum tags: JSON array [{name, emoji?:{id,name}, moderated?}]",
            },
            {
                name: "defaultReaction",
                type: "string",
                description: "forum default reaction: JSON {id?, name?} (unicode: name=emoji), or null for none",
            },
            { name: "defaultSort", type: "string", description: "forum sort: latest | creation | null for none" },
            { name: "defaultLayout", type: "string", description: "forum layout: list | gallery | notset" },
        ],
        examples: [
            'csdiscord channel:edit --id 12345 --topic "release notes only"',
            "csdiscord channel:edit --id 12345 --type announcement --apply",
            'csdiscord channel:edit --id 12345 --defaultReaction \'{"name":"👍"}\' --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("channel:edit requires --id");
        }
        const ch = await fetchChannel(await bridge.getGuild(), flags.id);
        const edit = channelEditOf(flags, ch);
        const changed = Object.keys(edit.changes).join(", ");
        return {
            action: "edit channel",
            id: flags.id,
            currentName: ch.name,
            changes: edit.changes,
            prior: edit.prior,
            description: edit.empty ? `no-op on ${ch.name}` : `edit #${ch.name}: ${changed}`,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) {
            return noOpEditResult(plan);
        }
        const ch = await fetchChannel(await bridge.getGuild(), plan.id);
        await editChannel(ch, plan.changes);
        return {
            result: { id: ch.id, name: ch.name, changed: Object.keys(plan.changes) },
            inverse: { verb: "channel:edit", args: { id: plan.id, ...plan.prior } },
            summary: `edited ${tagChannel(ch.id)}: changed \`${Object.keys(plan.changes).join("`, `")}\``,
        };
    },
});

async function heldMessageCount(ch: GuildBasedChannel): Promise<number | null> {
    try {
        if (ch.isThreadOnly()) {
            const [active, archived] = await Promise.all([ch.threads.fetchActive(), ch.threads.fetchArchived()]);
            return active.threads.size + archived.threads.size;
        }
        return ch.isTextBased() ? (await ch.messages.fetch({ limit: 1 })).size : 0;
    } catch {
        return null;
    }
}

function historyNoteOf(messageCount: number | null): string {
    if (messageCount === null) {
        return " (its message history could not be read: inverse will not restore the channel or its messages)";
    }
    return messageCount > 0 ? " (has message history: inverse will not restore messages)" : "";
}

export const channelDelete = defineVerb({
    meta: {
        name: "channel:delete",
        summary: "delete a channel (inverse restores its place and rights; message history NOT restored)",
        destructive: true,
        flags: [{ name: "id", type: "string", required: true, description: "channel id" }],
        examples: ["csdiscord channel:delete --id 12345", "csdiscord channel:delete --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("channel:delete requires --id");
        }
        const guild = await bridge.getGuild();
        const ch = await fetchChannel(guild, flags.id);
        const messageCount = await heldMessageCount(ch);
        return {
            action: "delete channel",
            id: flags.id,
            name: ch.name,
            type: CHANNEL_LABELS[ch.type] ?? "text",
            parentId: ch.parentId ?? null,
            topic: "topic" in ch ? (ch.topic ?? null) : null,
            slowmode: "rateLimitPerUser" in ch ? (ch.rateLimitPerUser ?? null) : null,
            nsfw: "nsfw" in ch ? ch.nsfw : false,
            rights: await fetchExactRights(guild, ch),
            messageCount,
            description: `delete #${ch.name}${historyNoteOf(messageCount)}`,
        };
    },
    async apply({ bridge, plan }) {
        const ch = await fetchChannel(await bridge.getGuild(), plan.id);
        await ch.delete("csdiscord channel:delete");
        const canRestore = plan.messageCount === 0;
        const kept = plan.messageCount === null ? "its message history could not be read" : "it had message history";
        return {
            result: { id: plan.id, name: plan.name },
            inverse: canRestore ? recreationOf(plan) : null,
            summary: canRestore
                ? `deleted channel \`${plan.name}\` \`${plan.id}\` (topology-restorable)`
                : `deleted channel \`${plan.name}\` \`${plan.id}\` (no inverse: ${kept})`,
        };
    },
});

export const channelList = defineVerb({
    meta: {
        name: "channel:list",
        summary: "list every channel in the guild with id, name, type, parent category, position",
        destructive: false,
        flags: [{ name: "pretty", type: "boolean", description: "pretty-print JSON output" }],
        examples: ["csdiscord channel:list", "csdiscord channel:list --pretty"],
    },
    async run({ bridge }) {
        const guild = await bridge.getGuild();
        const all = await guild.channels.fetch();
        return [...all.values()]
            .filter(isPresent)
            .sort((a, b) => a.rawPosition - b.rawPosition)
            .map((c) => ({
                id: c.id,
                name: c.name,
                type: LIST_LABELS[c.type] ?? `unknown(${c.type})`,
                parentId: c.parentId ?? null,
                position: c.rawPosition,
            }));
    },
});
