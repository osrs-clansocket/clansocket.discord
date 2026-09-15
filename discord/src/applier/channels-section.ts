import { findById, channelDiff, categoryDiff } from "./diff-helpers.ts";

const COMPATIBLE_TYPE_PAIRS = new Set(["text>announcement", "announcement>text"]);

function isCompatibleTypeChange(from: string, to: string): boolean {
    return COMPATIBLE_TYPE_PAIRS.has(`${from}>${to}`);
}

function buildChannelCreate(ch: any, parentRef: string | null): any {
    return {
        ref: ch.ref,
        name: ch.name,
        type: ch.type ?? "text",
        parentRef,
        topic: ch.topic ?? null,
        slowmode: ch.slowmode ?? null,
        nsfw: Boolean(ch.nsfw),
    };
}

function buildCategoryCreate(c: any): any {
    return { ref: c.ref, name: c.name, position: c.position ?? null };
}

function diffCategoryEntry(c: any, current: any, diff: any): void {
    const changes = categoryDiff(c, current);
    if (Object.keys(changes).length > 0) {
        diff.categories.update.push({ id: current.id, ref: c.ref, name: c.name, changes });
    }
}

function diffChannelEntry(
    ch: any,
    current: any,
    parentId: string | null,
    pendingParentRef: string | null,
    ref: string,
    diff: any,
): void {
    const typeChanged = ch.type && ch.type !== current.type;
    if (typeChanged && !isCompatibleTypeChange(current.type, ch.type)) {
        diff.channels.create.push(buildChannelCreate(ch, ref));
        diff.delete.channels.push({ id: current.id, name: current.name, hasMessages: false, reason: "type-change" });
        return;
    }
    const changes = channelDiff(ch, current, parentId, pendingParentRef);
    if (typeChanged) changes.type = ch.type;
    if (Object.keys(changes).length > 0) {
        diff.channels.update.push({ id: current.id, ref: ch.ref, name: ch.name, changes });
    }
}

export function computeCategoriesDiff(config: any, state: any, refMap: any, diff: any): void {
    if (!Array.isArray(config.categories)) return;
    for (const c of config.categories) {
        const catId = refMap.categories[c.ref];
        const currentCat = findById(state.categories, catId);
        if (!currentCat) {
            diff.categories.create.push(buildCategoryCreate(c));
        } else {
            diffCategoryEntry(c, currentCat, diff);
        }
        if (!Array.isArray(c.channels)) continue;
        const parentIdForChildren = refMap.categories[c.ref] ?? null;
        const pendingParentRef = parentIdForChildren ? null : c.ref;
        for (const ch of c.channels) {
            const chId = refMap.channels[ch.ref];
            const currentCh = findById(state.channels, chId);
            if (currentCh) {
                diffChannelEntry(ch, currentCh, parentIdForChildren, pendingParentRef, ch.ref, diff);
            } else {
                diff.channels.create.push(buildChannelCreate(ch, c.ref));
            }
        }
    }
}

export function computeRootChannelsDiff(config: any, state: any, refMap: any, diff: any): void {
    if (!Array.isArray(config.rootChannels)) return;
    for (const ch of config.rootChannels) {
        const chId = refMap.channels[ch.ref];
        const currentCh = findById(state.channels, chId);
        if (currentCh) {
            diffChannelEntry(ch, currentCh, null, null, ch.ref, diff);
        } else {
            diff.channels.create.push(buildChannelCreate(ch, null));
        }
    }
}
