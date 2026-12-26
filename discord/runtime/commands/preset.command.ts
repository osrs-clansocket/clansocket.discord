import { validateConfig } from "../../core/validators/guild.validator.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import { computeDiff } from "../../core/builders/difference.builder.ts";
import { summarizeOps } from "../../core/formatters/operation.formatter.ts";
import { appliedResult, requireValid } from "./guild.difference.command.ts";
import { readConfig } from "../readers/preset.reader.ts";
import { readRefs } from "../storage/reference.storage.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { PRESET_GATE_MODE_PRESET, PRESET_GATE_ALLOW_DESTRUCTIVE } from "../../presentation/strings/preset.strings.ts";
import type { Diff, NamedEntity, OrphanLists } from "../../core/types/difference.types.ts";
import type { GuildConfig } from "../../core/types/preset.types.ts";

function formatChannelList(items: NamedEntity[]): string {
    return items.map((c) => `#${c.name}`).join(", ");
}

function formatCategoryList(items: OrphanLists["categories"]): string {
    return items.map((c) => (c.children.length ? `${c.name} + ${c.children.length} children` : c.name)).join(", ");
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

function buildDestructionPreview(diff: Diff): string[] {
    const { channels, categories, roles, webhooks } = diff.orphans;
    const recreated = recreatedChannels(diff);
    return [
        ...previewLine("channels", channels, `): ${formatChannelList(channels)}`),
        ...previewLine("categories", categories, `): ${formatCategoryList(categories)}`),
        ...previewLine("roles", roles, `): ${formatNameList(roles)}`),
        ...previewLine("webhooks", webhooks, `, URLs unrecoverable): ${formatNameList(webhooks)}`),
        ...previewLine("type-change recreate", recreated, `): ${formatChannelList(recreated)}`),
    ];
}

function orphanTotal(orphans: OrphanLists): number {
    return orphans.channels.length + orphans.categories.length + orphans.roles.length + orphans.webhooks.length;
}

function countSwapOps(diff: Diff) {
    const renames = diff.channels.update.filter((u) => u.changes.name).length;
    const moves = diff.channels.update.filter((u) => u.changes.parent).length;
    const counts = {
        roleCreate: diff.roles.create.length,
        roleUpdate: diff.roles.update.length,
        categoryCreate: diff.categories.create.length,
        categoryUpdate: diff.categories.update.length,
        channelCreate: diff.channels.create.length,
        channelRename: renames,
        channelMove: moves,
        channelOtherUpdate: diff.channels.update.length - renames - moves,
        permSet: diff.permissions.set.length,
        webhookCreate: diff.webhooks.create.length,
        webhookUpdate: diff.webhooks.update.length,
        channelRecreateDelete: recreatedChannels(diff).length,
        orphanChannels: diff.orphans.channels.length,
        orphanCategories: diff.orphans.categories.length,
        orphanRoles: diff.orphans.roles.length,
        orphanWebhooks: diff.orphans.webhooks.length,
    };
    return { ...counts, ...summarizeOps(counts) };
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
        ],
        examples: [
            "csdiscord preset:swap --config preset-b.json",
            "csdiscord preset:swap --config preset-b.json --allowDestructive --apply",
        ],
    },
    async plan({ bridge, flags }) {
        const { path, config } = readConfig("preset:swap", flags.config);
        admitSwap(config, flags.allowDestructive);
        const state = await fetchCurrentState(bridge);
        const persisted = readRefs({ guildId: bridge.config.guildId });
        const { diff, refMap } = computeDiff(config, state, persisted);
        const opCount = countSwapOps(diff);
        const destructionPreview = buildDestructionPreview(diff);
        const destructionTotal = orphanTotal(diff.orphans) + recreatedChannels(diff).length;
        const destructionPrefix =
            destructionTotal > 0 ? `WARNING: ${destructionTotal} deletions: ${destructionPreview.join("; ")}\n` : "";
        return {
            action: "preset:swap",
            configPath: path,
            opCount,
            destructionPreview,
            diff,
            refMap,
            description: `${destructionPrefix}preset:swap to ${path}: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.opCount.total === 0) {
            return {
                result: { opsApplied: 0, errors: 0 },
                inverse: null,
                summary: "no-op: preset already matches current state",
            };
        }
        return appliedResult(bridge, plan, "swapped to preset: ");
    },
});
