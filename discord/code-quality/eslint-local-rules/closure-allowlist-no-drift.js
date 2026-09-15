import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { STAGED_FUTURE_ALLOWLIST } from "./dead-exports-allowlist.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function fileContainsExport(text, name) {
    const patterns = [
        "export const " + name,
        "export function " + name,
        "export class " + name,
        "export type " + name,
        "export interface " + name,
        "export { " + name,
        ", " + name + " }",
        ", " + name + ",",
        "{ " + name + " }",
        "{ " + name + ",",
    ];
    for (const p of patterns) if (text.includes(p)) return true;
    return false;
}

function findDrift() {
    const drift = [];
    for (const entry of STAGED_FUTURE_ALLOWLIST) {
        const sep = entry.indexOf("::");
        if (sep < 0) continue;
        const path = entry.slice(0, sep);
        const name = entry.slice(sep + 2);
        const full = join(ROOT, path);
        if (!existsSync(full)) {
            drift.push({ entry, reason: "file does not exist" });
            continue;
        }
        const text = readFileSync(full, "utf8");
        if (!fileContainsExport(text, name)) {
            drift.push({ entry, reason: "no matching export found in file" });
        }
    }
    return drift;
}

const DRIFT = findDrift();

function isAllowlistFile(filename) {
    return filename.split("\\").join("/").endsWith("dead-exports-allowlist.js");
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Every entry in STAGED_FUTURE_ALLOWLIST must reference a real file + real export. Catches silent rot — allowlist entries pointing at deleted files or renamed/removed exports. Manual allowlist is the authoritative form (comments banned codebase-wide), but this rule guards against the freshness problem that motivated comment-driven allowlists elsewhere.",
        },
        schema: [],
        messages: {
            dangling:
                "STAGED_FUTURE_ALLOWLIST entry `{{ entry }}` is stale: {{ reason }}. Drop the entry, or restore the export it references.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isAllowlistFile(filename)) return {};
        if (DRIFT.length === 0) return {};
        return {
            Program(node) {
                for (const d of DRIFT) {
                    context.report({ node, messageId: "dangling", data: { entry: d.entry, reason: d.reason } });
                }
            },
        };
    },
};
