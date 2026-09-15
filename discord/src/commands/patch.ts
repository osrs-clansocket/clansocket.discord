import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { validateConfig } from "../applier/config-validator.ts";
import { validatePatchConfig } from "../applier/patch-validator.ts";
import { fetchCurrentState } from "../applier/state-fetcher.ts";
import { computeDiff } from "../applier/diff-computer.ts";
import { executeDiff } from "../applier/diff-executor.ts";
import { summarizeOps } from "../applier/op-summarizer.ts";
import { readRefs } from "../bridge/refs-sidecar.ts";
import { defineVerb } from "../bridge/verb-registry.ts";
import { PATCH_GATE_MODE_PATCH } from "../strings/preset-strings.ts";

export default defineVerb({
    meta: {
        name: "patch",
        summary: "apply a partial config delta (validates all refs upfront; never orphan-deletes)",
        destructive: true,
        flags: [
            { name: "config", type: "string", required: true, description: "path to patch JSON file" },
            { name: "validateOnly", type: "boolean", description: "run validators only, no diff or apply" },
        ],
        examples: [
            "csd patch --config delta.json",
            "csd patch --config delta.json --apply",
            "csd patch --config delta.json --validateOnly",
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.config) throw new Error("patch requires --config <path>");
        const path = resolve(process.cwd(), flags.config);
        if (!existsSync(path)) throw new Error(`config file not found at ${path}`);
        let config;
        try {
            config = JSON.parse(readFileSync(path, "utf8"));
        } catch (err: any) {
            throw new Error(`config file is not valid JSON: ${err.message}`);
        }
        if (config.mode !== "patch") throw new Error(PATCH_GATE_MODE_PATCH);
        const structuralValidation = validateConfig(config);
        if (!structuralValidation.valid) {
            throw new Error(`config validation failed:\n  - ${structuralValidation.errors.join("\n  - ")}`);
        }
        const persisted = readRefs({ guildId: bridge.config.guildId });
        const patchValidation = validatePatchConfig(config, persisted);
        if (!patchValidation.valid) {
            throw new Error(`patch validation failed:\n  - ${patchValidation.errors.join("\n  - ")}`);
        }
        if (flags.validateOnly) {
            return {
                action: "validate-only",
                configPath: path,
                valid: true,
                description: "patch validated, no diff computed",
            };
        }
        const state = await fetchCurrentState(bridge);
        const { diff, refMap } = computeDiff(config, state, persisted);
        const opCount = countPatchOps(diff);
        return {
            action: "patch",
            configPath: path,
            opCount,
            diff,
            refMap,
            description: `patch: ${opCount.total} ops (${opCount.summary})`,
        };
    },
    async apply({ bridge, plan }) {
        if (plan.action === "validate-only") {
            return {
                result: { valid: true, configPath: plan.configPath },
                inverse: null,
                summary: "patch validated (no mutations)",
            };
        }
        if (plan.opCount.total === 0) {
            return {
                result: { opsApplied: 0, errors: 0 },
                inverse: null,
                summary: "no-op: patch already converged",
            };
        }
        const { ops, errors, audit } = await executeDiff(bridge, plan.diff, plan.refMap);
        return {
            result: { opsApplied: ops.length, errors: errors.length, errorDetails: errors, audit },
            inverse: null,
            summary: `applied patch: ${ops.length} ops, ${errors.length} errors`,
        };
    },
});

function countPatchOps(diff: any) {
    const counts = {
        roleCreate: diff.roles.create.length,
        roleUpdate: diff.roles.update.length,
        categoryCreate: diff.categories.create.length,
        categoryUpdate: diff.categories.update?.length ?? 0,
        channelCreate: diff.channels.create.length,
        channelUpdate: diff.channels.update.length,
        permSet: diff.permissions.set.length,
        messages: diff.messages.send.length,
        webhookCreate: diff.webhooks?.create.length ?? 0,
        webhookUpdate: diff.webhooks?.update?.length ?? 0,
    };
    return { ...counts, ...summarizeOps(counts) };
}
