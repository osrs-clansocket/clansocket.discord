import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { validateConfig } from "../../core/validators/guild.validator.ts";
import { validatePatchConfig } from "../../core/validators/reference.validator.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import { computeDiff } from "../../core/builders/difference.builder.ts";
import { executeDiff } from "../orchestrators/difference.orchestrator.ts";
import { summarizeOps } from "../../core/formatters/operation.formatter.ts";
import { readRefs } from "../storage/reference.storage.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { APPLY_REFUSES_PRESET, PATCH_GATE_MODE_PATCH } from "../../presentation/strings/preset.strings.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type { Diff, FailedOp } from "../../core/types/difference.types.ts";
import type { GuildConfig, RefMap } from "../../core/types/preset.types.ts";

interface DiffOutcome {
    valid?: boolean;
    configPath?: string;
    opsApplied?: number;
    errors?: number;
    errorDetails?: FailedOp[];
    audit?: unknown;
}

interface DiffPlan {
    diff: Diff;
    refMap: RefMap;
}

export async function appliedResult(bridge: Bridge, plan: DiffPlan, prefix: string) {
    const { ops, errors, audit } = await executeDiff(bridge, plan.diff, plan.refMap);
    const result: DiffOutcome = { opsApplied: ops.length, errors: errors.length, errorDetails: errors, audit };
    return { result, inverse: null, summary: `${prefix}${ops.length} ops, ${errors.length} errors` };
}

function validated(configPath: string, summary: string) {
    const result: DiffOutcome = { valid: true, configPath };
    return { result, inverse: null, summary };
}

function converged(summary: string) {
    const result: DiffOutcome = { opsApplied: 0, errors: 0 };
    return { result, inverse: null, summary };
}

export function readJsonFile<T>(verb: string, raw: string | undefined, flag = "config"): { path: string; config: T } {
    if (!raw) {
        throw new Error(`${verb} requires --${flag} <path>`);
    }
    const path = resolve(process.cwd(), raw);
    if (!existsSync(path)) {
        throw new Error(`config file not found at ${path}`);
    }
    try {
        const config: T = JSON.parse(readFileSync(path, "utf8"));
        return { path, config };
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new Error(`config file is not valid JSON: ${reason}`, { cause: err });
    }
}

export function readConfig(verb: string, raw: string | undefined): { path: string; config: GuildConfig } {
    return readJsonFile<GuildConfig>(verb, raw);
}

export function requireValid(label: string, validation: { valid: boolean; errors: string[] }): void {
    if (!validation.valid) {
        throw new Error(`${label} validation failed:\n  - ${validation.errors.join("\n  - ")}`);
    }
}

function patchCounts(diff: Diff) {
    return {
        roleCreate: diff.roles.create.length,
        roleUpdate: diff.roles.update.length,
        categoryCreate: diff.categories.create.length,
        categoryUpdate: diff.categories.update.length,
        channelCreate: diff.channels.create.length,
        channelUpdate: diff.channels.update.length,
        permSet: diff.permissions.set.length,
        messages: diff.messages.send.length,
        webhookCreate: diff.webhooks.create.length,
        webhookUpdate: diff.webhooks.update.length,
        channelDelete: diff.delete.channels.length,
    };
}

function assetCount(guild: Diff["guild"]): number {
    return [guild?.icon, guild?.banner, guild?.splash].filter(Boolean).length;
}

function countOps(diff: Diff) {
    const counts = {
        roleCreate: diff.roles.create.length,
        roleUpdate: diff.roles.update.length,
        rolePosition: diff.roles.position.length,
        categoryCreate: diff.categories.create.length,
        categoryUpdate: diff.categories.update.length,
        channelCreate: diff.channels.create.length,
        channelUpdate: diff.channels.update.length,
        permSet: diff.permissions.set.length,
        guild: diff.guild ? 1 : 0,
        guildAssets: assetCount(diff.guild),
        onboarding: diff.onboarding ? 1 : 0,
        messages: diff.messages.send.length,
        webhookCreate: diff.webhooks.create.length,
        webhookUpdate: diff.webhooks.update.length,
        channelDelete: diff.delete.channels.length,
        categoryDelete: diff.delete.categories.length,
        roleDelete: diff.delete.roles.length,
    };
    return { ...counts, ...summarizeOps(counts) };
}

function countPatchOps(diff: Diff) {
    const counts = patchCounts(diff);
    return { ...counts, ...summarizeOps(counts) };
}

function validateOnlyPlan(configPath: string, description: string) {
    return { action: "validate-only" as const, configPath, valid: true, description };
}

export const guildApply = defineVerb({
    meta: {
        name: "apply",
        summary: "apply a JSON server config to the guild: diff against current state, mutate to converge. idempotent.",
        destructive: true,
        flags: [
            {
                name: "config",
                type: "string",
                required: true,
                description: "path to JSON config file (for example guild.declaration.json)",
            },
            { name: "validateOnly", type: "boolean", description: "run validator only, no diff or apply" },
            { name: "skipDelete", type: "boolean", description: "skip the delete section even if --apply" },
        ],
        examples: [
            "csdiscord apply --config guild.declaration.json",
            "csdiscord apply --config guild.declaration.json --apply",
            "csdiscord apply --config guild.declaration.json --validateOnly",
        ],
    },
    async plan({ bridge, flags }) {
        const { path, config } = readConfig("apply", flags.config);
        requireValid("config", validateConfig(config));
        if (config.mode === "preset") {
            throw new Error(APPLY_REFUSES_PRESET);
        }
        if (flags.validateOnly) {
            return validateOnlyPlan(path, "config validated, no diff computed");
        }
        const state = await fetchCurrentState(bridge);
        const persisted = readRefs({ guildId: bridge.config.guildId });
        const { diff, refMap } = computeDiff(config, state, persisted);
        if (flags.skipDelete) {
            diff.delete = { channels: [], categories: [], roles: [] };
        }
        const opCount = countOps(diff);
        return {
            action: "apply config" as const,
            configPath: path,
            opCount,
            diff,
            refMap,
            description: `apply config: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.action === "validate-only") {
            return validated(plan.configPath, "config validated (no mutations)");
        }
        if (plan.opCount.total === 0) {
            return converged("no-op: config matches current state");
        }
        return appliedResult(bridge, plan, "applied ");
    },
});

export const guildPatch = defineVerb({
    meta: {
        name: "patch",
        summary: "apply a partial config delta (validates all refs upfront; never orphan-deletes)",
        destructive: true,
        flags: [
            { name: "config", type: "string", required: true, description: "path to patch JSON file" },
            { name: "validateOnly", type: "boolean", description: "run validators only, no diff or apply" },
        ],
        examples: [
            "csdiscord patch --config delta.json",
            "csdiscord patch --config delta.json --apply",
            "csdiscord patch --config delta.json --validateOnly",
        ],
    },
    async plan({ bridge, flags }) {
        const { path, config } = readConfig("patch", flags.config);
        if (config.mode !== "patch") {
            throw new Error(PATCH_GATE_MODE_PATCH);
        }
        requireValid("config", validateConfig(config));
        const persisted = readRefs({ guildId: bridge.config.guildId });
        requireValid("patch", validatePatchConfig(config, persisted));
        if (flags.validateOnly) {
            return validateOnlyPlan(path, "patch validated, no diff computed");
        }
        const state = await fetchCurrentState(bridge);
        const { diff, refMap } = computeDiff(config, state, persisted);
        const opCount = countPatchOps(diff);
        return {
            action: "patch" as const,
            configPath: path,
            opCount,
            diff,
            refMap,
            description: `patch: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.action === "validate-only") {
            return validated(plan.configPath, "patch validated (no mutations)");
        }
        if (plan.opCount.total === 0) {
            return converged("no-op: patch already converged");
        }
        return appliedResult(bridge, plan, "applied patch: ");
    },
});
