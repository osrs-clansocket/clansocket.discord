import { SortOrderType, ForumLayoutType } from "discord.js";
import type { ForumChanges } from "../types/difference.types.ts";
import { isDigitsOnly } from "../predicates/snowflake.predicate.ts";
import type { ForumReaction, ForumTag, StateChannel } from "../types/guild.types.ts";
import type { ConfigChannel } from "../types/preset.types.ts";

const SORT_MAP: Record<string, number> = { latest: SortOrderType.LatestActivity, creation: SortOrderType.CreationDate };

const LAYOUT_MAP: Record<string, number> = {
    notset: ForumLayoutType.NotSet,
    list: ForumLayoutType.ListView,
    gallery: ForumLayoutType.GalleryView,
};

interface NormalReaction {
    id: string | null;
    name: string | null;
}

interface NormalTag {
    id?: string;
    name: string;
    emoji: NormalReaction;
    moderated: boolean;
}

function normalizeEnum(input: string | number | null | undefined, map: Record<string, number>): number | null {
    if (input === null || input === undefined) {
        return null;
    }
    if (typeof input === "number") {
        return input;
    }
    if (isDigitsOnly(input)) {
        return Number(input);
    }
    return map[input.toLowerCase()] ?? null;
}

export function normalizeSortOrder(input: string | number | null | undefined): number | null {
    return normalizeEnum(input, SORT_MAP);
}

export function normalizeForumLayout(input: string | number | null | undefined): number | null {
    return normalizeEnum(input, LAYOUT_MAP);
}

export function normalizeTags(tags: ForumTag[] | null | undefined): NormalTag[] {
    if (!Array.isArray(tags)) {
        return [];
    }
    return tags.map((t) => {
        const entry: NormalTag = {
            name: t.name,
            emoji: t.emoji ? { id: t.emoji.id ?? null, name: t.emoji.name ?? null } : { id: null, name: null },
            moderated: Boolean(t.moderated),
        };
        if (t.id) {
            entry.id = t.id;
        }
        return entry;
    });
}

function sameReaction(a: NormalReaction | null, b: NormalReaction | null): boolean {
    if (!a || !b) {
        return !a && !b;
    }
    return a.id === b.id && a.name === b.name;
}

function tagsEqual(a: NormalTag[], b: NormalTag[]): boolean {
    return (
        a.length === b.length &&
        a.every((tag, i) => {
            const other = b[i];
            return (
                other !== undefined &&
                tag.name === other.name &&
                tag.moderated === other.moderated &&
                sameReaction(tag.emoji, other.emoji)
            );
        })
    );
}

export function normalizeReaction(reaction: ForumReaction | null | undefined): NormalReaction | null {
    if (!reaction) {
        return null;
    }
    return { id: reaction.id ?? null, name: reaction.name ?? null };
}

function tagChange(desired: ConfigChannel, current: StateChannel): Partial<ForumChanges> {
    if (desired.tags === undefined) {
        return {};
    }
    const desiredTags = normalizeTags(desired.tags);
    return tagsEqual(desiredTags, normalizeTags(current.availableTags)) ? {} : { tags: desiredTags };
}

function reactionChange(desired: ConfigChannel, current: StateChannel): Partial<ForumChanges> {
    if (desired.defaultReaction === undefined) {
        return {};
    }
    const desiredR = normalizeReaction(desired.defaultReaction);
    return sameReaction(desiredR, normalizeReaction(current.defaultReactionEmoji)) ? {} : { defaultReaction: desiredR };
}

function enumChange(
    desired: string | number | undefined,
    current: number | null | undefined,
    normalize: (input: string | number | null | undefined) => number | null,
): number | undefined {
    if (desired === undefined) {
        return undefined;
    }
    const value = normalize(desired);
    return value !== null && value !== (current ?? null) ? value : undefined;
}

export function forumDiff(desired: ConfigChannel, current: StateChannel): ForumChanges {
    const changes: ForumChanges = { ...tagChange(desired, current), ...reactionChange(desired, current) };
    const sort = enumChange(desired.defaultSort, current.defaultSortOrder, normalizeSortOrder);
    if (sort !== undefined) {
        changes.defaultSort = sort;
    }
    const layout = enumChange(desired.defaultLayout, current.defaultForumLayout, normalizeForumLayout);
    if (layout !== undefined) {
        changes.defaultLayout = layout;
    }
    return changes;
}
