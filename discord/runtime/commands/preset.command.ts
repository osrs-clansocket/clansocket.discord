import { validateConfig } from "../../core/validators/guild.validator.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import { computeDiff } from "../../core/builders/difference.builder.ts";
import { countOps } from "../../core/formatters/operation.formatter.ts";
import { appliedResult, DELETES_FLAG, deletesOf, requireValid } from "./guild.difference.command.ts";
import { readConfig } from "../readers/preset.reader.ts";
import { readRefs } from "../storage/reference.storage.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { PRESET_GATE_MODE_PRESET, PRESET_GATE_ALLOW_DESTRUCTIVE } from "../../presentation/strings/preset.strings.ts";
import type { Diff, NamedEntity } from "../../core/types/difference.types.ts";
import type { GuildConfig } from "../../core/types/preset.types.ts";

function formatChannelList(items: NamedEntity[]): string {
    return items.map((c) => `#${c.name}`).join(", ");
}

function formatNameList(items: NamedEntity[]): string {
    return items.map((x) => x.name).join(", ");
}

function previewLine(label: string, items: NamedEntity[], text: string): string[] {
    return items.length ? [`${label} (${items.length}${text}`] : [];
}

function recreatedChannels(diff: Diff): NamedEntity[] {
    return diff.delete.channels.filter((c) => c.reason === "type-change");
}

function goneChannels(diff: Diff): NamedEntity[] {
    const alone = diff.delete.channels.filter((c) => c.reason !== "type-change");
    const inside = diff.delete.categories.flatMap((category) => category.children);
    return [...new Map([...alone, ...inside].map((c): [string, NamedEntity] => [c.id, c])).values()];
}

export function destructionOf(diff: Diff): { total: number; lines: string[] } {
    const { categories, roles, webhooks } = diff.delete;
    const channels = goneChannels(diff);
    const recreated = recreatedChannels(diff);
    const lines = [
        ...previewLine("channels", channels, `): ${formatChannelList(channels)}`),
        ...previewLine("categories", categories, `): ${formatNameList(categories)}`),
        ...previewLine("roles", roles, `): ${formatNameList(roles)}`),
        ...previewLine("webhooks", webhooks, `, URLs unrecoverable): ${formatNameList(webhooks)}`),
        ...previewLine("type-change recreate", recreated, `): ${formatChannelList(recreated)}`),
    ];
    return { total: [channels, categories, roles, webhooks, recreated].flat().length, lines };
}

function countSwapOps(diff: Diff) {
    return {
        ...countOps(diff),
        channelRename: diff.channels.update.filter((u) => u.changes.name).length,
        channelMove: diff.channels.update.filter((u) => u.changes.parent).length,
    };
}

function admitSwap(config: GuildConfig, allowDestructive: boolean | undefined): void {
    if (config.mode !== "preset") {
        throw new Error(PRESET_GATE_MODE_PRESET);
    }
    if (!allowDestructive) {
        throw new Error(PRESET_GATE_ALLOW_DESTRUCTIVE);
    }
    requireValid("config", validateConfig(config));
}

export const presetSwap = defineVerb({
    meta: {
        name: "preset:swap",
        summary: "swap to a new preset: renames where possible, orphan-deletes per policy",
        destructive: true,
        flags: [
            { name: "config", type: "string", required: true, description: "path to preset JSON file" },
            {
                name: "allowDestructive",
                type: "boolean",
                description: "required to acknowledge orphan-delete semantics",
            },
            DELETES_FLAG,
        ],
        examples: [
            "csdiscord preset:swap --config preset-b.json --allowDestructive",
            "csdiscord preset:swap --config preset-b.json --allowDestructive --deletes 678,679 --apply",
        ],
    },
    async plan({ bridge, flags }) {
        const { path, config } = readConfig("preset:swap", flags.config);
        admitSwap(config, flags.allowDestructive);
        const state = await fetchCurrentState(bridge);
        const persisted = readRefs({ guildId: bridge.config.guildId });
        const { diff, refMap } = computeDiff(config, state, persisted);
        const opCount = countSwapOps(diff);
        const { total, lines } = destructionOf(diff);
        const destructionPrefix = total > 0 ? `WARNING: ${total} deletions: ${lines.join("; ")}\n` : "";
        return {
            action: "preset:swap",
            configPath: path,
            opCount,
            deletes: deletesOf(diff),
            destructionPreview: lines,
            diff,
            refMap,
            description: `${destructionPrefix}preset:swap to ${path}: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan, flags }) {
        if (plan.opCount.total === 0) {
            return {
                result: { opsApplied: 0, errors: 0 },
                inverse: null,
                summary: "no-op: preset already matches current state",
            };
        }
        return appliedResult(bridge, plan, "swapped to preset: ", flags.deletes);
    },
});
