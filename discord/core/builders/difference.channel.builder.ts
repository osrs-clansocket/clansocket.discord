import { channelDiff, categoryDiff } from "../rules/difference.rule.ts";
import { findById } from "../resolvers/reference.resolver.ts";
import type { CategoryCreate, ChannelCreate, Diff } from "../types/difference.types.ts";
import type { ConfigCategory, ConfigChannel, GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState, StateCategory, StateChannel } from "../types/guild.types.ts";

const COMPATIBLE_TYPE_PAIRS = new Set(["text>announcement", "announcement>text"]);

interface Placement {
    parentId: string | null;
    pendingParentRef: string | null;
    parentRef: string | null;
}

interface Section {
    state: GuildState;
    refMap: RefMap;
    diff: Diff;
}

function isCompatibleTypeChange(from: string, to: string): boolean {
    return COMPATIBLE_TYPE_PAIRS.has(`${from}>${to}`);
}

function buildChannelCreate(ch: ConfigChannel, parentRef: string | null, replacesId: string | null): ChannelCreate {
    return {
        ref: ch.ref,
        name: ch.name,
        type: ch.type ?? "text",
        parentRef,
        topic: ch.topic ?? null,
        slowmode: ch.slowmode ?? null,
        nsfw: Boolean(ch.nsfw),
        replacesId,
    };
}

function buildCategoryCreate(c: ConfigCategory): CategoryCreate {
    return { ref: c.ref, name: c.name, position: c.position ?? null };
}

function diffCategoryEntry(c: ConfigCategory, current: StateCategory, diff: Diff): void {
    const changes = categoryDiff(c, current);
    if (Object.keys(changes).length > 0) {
        diff.categories.update.push({ id: current.id, ref: c.ref, name: c.name, changes });
    }
}

function diffChannelEntry(ch: ConfigChannel, current: StateChannel, placement: Placement, diff: Diff): void {
    const desiredType = ch.type ?? "";
    const typeChanged = desiredType !== "" && desiredType !== current.type;
    if (typeChanged && !isCompatibleTypeChange(current.type, desiredType)) {
        const creation = buildChannelCreate(ch, placement.parentRef, current.id);
        diff.channels.create.push({ ...creation, formerRights: current.overwrites });
        diff.delete.channels.push({
            id: current.id,
            name: current.name,
            hasMessages: false,
            reason: "type-change",
            replacedBy: ch.ref,
        });
        return;
    }
    const changes = channelDiff(ch, current, placement.parentId, placement.pendingParentRef);
    if (typeChanged) {
        changes.type = desiredType;
    }
    if (Object.keys(changes).length > 0) {
        diff.channels.update.push({ id: current.id, ref: ch.ref, name: ch.name, changes });
    }
}

function diffChannels(channels: ConfigChannel[], placement: Placement, section: Section): void {
    for (const ch of channels) {
        const currentCh = findById(section.state.channels, section.refMap.channels[ch.ref]);
        if (currentCh) {
            diffChannelEntry(ch, currentCh, placement, section.diff);
        } else {
            section.diff.channels.create.push(buildChannelCreate(ch, placement.parentRef, null));
        }
    }
}

export function computeCategoriesDiff(config: GuildConfig, state: GuildState, refMap: RefMap, diff: Diff): void {
    for (const c of config.categories ?? []) {
        const currentCat = findById(state.categories, refMap.categories[c.ref]);
        if (currentCat) {
            diffCategoryEntry(c, currentCat, diff);
        } else {
            diff.categories.create.push(buildCategoryCreate(c));
        }
        if (Array.isArray(c.channels)) {
            const parentId = refMap.categories[c.ref] ?? null;
            const placement = { parentId, pendingParentRef: parentId ? null : c.ref, parentRef: c.ref };
            diffChannels(c.channels, placement, { state, refMap, diff });
        }
    }
}

export function computeRootChannelsDiff(config: GuildConfig, state: GuildState, refMap: RefMap, diff: Diff): void {
    const placement = { parentId: null, pendingParentRef: null, parentRef: null };
    diffChannels(config.rootChannels ?? [], placement, { state, refMap, diff });
}
