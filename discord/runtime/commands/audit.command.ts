import type { APIEmbed } from "discord.js";
import { writeJson } from "./guild.capture.command.ts";
import { requireValid } from "./guild.difference.command.ts";
import { readConfig } from "../readers/preset.reader.ts";
import { validateConfig } from "../../core/validators/guild.validator.ts";
import { capField } from "../../core/formatters/markup.formatter.ts";
import { extractFullState, type CaptureState } from "../extractors/guild.extractor.ts";
import { runAudit } from "../../core/orchestrators/audit.orchestrator.ts";
import { auditPost, type AuditPostResult } from "../writers/audit.writer.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { AUDIT_TITLE_RUN } from "../../presentation/strings/audit.strings.ts";
import type { AuditState } from "../../core/types/audit.types.ts";
import type { AuditReport, Finding, Severity } from "../../core/types/finding.types.ts";
import type { GuildConfig } from "../../core/types/preset.types.ts";

function loadConfig(configPath: string | undefined): GuildConfig | undefined {
    if (!configPath) {
        return undefined;
    }
    const { config } = readConfig("audit:run", configPath);
    requireValid("config", validateConfig(config));
    return config;
}

function auditStateOf(capture: CaptureState): AuditState {
    const { guild, roles, categories, channels } = capture;
    if (!guild || !roles || !categories || !channels) {
        throw new Error("audit:run: the capture lacks the guild, roles, categories or channels section");
    }
    return {
        guild,
        roles,
        categories,
        channels,
        webhooks: capture.webhooks,
        invites: capture.invites,
        automod: capture.automod,
    };
}

function pickTone(critical: number, warning: number): "success" | "warning" | "error" {
    if (critical > 0) {
        return "error";
    }
    return warning > 0 ? "warning" : "success";
}

function bulletField(name: string, findings: Finding[]): { name: string; value: string } | null {
    if (findings.length === 0) {
        return null;
    }
    return { name: `${name} (${findings.length})`, value: capField(findings.map((f) => `- ${f.message}`).join("\n")) };
}

const SEVERITY_FIELDS: readonly [Severity, string][] = [
    ["critical", "Critical"],
    ["warning", "Warnings"],
    ["info", "Info"],
];

function ofSeverity(report: AuditReport, severity: Severity): Finding[] {
    return report.findings.filter((f) => f.severity === severity);
}

function buildAuditEmbed(report: AuditReport, unread: string[]): APIEmbed {
    const bullets = SEVERITY_FIELDS.map(([severity, name]) => bulletField(name, ofSeverity(report, severity)));
    const fields = bullets.filter((f) => f !== null);
    fields.push({ name: "Coverage", value: capField(`${report.checks.length} checks: ${report.checks.join(" · ")}`) });
    if (unread.length > 0) {
        fields.push({ name: "Not read", value: capField(unread.join(" · ")) });
    }
    const { total, critical, warning, info } = report.counts;
    return {
        title: AUDIT_TITLE_RUN,
        description: `**${total}** findings · ${critical} critical · ${warning} warnings · ${info} info`,
        fields,
        timestamp: report.auditedAt,
    };
}

function bySeverity(report: AuditReport, severity: string | undefined): AuditReport {
    if (!severity) {
        return report;
    }
    const filtered = report.findings.filter((f) => f.severity === severity);
    return { ...report, findings: filtered, counts: { ...report.counts, total: filtered.length } };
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
                description:
                    "path to guild.declaration.json for intent hints (intentionallyDivergent / webhookExpected)",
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
            "csdiscord audit:run --pretty",
            "csdiscord audit:run --config guild.declaration.json --botRoleName ClanSocket.com --post",
            "csdiscord audit:run --out audit.json --severity warning",
        ],
    },
    async run({ bridge, flags }) {
        const capture = await extractFullState(bridge, { sections: ["all"] });
        const options = { config: loadConfig(flags.config), botRoleNameHint: flags.botRoleName };
        const full = runAudit(auditStateOf(capture), new Date().toISOString(), options);
        const report = { ...bySeverity(full, flags.severity), unread: capture.unread };
        if (flags.out) {
            writeJson(flags.out, report);
        }
        let posted: AuditPostResult = { posted: false, reason: "not-requested" };
        if (flags.post && bridge.config.auditChannelId) {
            const tone = pickTone(report.counts.critical, report.counts.warning);
            const embed = buildAuditEmbed(report, Object.keys(capture.unread));
            posted = await auditPost(bridge, { embeds: [embed] }, { tone });
        }
        return { ...report, audit: posted };
    },
});
