import { ChannelType, ForumLayoutType, type GuildBasedChannel } from "discord.js";
import { CHANNEL_LABELS, CHANNEL_TYPES } from "../constants/channel.constants.ts";
import { parseJsonFlag } from "../converters/message.converter.ts";
import { normalizeSortOrder, normalizeForumLayout, normalizeTags, normalizeReaction } from "./forum.rule.ts";
import type { ChannelEdit, InPlaceChannelType } from "../types/difference.types.ts";
import type { ForumReaction, ForumTag, StateOverwrite } from "../types/guild.types.ts";
import { FieldEdit } from "./difference.rule.ts";

const NONE = "null";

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

function formerTags(current: ForumTag[], wanted: ForumTag[]): string {
    const kept = new Set(wanted.map((tag) => tag.id));
    return JSON.stringify(
        normalizeTags(current).map(({ id, ...tag }) => (id !== undefined && kept.has(id) ? { ...tag, id } : tag)),
    );
}

function applySortAndLayout(edit: FieldEdit<ChannelEdit>, flags: ForumFlags, ch: GuildBasedChannel): void {
    const sort = flags.defaultSort === NONE ? null : (normalizeSortOrder(flags.defaultSort) ?? undefined);
    edit.nullable("defaultSortOrder", sort, "defaultSortOrder" in ch ? ch.defaultSortOrder : null, "defaultSort");
    const layout = "defaultForumLayout" in ch ? ch.defaultForumLayout : ForumLayoutType.NotSet;
    edit.field("defaultForumLayout", normalizeForumLayout(flags.defaultLayout), layout, "defaultLayout");
}

export function applyForumEdits(edit: FieldEdit<ChannelEdit>, flags: ForumFlags, ch: GuildBasedChannel): void {
    const tags = parseJsonFlag<ForumTag[]>(flags.tags, "tags");
    if (Array.isArray(tags)) {
        edit.changes.availableTags = normalizeTags(tags);
        edit.prior["tags"] = formerTags("availableTags" in ch ? ch.availableTags : [], tags);
    }
    if (flags.defaultReaction !== undefined) {
        const reaction = parseJsonFlag<ForumReaction>(flags.defaultReaction, "defaultReaction");
        const current = "defaultReactionEmoji" in ch ? ch.defaultReactionEmoji : null;
        edit.changes.defaultReactionEmoji = normalizeReaction(reaction);
        edit.prior["defaultReaction"] = JSON.stringify(normalizeReaction(current));
    }
    applySortAndLayout(edit, flags, ch);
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

export interface FormerChannel {
    name: string;
    type: string;
    parentId: string | null;
    topic: string | null;
    slowmode: number | null;
    nsfw: boolean;
    rights: StateOverwrite[];
}

export function recreationOf(former: FormerChannel) {
    return {
        verb: "channel:create",
        args: {
            name: former.name,
            type: former.type,
            parent: former.parentId ?? undefined,
            topic: former.topic ?? undefined,
            slowmode: former.slowmode ?? undefined,
            nsfw: former.nsfw,
            rights: former.rights.length > 0 ? JSON.stringify(former.rights) : undefined,
        },
    };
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
    edit.nullable("parent", flags.parent === NONE ? null : flags.parent, ch.parentId);
    applyTypeEdit(edit, flags.type, ch.type);
    applyForumEdits(edit, flags, ch);
    return edit;
}
