import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const REPORTS_DIR = fileURLToPath(new URL("../.lint-reports/", import.meta.url));

function parseTscLine(line) {
    const closeParen = line.indexOf("): ");
    if (closeParen === -1) return null;
    const head = line.slice(0, closeParen);
    const tail = line.slice(closeParen + 3);
    const openParen = head.lastIndexOf("(");
    if (openParen === -1) return null;
    const file = head.slice(0, openParen);
    const lineColStr = head.slice(openParen + 1);
    const comma = lineColStr.indexOf(",");
    if (comma === -1) return null;
    const lineNo = Number(lineColStr.slice(0, comma));
    const colNo = Number(lineColStr.slice(comma + 1));
    if (Number.isNaN(lineNo) || Number.isNaN(colNo)) return null;
    const firstSpace = tail.indexOf(" ");
    if (firstSpace === -1) return null;
    const severity = tail.slice(0, firstSpace);
    if (severity !== "error" && severity !== "warning") return null;
    const afterSeverity = tail.slice(firstSpace + 1);
    const codeEnd = afterSeverity.indexOf(": ");
    if (codeEnd === -1) return null;
    const code = afterSeverity.slice(0, codeEnd);
    const message = afterSeverity.slice(codeEnd + 2);
    return { file, line: lineNo, column: colNo, severity, code, message };
}

(async () => {
    const child = spawn(`npx tsc --noEmit -p code-quality/tsconfig.json`, {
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
    const errors = [];
    for (const line of captured.split("\n")) {
        const parsed = parseTscLine(line);
        if (parsed) errors.push(parsed);
    }
    await mkdir(REPORTS_DIR, { recursive: true });
    await writeFile(join(REPORTS_DIR, "typecheck.json"), JSON.stringify({ exitCode, errors }, null, 2));
    process.exit(exitCode);
})();
