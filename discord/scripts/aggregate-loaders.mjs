import { readFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = fileURLToPath(new URL("../", import.meta.url));

export async function readJsonIfExists(path) {
    try {
        await access(path);
        const raw = await readFile(path, "utf8");
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

export function relativizeFile(absOrRel) {
    if (typeof absOrRel !== "string") return "<unknown>";
    if (absOrRel.startsWith(PROJECT_ROOT)) return absOrRel.slice(PROJECT_ROOT.length).split("\\").join("/");
    return absOrRel.split("\\").join("/");
}

export function loadTypecheck(data) {
    if (!data) return { tool: "typecheck", available: false, hits: 0, rules: {} };
    const rules = {};
    for (const e of data.errors ?? []) {
        const key = e.code || "TS???";
        if (!rules[key]) rules[key] = { tool: "typecheck", hits: 0, entries: [] };
        rules[key].hits++;
        rules[key].entries.push({
            file: relativizeFile(e.file),
            line: e.line,
            column: e.column,
            message: e.message,
        });
    }
    return { tool: "typecheck", available: true, hits: (data.errors ?? []).length, rules };
}

export function loadEslint(data) {
    if (!data) return { tool: "eslint", available: false, hits: 0, rules: {} };
    const rules = {};
    let total = 0;
    for (const fileEntry of data ?? []) {
        for (const m of fileEntry.messages ?? []) {
            const key = m.ruleId || "<parse-error>";
            if (!rules[key]) rules[key] = { tool: "eslint", hits: 0, entries: [] };
            rules[key].hits++;
            rules[key].entries.push({
                file: relativizeFile(fileEntry.filePath),
                line: m.line,
                column: m.column,
                message: m.message,
                severity: m.severity === 2 ? "error" : "warning",
            });
            total++;
        }
    }
    return { tool: "eslint", available: true, hits: total, rules };
}

export function loadStylelint(data) {
    if (!data) return { tool: "stylelint", available: false, hits: 0, errors: 0, rules: {} };
    const rules = {};
    let total = 0;
    let errors = 0;
    for (const fileEntry of data ?? []) {
        for (const w of fileEntry.warnings ?? []) {
            const key = w.rule || "<parse-error>";
            if (!rules[key]) rules[key] = { tool: "stylelint", hits: 0, errors: 0, entries: [] };
            rules[key].hits++;
            const isError = w.severity !== "warning";
            if (isError) {
                rules[key].errors++;
                errors++;
            }
            rules[key].entries.push({
                file: relativizeFile(fileEntry.source),
                line: w.line,
                column: w.column,
                message: w.text,
                severity: w.severity,
            });
            total++;
        }
    }
    return { tool: "stylelint", available: true, hits: total, errors, rules };
}

export function loadPurgecss(data) {
    if (!data) return { tool: "purgecss", available: false, hits: 0, rules: {} };
    const unused = data.unused ?? [];
    const rules = {};
    if (unused.length > 0) {
        rules["unused-selector"] = {
            tool: "purgecss",
            hits: unused.length,
            entries: unused.map((u) => ({
                file: relativizeFile(u.file),
                message: `Unused selector: ${u.selector}`,
            })),
        };
    }
    return { tool: "purgecss", available: true, hits: unused.length, rules };
}

export function loadGlsl(data) {
    if (!data) return { tool: "glsl", available: false, hits: 0, rules: {} };
    const errors = data.errors ?? [];
    const rules = {};
    for (const e of errors) {
        const key = `glsl/${e.rule}`;
        if (!rules[key]) rules[key] = { tool: "glsl", hits: 0, entries: [] };
        rules[key].hits++;
        rules[key].entries.push({
            file: relativizeFile(e.file),
            line: e.line,
            message: e.message,
        });
    }
    return { tool: "glsl", available: true, hits: errors.length, rules };
}

export function loadLoc(data) {
    if (!data) return { tool: "loc-check", available: false, hits: 0, rules: {} };
    const violations = data.violations ?? [];
    const rules = {};
    if (violations.length > 0) {
        rules["loc-cap-exceeded"] = {
            tool: "loc-check",
            hits: violations.length,
            entries: violations.map((v) => ({
                file: relativizeFile(v.file),
                message: `${v.count} non-blank lines (cap ${data.maxLines})`,
            })),
        };
    }
    return { tool: "loc-check", available: true, hits: violations.length, rules };
}

export function loadDupes(data) {
    if (!data) return { tool: "dupes", available: false, hits: 0, rules: {} };
    const dupes = data.duplicates ?? [];
    const rules = {};
    if (dupes.length > 0) {
        rules["jscpd-duplicate"] = {
            tool: "dupes",
            hits: dupes.length,
            entries: dupes.map((d) => ({
                file: relativizeFile(d.firstFile?.name ?? ""),
                line: d.firstFile?.start ?? 0,
                message: `Duplicate of ${relativizeFile(d.secondFile?.name ?? "")} (${d.lines ?? 0} lines)`,
            })),
        };
    }
    return { tool: "dupes", available: true, hits: dupes.length, rules };
}

export function loadTest(data) {
    if (!data) return { tool: "test", available: false, hits: 0, rules: {} };
    const rules = {};
    let total = 0;
    const numFailed = data.numFailedTests ?? 0;
    if (numFailed > 0) {
        const failures = [];
        for (const tr of data.testResults ?? []) {
            for (const a of tr.assertionResults ?? []) {
                if (a.status === "failed") {
                    failures.push({
                        file: relativizeFile(tr.name ?? ""),
                        message: `${a.fullName || a.title}: ${(a.failureMessages ?? []).join(" | ")}`,
                    });
                    total++;
                }
            }
        }
        rules["test-failed"] = { tool: "test", hits: total, entries: failures };
    }
    return { tool: "test", available: true, hits: total, rules };
}

export function loadBuild(data) {
    if (!data) return { tool: "build", available: false, hits: 0, rules: {} };
    if (data.status === "pass") return { tool: "build", available: true, hits: 0, rules: {} };
    const rules = {
        "build-failed": {
            tool: "build",
            hits: (data.errors ?? []).length || 1,
            entries: (data.errors ?? []).map((line) => ({ file: "<build>", message: line })),
        },
    };
    return { tool: "build", available: true, hits: (data.errors ?? []).length || 1, rules };
}
