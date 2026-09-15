import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RULE_PATH = join(dirname(fileURLToPath(import.meta.url)), "closure-no-double-cast.js");

function extractExemptPaths() {
    try {
        const text = readFileSync(RULE_PATH, "utf8");
        const startMarker = "EXEMPT_FILE_PATHS = new Set([";
        const start = text.indexOf(startMarker);
        if (start < 0) return [];
        const end = text.indexOf("]", start);
        if (end < 0) return [];
        const slice = text.slice(start + startMarker.length, end);
        const paths = [];
        let i = 0;
        while (i < slice.length) {
            const q = slice.indexOf('"', i);
            if (q < 0) break;
            const q2 = slice.indexOf('"', q + 1);
            if (q2 < 0) break;
            paths.push(slice.slice(q + 1, q2));
            i = q2 + 1;
        }
        return paths;
    } catch {
        return [];
    }
}

function findDrift() {
    const drift = [];
    for (const path of extractExemptPaths()) {
        const full = join(ROOT, path);
        if (!existsSync(full)) {
            drift.push({ path, reason: "file does not exist" });
            continue;
        }
        const text = readFileSync(full, "utf8");
        if (!text.includes("as unknown as")) {
            drift.push({ path, reason: "file contains no `as unknown as` cast — exemption is dead" });
        }
    }
    return drift;
}

const DRIFT = findDrift();

function isRuleFile(filename) {
    return filename.split("\\").join("/").endsWith("closure-no-double-cast.js");
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Every entry in `closure-no-double-cast.EXEMPT_FILE_PATHS` must reference a real file that still contains a double-cast. Catches stale exemptions from refactors that moved/deleted files or removed the cast.",
        },
        schema: [],
        messages: {
            dangling:
                "EXEMPT_FILE_PATHS entry `{{ path }}` is stale: {{ reason }}. Drop the entry from closure-no-double-cast.js.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isRuleFile(filename)) return {};
        if (DRIFT.length === 0) return {};
        return {
            Program(node) {
                for (const d of DRIFT) {
                    context.report({ node, messageId: "dangling", data: { path: d.path, reason: d.reason } });
                }
            },
        };
    },
};
