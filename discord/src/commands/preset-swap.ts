import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { validateConfig } from "../applier/config-validator.ts";
import { fetchCurrentState } from "../applier/state-fetcher.ts";
import { computeDiff } from "../applier/diff-computer.ts";
import { executeDiff } from "../applier/diff-executor.ts";
import { summarizeOps } from "../applier/op-summarizer.ts";
import { readRefs } from "../bridge/refs-sidecar.ts";
import { defineVerb } from "../bridge/verb-registry.ts";
import { PRESET_GATE_MODE_PRESET, PRESET_GATE_ALLOW_DESTRUCTIVE } from "../strings/preset-strings.ts";

function formatChannelList(items: any[]): string {
    const names = items.map((c: any) => "#" + c.name);
    return names.join(", ");
}

function formatCategoryList(items: any[]): string {
    const names = items.map((c: any) => {
        const childSuffix = c.children.length ? " + " + c.children.length + " children" : "";
        return c.name + childSuffix;
    });
    return names.join(", ");
}

function formatNameList(items: any[]): string {
    return items.map((x: any) => x.name).join(", ");
}

function buildDestructionPreview(diff: any): string[] {
    const lines: string[] = [];
    const orphans = diff.orphans ?? {};
    const channels = orphans.channels ?? [];
    const categories = orphans.categories ?? [];
    const roles = orphans.roles ?? [];
    const webhooks = orphans.webhooks ?? [];
    const explicitChannels = diff.delete.channels.filter((c: any) => c.reason === "type-change");
    if (channels.length) {
        lines.push(`channels (${channels.length}): ${formatChannelList(channels)}`);
    }
    if (categories.length) {
        lines.push(`categories (${categories.length}): ${formatCategoryList(categories)}`);
    }
    if (roles.length) {
        lines.push(`roles (${roles.length}): ${formatNameList(roles)}`);
    }
    if (webhooks.length) {
        lines.push(`webhooks (${webhooks.length}, URLs unrecoverable): ${formatNameList(webhooks)}`);
    }
    if (explicitChannels.length) {
        lines.push(`type-change recreate (${explicitChannels.length}): ${formatChannelList(explicitChannels)}`);
    }
    return lines;
}

function countSwapOps(diff: any) {
    const renames = diff.channels.update.filter((u: any) => u.changes.name).length;
    const moves = diff.channels.update.filter((u: any) => u.changes.parent).length;
    const otherChannelUpdates = diff.channels.update.length - renames - moves;
    const counts = {
        roleCreate: diff.roles.create.length,
        roleUpdate: diff.roles.update.length,
        categoryCreate: diff.categories.create.length,
        categoryUpdate: diff.categories.update?.length ?? 0,
        channelCreate: diff.channels.create.length,
        channelRename: renames,
        channelMove: moves,
        channelOtherUpdate: otherChannelUpdates,
        permSet: diff.permissions.set.length,
        webhookCreate: diff.webhooks?.create.length ?? 0,
        webhookUpdate: diff.webhooks?.update?.length ?? 0,
        orphanChannels: diff.orphans?.channels?.length ?? 0,
        orphanCategories: diff.orphans?.categories?.length ?? 0,
        orphanRoles: diff.orphans?.roles?.length ?? 0,
        orphanWebhooks: diff.orphans?.webhooks?.length ?? 0,
    };
    return { ...counts, ...summarizeOps(counts) };
}

export default defineVerb({
    meta: {
        name: "preset:swap",
        summary: "swap to a new preset — renames where possible, orphan-deletes per policy",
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
            "csd preset:swap --config preset-b.json",
            "csd preset:swap --config preset-b.json --allowDestructive --apply",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.config) throw new Error("preset:swap requires --config <path>");
        const path = resolve(process.cwd(), flags.config);
        if (!existsSync(path)) throw new Error(`config file not found at ${path}`);
        let config;
        try {
            config = JSON.parse(readFileSync(path, "utf8"));
        } catch (err: any) {
            throw new Error(`config file is not valid JSON: ${err.message}`, { cause: err });
        }
        if (config.mode !== "preset") throw new Error(PRESET_GATE_MODE_PRESET);
        if (!flags.allowDestructive) throw new Error(PRESET_GATE_ALLOW_DESTRUCTIVE);
        const validation = validateConfig(config);
        if (!validation.valid) {
            throw new Error(`config validation failed:\n  - ${validation.errors.join("\n  - ")}`);
        }
        const state = await fetchCurrentState(bridge);
        const persisted = readRefs({ guildId: bridge.config.guildId });
        const { diff, refMap } = computeDiff(config, state, persisted);
        const opCount = countSwapOps(diff);
        const destructionPreview = buildDestructionPreview(diff);
        const destructionTotal =
            (diff.orphans?.channels?.length ?? 0) +
            (diff.orphans?.categories?.length ?? 0) +
            (diff.orphans?.roles?.length ?? 0) +
            (diff.orphans?.webhooks?.length ?? 0);
        const destructionPrefix =
            destructionTotal > 0 ? `⚠️ ${destructionTotal} deletions — ${destructionPreview.join("; ")}\n` : "";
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
        const { ops, errors, audit } = await executeDiff(bridge, plan.diff, plan.refMap);
        return {
            result: { opsApplied: ops.length, errors: errors.length, errorDetails: errors, audit },
            inverse: null,
            summary: `swapped to preset: ${ops.length} ops, ${errors.length} errors`,
        };
    },
});
