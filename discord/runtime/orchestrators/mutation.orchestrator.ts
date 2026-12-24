import type { APIEmbed } from "discord.js";
import { AUDIT_PREFIX } from "../../presentation/strings/audit.strings.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type { VerbApplyResult } from "../../core/types/verb.types.ts";
import type { AuditPostResult } from "../writers/audit.writer.ts";

const MUTATION_COLOR = 5793266;

interface FinalizeInput {
    bridge: Bridge;
    verbName: string;
    plan: unknown;
    result: VerbApplyResult;
    reason: string | null;
}

interface FinalizeOutput {
    journaled: string;
    audit: AuditPostResult;
}

function extractReason(rawReason: unknown): string | null {
    if (typeof rawReason !== "string") {
        return null;
    }
    const trimmed = rawReason.trim();
    return trimmed ? trimmed : null;
}

function buildAuditEmbed(verbName: string, summary: string, reason: string | null, ts: string): APIEmbed {
    const embed: APIEmbed = {
        title: `${AUDIT_PREFIX}${verbName}`,
        description: summary,
        color: MUTATION_COLOR,
        timestamp: ts,
    };
    if (reason) {
        embed.fields = [{ name: "Reason", value: reason }];
    }
    return embed;
}

export function readReasonFlag(reason: string | undefined): string | null {
    return extractReason(reason);
}

export async function finalizeMutator(input: FinalizeInput): Promise<FinalizeOutput> {
    const { bridge, verbName, plan, result, reason } = input;
    const { journalVerbRun } = await import("../storage/journal.storage.ts");
    const entry = journalVerbRun({ guildId: bridge.config.guildId, verb: verbName, plan, result, tags: { reason } });
    if (!bridge.config.auditChannelId) {
        return { journaled: entry.ts, audit: { posted: false } };
    }
    const { auditPost } = await import("../writers/audit.writer.ts");
    const embed = buildAuditEmbed(verbName, result.summary || verbName, reason, entry.ts);
    const audit = await auditPost(bridge, { embeds: [embed] }, { tone: "info" });
    return { journaled: entry.ts, audit };
}
