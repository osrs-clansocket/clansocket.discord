import { AUDIT_PREFIX_CSD } from "../strings/audit-strings.ts";

interface FinalizeInput {
    bridge: any;
    verbName: string;
    plan: any;
    result: { result?: any; inverse?: any; summary?: string };
    reason: string | null;
}

interface FinalizeOutput {
    journaled: string;
    audit: Record<string, any>;
}

function extractReason(rawReason: unknown): string | null {
    if (typeof rawReason !== "string") return null;
    const trimmed = rawReason.trim();
    return trimmed ? trimmed : null;
}

function buildAuditEmbed(verbName: string, summary: string, reason: string | null, ts: string): any {
    const embed: any = { title: `${AUDIT_PREFIX_CSD}${verbName}`, description: summary, color: 5793266, timestamp: ts };
    if (reason) embed.fields = [{ name: "Reason", value: reason }];
    return embed;
}

export function readReasonFlag(flags: Record<string, any>): string | null {
    return extractReason(flags.reason);
}

export async function finalizeMutator(input: FinalizeInput): Promise<FinalizeOutput> {
    const { bridge, verbName, plan, result, reason } = input;
    const { journalAppend } = await import("../bridge/mutation-journal.ts");
    const ts = new Date().toISOString();
    const entry = journalAppend(
        { ts, verb: verbName, reason, plan, result: result.result, inverse: result.inverse ?? null },
        { guildId: bridge.config.guildId },
    );
    if (!bridge.config.auditChannelId) {
        return { journaled: entry.ts, audit: { posted: false } };
    }
    const { auditPost } = await import("../bridge/audit-poster.ts");
    const summary = result.summary ?? verbName;
    const embed = buildAuditEmbed(verbName, summary, reason, ts);
    const audit = await auditPost(bridge, { embeds: [embed] }, { tone: "info" });
    return { journaled: entry.ts, audit };
}
