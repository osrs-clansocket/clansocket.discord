import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const REPORTS_DIR = fileURLToPath(new URL("../.lint-reports/", import.meta.url));

(async () => {
    const child = spawn(`npm run build`, {
        stdio: ["inherit", "pipe", "pipe"],
        shell: true,
    });
    let captured = "";
    child.stdout.on("data", (d) => {
        const s = d.toString();
        process.stdout.write(s);
        captured += s;
    });
    child.stderr.on("data", (d) => {
        const s = d.toString();
        process.stderr.write(s);
        captured += s;
    });
    const exitCode = await new Promise((resolve) => {
        child.on("close", (code) => resolve(code ?? 1));
        child.on("error", () => resolve(1));
    });
    const errorLines = [];
    for (const raw of captured.split("\n")) {
        const line = raw.trim();
        if (line.length === 0) continue;
        const lower = line.toLowerCase();
        if (lower.includes("error") || (lower.startsWith("[vite]") && lower.includes("fail"))) {
            errorLines.push(line);
        }
    }
    await mkdir(REPORTS_DIR, { recursive: true });
    await writeFile(
        join(REPORTS_DIR, "build.json"),
        JSON.stringify({ exitCode, status: exitCode === 0 ? "pass" : "fail", errors: errorLines }, null, 2),
    );
    process.exit(exitCode);
})();
