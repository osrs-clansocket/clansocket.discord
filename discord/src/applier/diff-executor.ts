import { journalAppend } from "../bridge/mutation-journal.ts";
import { auditPost } from "../bridge/audit-poster.ts";
import { writeRefs, pruneRefs } from "../bridge/refs-sidecar.ts";
import { fetchCurrentState } from "./state-fetcher.ts";
import { renderApplySummary } from "./summary-renderer.ts";
import type { ExecutorContext } from "../types/applier-types.ts";
import type { RefMap } from "../types/preset-types.ts";
import {
    applyRoleCreates,
    applyRoleUpdates,
    applyCategoryCreates,
    applyCategoryUpdates,
    applyChannelCreates,
    applyChannelUpdates,
    applyRolePositions,
    applyPermissions,
    applyGuild,
    applyOnboarding,
    applyMessages,
    applyWebhooks,
    applyWebhookUpdates,
    applyDeletes,
} from "./executor-sections.ts";

const PACE_MS = 150;
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

function createRunHelper(bridge: any, ops: any[], errors: any[]) {
    return async function run(label: string, verbModule: any, flags: any) {
        try {
            const plan = await verbModule.plan({ bridge, flags });
            const result = await verbModule.apply({ bridge, plan, flags });
            const ts = new Date().toISOString();
            journalAppend(
                {
                    ts,
                    verb: verbModule.meta.name,
                    via: "apply",
                    plan,
                    result: result.result,
                    inverse: result.inverse ?? null,
                },
                { guildId: bridge.config.guildId },
            );
            ops.push({ label, verb: verbModule.meta.name, result: result.result, summary: result.summary });
            await sleep(PACE_MS);
            return result;
        } catch (err: any) {
            errors.push({ label, verb: verbModule.meta.name, message: err?.message ?? String(err) });
            return null;
        }
    };
}

async function postAuditSummary(ctx: ExecutorContext) {
    if (!ctx.bridge.config.auditChannelId) return { posted: false };
    const summary = renderApplySummary({
        diff: ctx.diff,
        refMap: ctx.refMap,
        ops: ctx.ops,
        errors: ctx.errors,
        everyoneId: ctx.bridge.config.guildId,
    });
    return await auditPost(ctx.bridge, summary, { tone: applyTone(ctx) });
}

function applyTone(ctx: ExecutorContext): "success" | "warning" | "error" {
    if (ctx.errors.length === 0) return "success";
    if (ctx.ops.length > 0) return "warning";
    return "error";
}

async function persistRefsFromLive(bridge: any, refMap: RefMap): Promise<void> {
    const liveState = await fetchCurrentState(bridge);
    writeRefs(pruneRefs(refMap, liveState), { guildId: bridge.config.guildId });
}

export async function executeDiff(bridge: any, diff: any, refMap: any) {
    const ops: any[] = [];
    const errors: any[] = [];
    const run = createRunHelper(bridge, ops, errors);
    const ctx: ExecutorContext = { bridge, diff, refMap, ops, errors, run };

    await applyRoleCreates(ctx);
    await applyRoleUpdates(ctx);
    await applyCategoryCreates(ctx);
    await applyCategoryUpdates(ctx);
    await applyChannelCreates(ctx);
    await applyChannelUpdates(ctx);
    await applyRolePositions(ctx);
    await applyPermissions(ctx);
    await applyGuild(ctx);
    await applyOnboarding(ctx);
    await applyMessages(ctx);
    await applyWebhooks(ctx);
    await applyWebhookUpdates(ctx);
    await applyDeletes(ctx);

    await persistRefsFromLive(bridge, refMap);

    const audit = await postAuditSummary(ctx);
    return { ops, errors, refMap, audit };
}
