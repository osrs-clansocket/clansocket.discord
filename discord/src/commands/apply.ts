import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { validateConfig } from "../applier/config-validator.ts";
import { fetchCurrentState } from "../applier/state-fetcher.ts";
import { computeDiff } from "../applier/diff-computer.ts";
import { executeDiff } from "../applier/diff-executor.ts";
import { summarizeOps } from "../applier/op-summarizer.ts";
import { readRefs } from "../bridge/refs-sidecar.ts";
import { defineVerb } from "../bridge/verb-registry.ts";
import { APPLY_REFUSES_PRESET } from "../strings/preset-strings.ts";

function countOps(diff: any) {
    const counts = {
        roleCreate: diff.roles.create.length,
        roleUpdate: diff.roles.update.length,
        rolePosition: diff.roles.position.length,
        categoryCreate: diff.categories.create.length,
        categoryUpdate: diff.categories.update?.length ?? 0,
        channelCreate: diff.channels.create.length,
        channelUpdate: diff.channels.update.length,
        permSet: diff.permissions.set.length,
        guild: diff.guild ? 1 : 0,
        guildAssets: (diff.guild?.icon ? 1 : 0) + (diff.guild?.banner ? 1 : 0) + (diff.guild?.splash ? 1 : 0),
        onboarding: diff.onboarding ? 1 : 0,
        messages: diff.messages.send.length,
        webhookCreate: diff.webhooks?.create.length ?? 0,
        webhookUpdate: diff.webhooks?.update?.length ?? 0,
        channelDelete: diff.delete.channels.length,
        categoryDelete: diff.delete.categories.length,
        roleDelete: diff.delete.roles.length,
    };
    return { ...counts, ...summarizeOps(counts) };
}

export default defineVerb({
    meta: {
        name: "apply",
        summary:
            "apply a JSON server config to the guild — diff against current state, mutate to converge. idempotent.",
        destructive: true,
        flags: [
            {
                name: "config",
                type: "string",
                required: true,
                description: "path to JSON config file (e.g. discord-server.json)",
            },
            { name: "validateOnly", type: "boolean", description: "run validator only, no diff or apply" },
            { name: "skipDelete", type: "boolean", description: "skip the delete section even if --apply" },
        ],
        examples: [
            "csd apply --config discord-server.json",
            "csd apply --config discord-server.json --apply",
            "csd apply --config discord-server.json --validateOnly",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.config) throw new Error("apply requires --config <path>");
        const path = resolve(process.cwd(), flags.config);
        if (!existsSync(path)) throw new Error(`config file not found at ${path}`);
        let config;
        try {
            config = JSON.parse(readFileSync(path, "utf8"));
        } catch (err: any) {
            throw new Error(`config file is not valid JSON: ${err.message}`);
        }
        const validation = validateConfig(config);
        if (!validation.valid) {
            throw new Error(`config validation failed:\n  - ${validation.errors.join("\n  - ")}`);
        }
        if (config.mode === "preset") throw new Error(APPLY_REFUSES_PRESET);
        if (flags.validateOnly) {
            return {
                action: "validate-only",
                configPath: path,
                valid: true,
                description: "config validated, no diff computed",
            };
        }
        const state = await fetchCurrentState(bridge);
        const persisted = readRefs({ guildId: bridge.config.guildId });
        const { diff, refMap } = computeDiff(config, state, persisted);
        if (flags.skipDelete) {
            diff.delete = { channels: [], categories: [], roles: [] };
        }
        const opCount = countOps(diff);
        return {
            action: "apply config",
            configPath: path,
            opCount,
            diff,
            refMap,
            description: `apply config: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.action === "validate-only") {
            return {
                result: { valid: true, configPath: plan.configPath },
                inverse: null,
                summary: "config validated (no mutations)",
            };
        }
        if (plan.opCount.total === 0) {
            return {
                result: { opsApplied: 0, errors: 0 },
                inverse: null,
                summary: "no-op: config matches current state",
            };
        }
        const { ops, errors, audit } = await executeDiff(bridge, plan.diff, plan.refMap);
        return {
            result: {
                opsApplied: ops.length,
                errors: errors.length,
                errorDetails: errors,
                audit,
            },
            inverse: null,
            summary: `applied ${ops.length} ops, ${errors.length} errors`,
        };
    },
});
