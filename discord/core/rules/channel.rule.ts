import { ChannelType, type GuildBasedChannel } from "discord.js";
import { CHANNEL_LABELS, CHANNEL_TYPES } from "../constants/channel.constants.ts";
import { normalizeSortOrder, normalizeForumLayout, normalizeTags, normalizeReaction } from "./forum.rule.ts";
import type { ChannelEdit, InPlaceChannelType } from "../types/difference.types.ts";
import { FieldEdit } from "./difference.rule.ts";

const IN_PLACE_TYPES: ReadonlyMap<string, InPlaceChannelType> = new Map([
    ["text", ChannelType.GuildText],
    ["announcement", ChannelType.GuildAnnouncement],
]);

export interface ForumFlags {
    tags?: string | undefined;
    defaultReaction?: string | undefined;
    defaultSort?: string | undefined;
    defaultLayout?: string | undefined;
}

function parsedJson(value: string | undefined): unknown {
    if (value === undefined) {
        return null;
    }
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
}

function applySortAndLayout(changes: Partial<ChannelEdit>, flags: ForumFlags): void {
    const sortVal = normalizeSortOrder(flags.defaultSort);
    if (sortVal !== null) {
        changes.defaultSortOrder = sortVal;
    }
    const layoutVal = normalizeForumLayout(flags.defaultLayout);
    if (layoutVal !== null) {
        changes.defaultForumLayout = layoutVal;
    }
}

export function applyForumEdits(changes: Partial<ChannelEdit>, flags: ForumFlags): void {
    const tags = parsedJson(flags.tags);
    if (Array.isArray(tags)) {
        changes.availableTags = normalizeTags(tags);
    }
    const reaction = parsedJson(flags.defaultReaction);
    const normalized = typeof reaction === "object" && reaction !== null ? normalizeReaction(reaction) : null;
    if (normalized) {
        changes.defaultReactionEmoji = { id: normalized.id, name: normalized.name };
    }
    applySortAndLayout(changes, flags);
}

export function applyTypeEdit(edit: FieldEdit<ChannelEdit>, desired: string | undefined, currentType: number): void {
    if (desired === undefined) {
        return;
    }
    const label = desired.toLowerCase();
    if (CHANNEL_TYPES[label] === undefined) {
        throw new Error(
            `channel:edit --type must be one of: ${Object.keys(CHANNEL_TYPES).join(", ")}, got "${desired}"`,
        );
    }
    if (CHANNEL_TYPES[label] === currentType) {
        return;
    }
    const inPlace = IN_PLACE_TYPES.get(label);
    if (inPlace === undefined || !IN_PLACE_TYPES.has(CHANNEL_LABELS[currentType] ?? "")) {
        throw new Error(
            `channel:edit --type converts only between text and announcement in place; "${desired}" needs a recreate`,
        );
    }
    edit.changes.type = inPlace;
    edit.prior["type"] = CHANNEL_LABELS[currentType];
}

export function channelTypeOf(label: string) {
    const type = CHANNEL_TYPES[label];
    if (type === undefined) {
        const known = Object.keys(CHANNEL_TYPES).join(", ");
        throw new Error(`channel:create --type must be one of: ${known}, got "${label}"`);
    }
    return type;
}

export interface ChannelEditFlags extends ForumFlags {
    name?: string | undefined;
    topic?: string | undefined;
    slowmode?: number | undefined;
    nsfw?: boolean | undefined;
    position?: number | undefined;
    parent?: string | undefined;
    type?: string | undefined;
}

function slowmodeOf(ch: GuildBasedChannel): number {
    return "rateLimitPerUser" in ch ? (ch.rateLimitPerUser ?? 0) : 0;
}

export function channelEditOf(flags: ChannelEditFlags, ch: GuildBasedChannel): FieldEdit<ChannelEdit> {
    const edit = new FieldEdit<ChannelEdit>();
    edit.field("name", flags.name, ch.name);
    edit.field("topic", flags.topic, "topic" in ch ? (ch.topic ?? "") : "");
    edit.field("rateLimitPerUser", flags.slowmode, slowmodeOf(ch), "slowmode");
    edit.field("nsfw", flags.nsfw, "nsfw" in ch ? ch.nsfw : false);
    edit.field("position", flags.position, "rawPosition" in ch ? ch.rawPosition : 0);
    edit.nullable("parent", flags.parent === "null" ? null : flags.parent, ch.parentId);
    applyTypeEdit(edit, flags.type, ch.type);
    applyForumEdits(edit.changes, flags);
    return edit;
}
