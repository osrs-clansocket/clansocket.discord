import { journalVerbRun } from "../storage/journal.storage.ts";
import { auditPost, type AuditPostResult } from "../writers/audit.writer.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { writeRefs } from "../storage/reference.storage.ts";
import { pruneRefs } from "../../core/rules/reference.rule.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import { outcomeTone, renderApplySummary } from "../../presentation/reporters/summary.reporter.ts";
import type { AppliedOp, Diff, ExecutorContext, FailedOp, VerbRun } from "../../core/types/difference.types.ts";
import type { RefMap } from "../../core/types/preset.types.ts";
import { applyRoleCreates, applyRoleUpdates, applyRolePositions } from "./difference.role.orchestrator.ts";
import {
    applyCategoryCreates,
    applyCategoryUpdates,
    applyChannelCreates,
    applyChannelUpdates,
} from "./difference.channel.orchestrator.ts";
import { applyCategoryPermissions, applyChannelPermissions } from "./difference.permission.orchestrator.ts";
import { applyGuild } from "./difference.guild.orchestrator.ts";
import { applyOnboarding } from "./difference.onboarding.orchestrator.ts";
import { applyMessages } from "./difference.message.orchestrator.ts";
import { applyWebhooks, applyWebhookUpdates } from "./difference.webhook.orchestrator.ts";
import { applyDeletes } from "./difference.removal.orchestrator.ts";

const PACE_MS = 150;
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

function createRunHelper(bridge: Bridge, ops: AppliedOp[], errors: FailedOp[]): VerbRun {
    return async function run(label, verbModule, flags) {
        const verb = verbModule.meta.name;
        try {
            if (!verbModule.plan || !verbModule.apply) {
                throw new Error(`${verb} is not a mutator`);
            }
            const plan = await verbModule.plan({ bridge, flags });
            const result = await verbModule.apply({ bridge, plan, flags });
            journalVerbRun({ guildId: bridge.config.guildId, verb, plan, result, tags: { via: "apply" } });
            ops.push({ label, verb, result: result.result, summary: result.summary });
            await sleep(PACE_MS);
            return result;
        } catch (err) {
            errors.push({ label, verb, message: err instanceof Error ? err.message : String(err) });
            return null;
        }
    };
}

async function postAuditSummary(ctx: ExecutorContext): Promise<AuditPostResult> {
    if (!ctx.bridge.config.auditChannelId) {
        return { posted: false };
    }
    const summary = renderApplySummary({
        diff: ctx.diff,
        refMap: ctx.refMap,
        ops: ctx.ops,
        errors: ctx.errors,
        everyoneId: ctx.bridge.config.guildId,
    });
    return await auditPost(ctx.bridge, summary, { tone: outcomeTone(ctx.ops.length, ctx.errors.length) });
}

async function persistRefsFromLive(bridge: Bridge, refMap: RefMap): Promise<void> {
    const liveState = await fetchCurrentState(bridge);
    writeRefs(pruneRefs(refMap, liveState), { guildId: bridge.config.guildId });
}

export async function applySections(ctx: ExecutorContext): Promise<void> {
    await applyRoleCreates(ctx);
    await applyRoleUpdates(ctx);
    await applyCategoryCreates(ctx);
    await applyCategoryUpdates(ctx);
    const unset = await applyCategoryPermissions(ctx);
    await applyChannelCreates(ctx, unset);
    await applyChannelUpdates(ctx);
    await applyRolePositions(ctx);
    await applyChannelPermissions(ctx);
    await applyGuild(ctx);
    await applyOnboarding(ctx);
    await applyMessages(ctx);
    await applyWebhooks(ctx);
    await applyWebhookUpdates(ctx);
    await applyDeletes(ctx);
}

export async function executeDiff(bridge: Bridge, diff: Diff, refMap: RefMap) {
    const ops: AppliedOp[] = [];
    const errors: FailedOp[] = [];
    const run = createRunHelper(bridge, ops, errors);
    const ctx: ExecutorContext = { bridge, diff, refMap, ops, errors, run };

    await applySections(ctx);
    await persistRefsFromLive(bridge, refMap);

    const audit = await postAuditSummary(ctx);
    return { ops, errors, refMap, audit };
}
