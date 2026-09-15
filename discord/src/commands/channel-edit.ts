import { ChannelType } from "discord.js";
import { defineVerb } from "../bridge/verb-registry.ts";
import { diffField, diffBoolField, diffNumberField, noOpEditResult } from "../applier/diff-helpers.ts";
import {
    normalizeSortOrder,
    normalizeForumLayout,
    normalizeTags,
    normalizeReaction,
} from "../applier/forum-field-helpers.ts";

const TYPE_MAP: Record<string, number> = {
    text: ChannelType.GuildText,
    announcement: ChannelType.GuildAnnouncement,
    forum: ChannelType.GuildForum,
    media: ChannelType.GuildMedia,
    voice: ChannelType.GuildVoice,
    stage: ChannelType.GuildStageVoice,
};

function diffParent(changes: any, prior: any, parent: any, currentParentId: string | null): void {
    if (parent === undefined || parent === null) return;
    const newParent = parent === "null" ? null : parent;
    if (newParent === currentParentId) return;
    changes.parent = newParent;
    prior.parent = currentParentId;
}

function maybeParseJson(value: any): any {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
}

function applyForumEdits(changes: Record<string, any>, flags: any): void {
    if (flags.tags !== undefined) {
        const parsed = maybeParseJson(flags.tags);
        if (Array.isArray(parsed)) changes.availableTags = normalizeTags(parsed);
    }
    if (flags.defaultReaction !== undefined) {
        const parsed = maybeParseJson(flags.defaultReaction);
        const normalized = normalizeReaction(parsed);
        if (normalized) changes.defaultReactionEmoji = { id: normalized.id, name: normalized.name };
    }
    if (flags.defaultSort !== undefined) {
        const sortVal = normalizeSortOrder(flags.defaultSort);
        if (sortVal !== null) changes.defaultSortOrder = sortVal;
    }
    if (flags.defaultLayout !== undefined) {
        const layoutVal = normalizeForumLayout(flags.defaultLayout);
        if (layoutVal !== null) changes.defaultForumLayout = layoutVal;
    }
}

function applyTypeEdit(
    changes: Record<string, any>,
    prior: Record<string, any>,
    flags: any,
    currentType: number,
): void {
    if (flags.type === undefined || flags.type === null) return;
    const desiredType = TYPE_MAP[String(flags.type).toLowerCase()];
    if (desiredType === undefined) {
        throw new Error(`channel:edit --type must be one of: ${Object.keys(TYPE_MAP).join(", ")}, got "${flags.type}"`);
    }
    if (desiredType !== currentType) {
        changes.type = desiredType;
        prior.type = currentType;
    }
}

export default defineVerb({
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
                description: "forum default reaction: JSON {id?, name?} (unicode: name=emoji)",
            },
            { name: "defaultSort", type: "string", description: "forum sort: latest | creation" },
            { name: "defaultLayout", type: "string", description: "forum layout: list | gallery | notset" },
        ],
        examples: [
            'csd channel:edit --id 12345 --topic "release notes only"',
            "csd channel:edit --id 12345 --type announcement --apply",
            'csd channel:edit --id 12345 --defaultReaction \'{"name":"👍"}\' --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("channel:edit requires --id");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.id);
        if (!ch) throw new Error(`channel ${flags.id} not found`);
        const changes: Record<string, any> = {};
        const prior: Record<string, any> = {};
        diffField(changes, prior, "name", flags.name, ch.name);
        diffField(changes, prior, "topic", flags.topic, ch.topic ?? "");
        diffNumberField(changes, prior, "rateLimitPerUser", flags.slowmode, ch.rateLimitPerUser ?? 0);
        diffBoolField(changes, prior, "nsfw", flags.nsfw, ch.nsfw ?? false);
        diffNumberField(changes, prior, "position", flags.position, ch.rawPosition);
        diffParent(changes, prior, flags.parent, ch.parentId);
        applyTypeEdit(changes, prior, flags, ch.type);
        applyForumEdits(changes, flags);
        return {
            action: "edit channel",
            id: flags.id,
            currentName: ch.name,
            changes,
            prior,
            description:
                Object.keys(changes).length === 0
                    ? `no-op on ${ch.name}`
                    : `edit #${ch.name}: ${Object.keys(changes).join(", ")}`,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) return noOpEditResult(plan);
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.id);
        await ch.edit(plan.changes);
        return {
            result: { id: ch.id, name: ch.name, changed: Object.keys(plan.changes) },
            inverse: { verb: "channel:edit", args: { id: plan.id, ...plan.prior } },
            summary: `edited <#${ch.id}> — changed: \`${Object.keys(plan.changes).join("`, `")}\``,
        };
    },
});
