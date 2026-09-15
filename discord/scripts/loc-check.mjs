import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../src/", import.meta.url));
const REPORTS_DIR = fileURLToPath(new URL("../.lint-reports/", import.meta.url));
const MAX_LINES = 200;
const EXTENSIONS = new Set([".css", ".html", ".glsl"]);

async function walk(dir, out) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            await walk(full, out);
        } else if (entry.isFile()) {
            const dotIdx = entry.name.lastIndexOf(".");
            const ext = dotIdx >= 0 ? entry.name.slice(dotIdx) : "";
            if (EXTENSIONS.has(ext)) out.push(full);
        }
    }
    return out;
}

(async () => {
    const files = await walk(ROOT, []);
    const violations = [];
    for (const file of files) {
        const raw = await readFile(file, "utf8");
        let count = 0;
        for (const line of raw.split("\n")) {
            if (line.trim().length > 0) count++;
        }
        if (count > MAX_LINES) {
            violations.push({ file: relative(process.cwd(), file), count });
        }
    }
    await mkdir(REPORTS_DIR, { recursive: true });
    await writeFile(
        join(REPORTS_DIR, "loc.json"),
        JSON.stringify({ maxLines: MAX_LINES, scanned: files.length, violations }, null, 2),
    );
    if (violations.length === 0) {
        console.log(`[loc-check] all CSS + HTML + GLSL files under ${MAX_LINES} lines (${files.length} scanned)`);
        process.exit(0);
    }
    console.log(`[loc-check] ${violations.length} file(s) over ${MAX_LINES} lines:`);
    for (const v of violations.sort((a, b) => b.count - a.count)) {
        console.log(`  ${String(v.count).padStart(4)}  ${v.file}`);
    }
    process.exit(1);
})();
