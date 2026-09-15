import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractFullState } from "../applier/state-extractor.ts";
import { runAudit } from "../applier/audit-orchestrator.ts";
import { auditPost } from "../bridge/audit-poster.ts";
import { defineVerb } from "../bridge/verb-registry.ts";
import { AUDIT_TITLE_RUN } from "../strings/audit-strings.ts";

const FIELD_VALUE_CAP = 1024;

function loadConfig(flags: any): any {
    if (!flags.config) return null;
    const path = resolve(process.cwd(), flags.config);
    if (!existsSync(path)) return null;
    try {
        return JSON.parse(readFileSync(path, "utf8"));
    } catch {
        return null;
    }
}

function pickTone(critical: number, warning: number): "success" | "warning" | "error" {
    if (critical > 0) return "error";
    if (warning > 0) return "warning";
    return "success";
}

function bulletField(name: string, findings: any[]): { name: string; value: string } | null {
    if (findings.length === 0) return null;
    let value = findings.map((f) => `- ${f.message}`).join("\n");
    if (value.length > FIELD_VALUE_CAP) value = value.slice(0, FIELD_VALUE_CAP - 3) + "...";
    return { name: `${name} (${findings.length})`, value };
}

function buildAuditEmbed(report: any): any {
    const fields: any[] = [];
    const critical = report.findings.filter((f: any) => f.severity === "critical");
    const warning = report.findings.filter((f: any) => f.severity === "warning");
    const info = report.findings.filter((f: any) => f.severity === "info");
    const critField = bulletField("Critical", critical);
    if (critField) fields.push(critField);
    const warnField = bulletField("Warnings", warning);
    if (warnField) fields.push(warnField);
    const infoField = bulletField("Info", info);
    if (infoField) fields.push(infoField);
    fields.push({
        name: "Coverage",
        value: `${report.checks.length} checks: ${report.checks.join(" · ")}`.slice(0, FIELD_VALUE_CAP),
    });
    return {
        title: AUDIT_TITLE_RUN,
        description: `**${report.counts.total}** findings · ${report.counts.critical} critical · ${report.counts.warning} warnings · ${report.counts.info} info`,
        fields,
        timestamp: report.auditedAt,
    };
}

export default defineVerb({
    meta: {
        name: "audit:run",
        summary:
            "audit the guild for perms gaps, stale state, slug collisions, missing topics, automod coverage. Optionally posts findings as branded embed to claudit.",
        destructive: false,
        flags: [
            {
                name: "config",
                type: "string",
                description: "path to discord-server.json for intent hints (intentionallyDivergent / webhookExpected)",
            },
            {
                name: "botRoleName",
                type: "string",
                description: "name of this bot's role in the guild (for bot-hierarchy check)",
            },
            { name: "out", type: "string", description: "write report JSON to file" },
            {
                name: "post",
                type: "boolean",
                description: "post findings as branded embed to DISCORD_AUDIT_CHANNEL_ID",
            },
            {
                name: "severity",
                type: "string",
                description: "filter findings: critical | warning | info (default: all)",
            },
        ],
        examples: [
            "csd audit:run --pretty",
            "csd audit:run --config discord-server.json --botRoleName ClanSocket.com --post",
            "csd audit:run --out audit.json --severity warning",
        ],
    },
    async run({ bridge, flags }) {
        const config = loadConfig(flags);
        const state = await extractFullState(bridge, { sections: ["all"] });
        let report = runAudit(state, { config, botRoleNameHint: flags.botRoleName });
        if (flags.severity) {
            const filtered = report.findings.filter((f: any) => f.severity === flags.severity);
            report = { ...report, findings: filtered, counts: { ...report.counts, total: filtered.length } };
        }
        if (flags.out) {
            const outPath = resolve(process.cwd(), flags.out);
            writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");
        }
        let posted: any = { posted: false, reason: "not-requested" };
        if (flags.post && bridge.config.auditChannelId) {
            const embed = buildAuditEmbed(report);
            const tone = pickTone(report.counts.critical, report.counts.warning);
            posted = await auditPost(bridge, { embeds: [embed] }, { tone });
        }
        return { ...report, audit: posted };
    },
});
