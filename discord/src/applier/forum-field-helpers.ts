import { SortOrderType, ForumLayoutType } from "discord.js";

const SORT_MAP: Record<string, number> = {
    latest: SortOrderType.LatestActivity,
    creation: SortOrderType.CreationDate,
};

const LAYOUT_MAP: Record<string, number> = {
    notset: ForumLayoutType.NotSet,
    list: ForumLayoutType.ListView,
    gallery: ForumLayoutType.GalleryView,
};

export function normalizeSortOrder(input: string | number | null | undefined): number | null {
    if (input === null || input === undefined) return null;
    if (typeof input === "number") return input;
    return SORT_MAP[String(input).toLowerCase()] ?? null;
}

export function normalizeForumLayout(input: string | number | null | undefined): number | null {
    if (input === null || input === undefined) return null;
    if (typeof input === "number") return input;
    return LAYOUT_MAP[String(input).toLowerCase()] ?? null;
}

export function normalizeTags(tags: any[] | undefined): any[] {
    if (!Array.isArray(tags)) return [];
    return tags.map((t: any) => {
        const entry: any = {
            name: t.name,
            emoji: t.emoji ? { id: t.emoji.id ?? null, name: t.emoji.name ?? null } : { id: null, name: null },
            moderated: Boolean(t.moderated),
        };
        if (t.id) entry.id = t.id;
        return entry;
    });
}

function tagsEqual(a: any[], b: any[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i].name !== b[i].name) return false;
        if (Boolean(a[i].moderated) !== Boolean(b[i].moderated)) return false;
        const ae = a[i].emoji ?? { id: null, name: null };
        const be = b[i].emoji ?? { id: null, name: null };
        if (ae.id !== be.id || ae.name !== be.name) return false;
    }
    return true;
}

export function normalizeReaction(reaction: any): { id: string | null; name: string | null } | null {
    if (!reaction) return null;
    return { id: reaction.id ?? null, name: reaction.name ?? null };
}

function reactionsEqual(a: any, b: any): boolean {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return (a.id ?? null) === (b.id ?? null) && (a.name ?? null) === (b.name ?? null);
}

export function forumDiff(desired: any, current: any): Record<string, any> {
    const changes: Record<string, any> = {};
    if (desired.tags !== undefined) {
        const desiredTags = normalizeTags(desired.tags);
        const currentTags = normalizeTags(current.availableTags);
        if (!tagsEqual(desiredTags, currentTags)) changes.tags = desiredTags;
    }
    if (desired.defaultReaction !== undefined) {
        const desiredR = normalizeReaction(desired.defaultReaction);
        const currentR = normalizeReaction(current.defaultReactionEmoji);
        if (!reactionsEqual(desiredR, currentR)) changes.defaultReaction = desiredR;
    }
    if (desired.defaultSort !== undefined) {
        const desiredSort = normalizeSortOrder(desired.defaultSort);
        if (desiredSort !== null && desiredSort !== (current.defaultSortOrder ?? null)) {
            changes.defaultSort = desiredSort;
        }
    }
    if (desired.defaultLayout !== undefined) {
        const desiredLayout = normalizeForumLayout(desired.defaultLayout);
        if (desiredLayout !== null && desiredLayout !== (current.defaultForumLayout ?? null)) {
            changes.defaultLayout = desiredLayout;
        }
    }
    return changes;
}
