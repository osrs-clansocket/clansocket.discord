import { validateConfig } from "../../core/validators/guild.validator.ts";
import { validatePatchConfig } from "../../core/validators/reference.validator.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import { readConfig } from "../readers/preset.reader.ts";
import { needsPreview } from "../resolvers/setting.resolver.ts";
import { requireNamed } from "../../core/rules/difference.rule.ts";
import { computeDiff } from "../../core/builders/difference.builder.ts";
import { executeDiff } from "../orchestrators/difference.orchestrator.ts";
import { countOps } from "../../core/formatters/operation.formatter.ts";
import { readRefs } from "../storage/reference.storage.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { APPLY_REFUSES_PRESET, PATCH_GATE_MODE_PATCH } from "../../presentation/strings/preset.strings.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type { Diff, FailedOp } from "../../core/types/difference.types.ts";
import type { RefMap } from "../../core/types/preset.types.ts";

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

export const DELETES_FLAG = {
    name: "deletes",
    type: "string",
    description: "deletes of the preview, required with --apply unless it is empty",
} as const;

function deletionsOf(diff: Diff): Map<string, string> {
    const { channels, categories, roles, webhooks } = diff.delete;
    const gone = [...channels, ...categories.flatMap((category) => category.children)];
    return new Map([
        ...gone.map((c): [string, string] => [c.id, `#${c.name}`]),
        ...roles.map((r): [string, string] => [r.id, `@${r.name}`]),
        ...webhooks.map((w): [string, string] => [w.id, `webhook ${w.name}`]),
    ]);
}

export function deletesOf(diff: Diff): string {
    return [...deletionsOf(diff).keys()].join(",");
}

export async function appliedResult(bridge: Bridge, plan: DiffPlan, prefix: string, deletes: string | undefined) {
    if (needsPreview(bridge.config)) {
        requireNamed(deletionsOf(plan.diff), deletes);
    }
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

export function requireValid(label: string, validation: { valid: boolean; errors: string[] }): void {
    if (!validation.valid) {
        throw new Error(`${label} validation failed:\n  - ${validation.errors.join("\n  - ")}`);
    }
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
            DELETES_FLAG,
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
        const persisted = readRefs({ guildId: bridge.config.guildId });
        const { diff, refMap } = computeDiff(config, await fetchCurrentState(bridge), persisted);
        if (flags.skipDelete) {
            diff.delete = { channels: [], categories: [], roles: [], webhooks: [] };
        }
        const opCount = countOps(diff);
        return {
            action: "apply config" as const,
            configPath: path,
            opCount,
            deletes: deletesOf(diff),
            diff,
            refMap,
            description: `apply config: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan, flags }) {
        if (plan.action === "validate-only") {
            return validated(plan.configPath, "config validated (no mutations)");
        }
        if (plan.opCount.total === 0) {
            return converged("no-op: config matches current state");
        }
        return appliedResult(bridge, plan, "applied ", flags.deletes);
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
            DELETES_FLAG,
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
        const opCount = countOps(diff);
        return {
            action: "patch" as const,
            configPath: path,
            opCount,
            deletes: deletesOf(diff),
            diff,
            refMap,
            description: `patch: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan, flags }) {
        if (plan.action === "validate-only") {
            return validated(plan.configPath, "patch validated (no mutations)");
        }
        if (plan.opCount.total === 0) {
            return converged("no-op: patch already converged");
        }
        return appliedResult(bridge, plan, "applied patch: ", flags.deletes);
    },
});
