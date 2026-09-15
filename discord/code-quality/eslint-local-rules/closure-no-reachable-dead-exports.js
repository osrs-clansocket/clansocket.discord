import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const CORPUS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".lint-reports", "closure-graph.json");

import { STAGED_FUTURE_ALLOWLIST as ALLOWLIST } from "./dead-exports-allowlist.js";

const INTERNAL_ONLY_FILES = new Set();

function loadCorpus() {
    try {
        return JSON.parse(readFileSync(CORPUS_PATH, "utf8"));
    } catch {
        return null;
    }
}

function buildImportedNames(corpus) {
    const set = new Set();
    for (const imp of corpus.imports) {
        for (const n of imp.names) set.add(n);
    }
    return set;
}

function computeDeadExports(corpus) {
    const imported = buildImportedNames(corpus);
    const dead = [];
    for (const e of corpus.exports) {
        if (imported.has(e.name)) continue;
        const key = e.file + "::" + e.name;
        if (ALLOWLIST.has(key)) continue;
        if (INTERNAL_ONLY_FILES.has(e.file)) continue;
        dead.push(e);
    }
    return dead;
}

const CORPUS = loadCorpus();
const DEAD = CORPUS ? computeDeadExports(CORPUS) : null;

function buildDeadIndex(dead) {
    const byFile = new Map();
    for (const e of dead) {
        if (!byFile.has(e.file)) byFile.set(e.file, new Set());
        byFile.get(e.file).add(e.name);
    }
    return byFile;
}

const DEAD_BY_FILE = DEAD ? buildDeadIndex(DEAD) : new Map();

function collectExportedNames(node) {
    const names = [];
    if (node.declaration) {
        if (node.declaration.type === "VariableDeclaration") {
            for (const d of node.declaration.declarations) {
                if (d.id && d.id.type === "Identifier") names.push({ name: d.id.name, target: d });
            }
        } else if (node.declaration.type === "FunctionDeclaration" && node.declaration.id) {
            names.push({ name: node.declaration.id.name, target: node.declaration });
        } else if (node.declaration.type === "ClassDeclaration" && node.declaration.id) {
            names.push({ name: node.declaration.id.name, target: node.declaration });
        }
    }
    if (node.specifiers) {
        for (const s of node.specifiers) {
            if (s.exported && s.exported.type === "Identifier") names.push({ name: s.exported.name, target: s });
        }
    }
    return names;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Single-hop dead export check: every named export must be imported by name somewhere. Cheaper + faster than transitive-liveness; complements it by catching simple dead exports the single-hop check is sufficient for. ALLOWLIST + INTERNAL_ONLY_FILES sets at rule top mark intentional exceptions (e.g. consts exported for type-only consumption or future-staged surface).",
        },
        schema: [],
        messages: {
            corpusMissing:
                "closure-graph corpus missing. Run `node scripts/build-closure-graph.mjs` (or `npm run verify`). Fail-close.",
            unimported:
                "Export `{{ name }}` is never imported by name anywhere in the codebase. Either: (a) drop the `export` keyword (internal-only), (b) delete the declaration if truly dead, or (c) add `{{ key }}` to the rule's ALLOWLIST with a comment. The transitive-liveness rule will also catch this; this rule catches it faster.",
        },
    },
    create(context) {
        if (!CORPUS) {
            return {
                Program(node) {
                    context.report({ node, messageId: "corpusMissing" });
                },
            };
        }
        const filename = (context.filename || context.getFilename()).split("\\").join("/");
        const matchKey = [...DEAD_BY_FILE.keys()].find((f) => filename.endsWith(f));
        if (!matchKey) return {};
        const deadNames = DEAD_BY_FILE.get(matchKey);
        return {
            ExportNamedDeclaration(node) {
                const exported = collectExportedNames(node);
                for (const e of exported) {
                    if (!deadNames.has(e.name)) continue;
                    const key = matchKey + "::" + e.name;
                    context.report({
                        node: e.target,
                        messageId: "unimported",
                        data: { name: e.name, key },
                    });
                }
            },
        };
    },
};
