import { writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
    loadBuild,
    loadDupes,
    loadEslint,
    loadGlsl,
    loadLoc,
    loadPurgecss,
    loadStylelint,
    loadTest,
    loadTypecheck,
    readJsonIfExists,
} from "./aggregate-loaders.mjs";

const REPORTS_DIR = fileURLToPath(new URL("../.lint-reports/", import.meta.url));

function toolErrorCount(tool) {
    return typeof tool.errors === "number" ? tool.errors : tool.hits;
}

function formatToolLine(tool) {
    const errors = toolErrorCount(tool);
    const warnings = tool.hits - errors;
    let detail = "no report";
    if (tool.available) {
        const parts = [];
        if (errors > 0) parts.push(`${errors} error${errors === 1 ? "" : "s"}`);
        if (warnings > 0) parts.push(`${warnings} warning${warnings === 1 ? "" : "s"}`);
        detail = parts.length === 0 ? "0 hits" : parts.join(", ");
    }
    const tag = errors > 0 ? "FAIL" : "PASS";
    return `- **${tool.tool}** — ${tag} (${detail})`;
}

function formatEntry(entry) {
    const loc = entry.line ? `:${entry.line}` : "";
    const col = entry.column ? `:${entry.column}` : "";
    const sevTag = entry.severity === "warning" ? " [warn]" : "";
    return `- \`${entry.file}${loc}${col}\`${sevTag} — ${entry.message}`;
}

function formatRuleSection(ruleKey, ruleData) {
    const lines = [];
    const errors = typeof ruleData.errors === "number" ? ruleData.errors : ruleData.hits;
    const warnings = ruleData.hits - errors;
    const counts = [];
    if (errors > 0) counts.push(`${errors} error${errors === 1 ? "" : "s"}`);
    if (warnings > 0) counts.push(`${warnings} warning${warnings === 1 ? "" : "s"}`);
    const summary = counts.length > 0 ? counts.join(", ") : `${ruleData.hits} hits`;
    lines.push(`### \`${ruleKey}\` (${ruleData.tool}) — ${summary}`);
    lines.push("");
    for (const entry of ruleData.entries.slice(0, 50)) lines.push(formatEntry(entry));
    if (ruleData.entries.length > 50) {
        lines.push(`- _…and ${ruleData.entries.length - 50} more_`);
    }
    lines.push("");
    return lines;
}

function formatMd(summary) {
    const lines = [];
    lines.push("# Verify Report", "", `Generated ${summary.generatedAt}`, "", "## Status", "");
    for (const tool of summary.tools) lines.push(formatToolLine(tool));
    lines.push("");
    if (summary.totalHits === 0) {
        lines.push("All steps clean.");
        return lines.join("\n");
    }
    lines.push("## Violations by Rule", "");
    const rulesEntries = Object.entries(summary.rules).sort((a, b) => b[1].hits - a[1].hits);
    for (const [ruleKey, ruleData] of rulesEntries) lines.push(...formatRuleSection(ruleKey, ruleData));
    return lines.join("\n");
}

(async () => {
    const typecheck = loadTypecheck(await readJsonIfExists(join(REPORTS_DIR, "typecheck.json")));
    const eslint = loadEslint(await readJsonIfExists(join(REPORTS_DIR, "eslint.json")));
    const loc = loadLoc(await readJsonIfExists(join(REPORTS_DIR, "loc.json")));
    const stylelint = loadStylelint(await readJsonIfExists(join(REPORTS_DIR, "stylelint.json")));
    const glsl = loadGlsl(await readJsonIfExists(join(REPORTS_DIR, "glsl.json")));
    const purgecss = loadPurgecss(await readJsonIfExists(join(REPORTS_DIR, "purgecss.json")));
    const dupes = loadDupes(await readJsonIfExists(join(REPORTS_DIR, "jscpd-report.json")));
    const test = loadTest(await readJsonIfExists(join(REPORTS_DIR, "test.json")));
    const build = loadBuild(await readJsonIfExists(join(REPORTS_DIR, "build.json")));

    const tools = [typecheck, eslint, loc, stylelint, glsl, purgecss, dupes, test, build];
    const totalHits = tools.reduce((sum, t) => sum + t.hits, 0);
    const totalErrors = tools.reduce((sum, t) => sum + toolErrorCount(t), 0);
    const totalWarnings = totalHits - totalErrors;
    const allRules = {};
    for (const t of tools) {
        for (const [key, data] of Object.entries(t.rules)) allRules[key] = data;
    }

    const summary = {
        generatedAt: new Date().toISOString(),
        totalHits,
        totalErrors,
        totalWarnings,
        tools: tools.map((t) => ({
            tool: t.tool,
            available: t.available,
            hits: t.hits,
            errors: toolErrorCount(t),
        })),
        rules: allRules,
    };

    await writeFile(join(REPORTS_DIR, "summary.json"), JSON.stringify(summary, null, 2));
    await writeFile(join(REPORTS_DIR, "summary.md"), formatMd(summary));

    const reportPath = relative(process.cwd(), join(REPORTS_DIR, "summary.md"));
    if (totalHits === 0) {
        console.log(`[aggregate] all clean — ${reportPath}`);
        process.exit(0);
    }
    if (totalErrors === 0) {
        console.log(`[aggregate] ${totalWarnings} warning(s), no errors — passing. See ${reportPath}`);
        process.exit(0);
    }
    console.log(`[aggregate] ${totalErrors} error(s), ${totalWarnings} warning(s) — see ${reportPath}`);
    process.exit(1);
})();
