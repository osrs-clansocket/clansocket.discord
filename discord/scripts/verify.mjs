import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const REPORTS_DIR = fileURLToPath(new URL("../.lint-reports/", import.meta.url));

const STEPS = [
    {
        name: "typecheck",
        cmd: "node",
        args: ["scripts/typecheck-json.mjs"],
    },
    {
        name: "sync-closure-graph",
        cmd: "node",
        args: ["scripts/build-closure-graph.mjs"],
    },
    {
        name: "lint --fix",
        cmd: "npx",
        args: [
            "eslint",
            ".",
            "--config",
            "code-quality/eslint.config.js",
            "--fix",
            "--format",
            "json",
            "--output-file",
            ".lint-reports/eslint.json",
        ],
    },
    {
        name: "loc-check",
        cmd: "node",
        args: ["scripts/loc-check.mjs"],
    },
    {
        name: "dupes",
        cmd: "npx",
        args: [
            "jscpd",
            "src",
            "--config",
            "code-quality/.jscpd.json",
            "--reporters",
            "json",
            "--output",
            ".lint-reports",
        ],
    },
    {
        name: "test",
        cmd: "npx",
        args: [
            "vitest",
            "run",
            "--config",
            "code-quality/vitest.config.ts",
            "--reporter=json",
            "--outputFile=.lint-reports/test.json",
        ],
    },
    {
        name: "test-floor",
        cmd: "node",
        args: ["scripts/test-floor-check.mjs"],
    },
];

const WIN_QUOTE_CODES = new Set([9, 10, 13, 32, 34, 38, 60, 62, 124, 94]);
const UNIX_QUOTE_CODES = new Set([9, 10, 13, 32, 34, 35, 36, 39, 42, 63, 92, 96]);

function needsQuoting(s, codes) {
    for (let i = 0; i < s.length; i++) {
        if (codes.has(s.charCodeAt(i))) return true;
    }
    return false;
}

function quoteForShell(s) {
    if (process.platform === "win32") {
        return needsQuoting(s, WIN_QUOTE_CODES) ? `"${s.replaceAll('"', '\\"')}"` : s;
    }
    return needsQuoting(s, UNIX_QUOTE_CODES) ? `'${s.replaceAll("'", "'\\''")}'` : s;
}

function spawnStep(cmd, args) {
    const line = [cmd, ...args.map(quoteForShell)].join(" ");
    return spawn(line, { stdio: "inherit", shell: true });
}

function runStep(step) {
    return new Promise((resolve) => {
        const startedAt = performance.now();
        const child = spawnStep(step.cmd, step.args);
        child.on("close", (code) => {
            resolve({ name: step.name, code: code ?? 1, durationMs: performance.now() - startedAt });
        });
        child.on("error", (err) => {
            console.error(`[verify] ${step.name} failed to spawn:`, err.message);
            resolve({ name: step.name, code: 1, durationMs: performance.now() - startedAt });
        });
    });
}

function fmtMs(ms) {
    if (ms < 1000) return `${ms.toFixed(0)}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
}

(async () => {
    await mkdir(REPORTS_DIR, { recursive: true });

    const results = [];
    for (const step of STEPS) {
        console.log(`\n─── ${step.name} ───`);
        const result = await runStep(step);
        results.push(result);
    }

    console.log("\n─── aggregate ───");
    const aggResult = await runStep({
        name: "aggregate",
        cmd: "node",
        args: ["scripts/aggregate-reports.mjs"],
    });

    console.log("\n═══ verify summary ═══");
    for (const r of results) {
        const status = r.code === 0 ? "PASS" : "FAIL";
        const tag = r.code === 0 ? "\x1b[32m" : "\x1b[31m";
        console.log(`  ${tag}${status}\x1b[0m  ${r.name.padEnd(20)} ${fmtMs(r.durationMs)}`);
    }
    const status = aggResult.code === 0 ? "PASS" : "FAIL";
    const tag = aggResult.code === 0 ? "\x1b[32m" : "\x1b[31m";
    console.log(`  ${tag}${status}\x1b[0m  ${aggResult.name.padEnd(20)} ${fmtMs(aggResult.durationMs)}`);

    const failed = results.filter((r) => r.code !== 0).length;
    if (failed > 0 || aggResult.code !== 0) {
        console.log(`\n\x1b[31m${failed} of ${results.length} steps failed — see .lint-reports/summary.md\x1b[0m`);
        process.exit(1);
    }
    console.log(`\n\x1b[32mall ${results.length} steps passed\x1b[0m`);
})();
