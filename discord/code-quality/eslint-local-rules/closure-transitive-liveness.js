import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const CORPUS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".lint-reports", "closure-graph.json");

const ENTRYPOINT_GLOB_SUFFIXES = [
    "bin/csd.ts",
    "bin/csd-listener.ts",
    "bin/csd-inspect.ts",
    "src/index.ts",
    "examples/smoke-library.ts",
];

const BARREL_GLOB_PATTERNS = [
    { dir: "src/commands/", suffix: ".ts" },
    { dir: "src/listener/handlers/", suffix: "-handler.ts" },
];

import { STAGED_FUTURE_ALLOWLIST } from "./dead-exports-allowlist.js";

function loadCorpus() {
    try {
        return JSON.parse(readFileSync(CORPUS_PATH, "utf8"));
    } catch {
        return null;
    }
}

function normalizeImport(fromFile, importPath) {
    if (!importPath.startsWith(".")) return null;
    const parts = fromFile.split("/").slice(0, -1);
    const segments = importPath.split("/");
    for (const seg of segments) {
        if (seg === ".") continue;
        if (seg === "..") parts.pop();
        else parts.push(seg);
    }
    let resolved = parts.join("/");
    if (resolved.endsWith(".js")) resolved = resolved.slice(0, -3) + ".ts";
    if (!resolved.endsWith(".ts") && !resolved.endsWith(".mjs")) resolved = resolved + ".ts";
    return resolved;
}

function buildImportGraph(corpus) {
    const graph = new Map();
    for (const imp of corpus.imports) {
        const target = normalizeImport(imp.file, imp.from);
        if (!target) continue;
        if (!graph.has(imp.file)) graph.set(imp.file, []);
        graph.get(imp.file).push({ target, names: imp.names });
    }
    const sideEffects = corpus.sideEffectImports || [];
    for (const imp of sideEffects) {
        const target = normalizeImport(imp.file, imp.from);
        if (!target) continue;
        if (!graph.has(imp.file)) graph.set(imp.file, []);
        graph.get(imp.file).push({ target, names: [] });
    }
    return graph;
}

function buildExportIndex(corpus) {
    const byFile = new Map();
    for (const e of corpus.exports) {
        if (!byFile.has(e.file)) byFile.set(e.file, new Set());
        byFile.get(e.file).add(e.name);
    }
    return byFile;
}

function matchesBarrelPattern(file) {
    for (const p of BARREL_GLOB_PATTERNS) {
        if (!file.includes(p.dir)) continue;
        const idx = file.lastIndexOf("/");
        const basename = idx >= 0 ? file.slice(idx + 1) : file;
        if (p.prefix && !basename.startsWith(p.prefix)) continue;
        if (!basename.endsWith(p.suffix)) continue;
        return true;
    }
    return false;
}

function findEntrypoints(corpus) {
    const seen = new Set();
    const allFiles = new Set();
    for (const e of corpus.exports) allFiles.add(e.file);
    for (const imp of corpus.imports) allFiles.add(imp.file);
    for (const file of allFiles) {
        for (const suffix of ENTRYPOINT_GLOB_SUFFIXES) {
            if (file.endsWith(suffix)) seen.add(file);
        }
        if (matchesBarrelPattern(file)) seen.add(file);
    }
    return seen;
}

function walkReachable(entrypoints, graph) {
    const reachableFiles = new Set();
    const reachableExports = new Set();
    const stack = [...entrypoints];
    while (stack.length > 0) {
        const file = stack.pop();
        if (reachableFiles.has(file)) continue;
        reachableFiles.add(file);
        const imports = graph.get(file) || [];
        for (const imp of imports) {
            for (const name of imp.names) reachableExports.add(imp.target + "::" + name);
            stack.push(imp.target);
        }
    }
    return { reachableFiles, reachableExports };
}

function computeDeadExports(corpus) {
    const graph = buildImportGraph(corpus);
    const entrypoints = findEntrypoints(corpus);
    const { reachableExports } = walkReachable(entrypoints, graph);
    const dead = [];
    for (const e of corpus.exports) {
        const key = e.file + "::" + e.name;
        if (reachableExports.has(key)) continue;
        if (STAGED_FUTURE_ALLOWLIST.has(key)) continue;
        if (entrypoints.has(e.file)) continue;
        dead.push(e);
    }
    return dead;
}

const CORPUS = loadCorpus();
const DEAD = CORPUS ? computeDeadExports(CORPUS) : null;

function buildDeadSetByFile(dead) {
    const byFile = new Map();
    for (const e of dead) {
        if (!byFile.has(e.file)) byFile.set(e.file, new Set());
        byFile.get(e.file).add(e.name);
    }
    return byFile;
}

const DEAD_BY_FILE = DEAD ? buildDeadSetByFile(DEAD) : new Map();

function getExportedNamesFromNode(node) {
    const names = [];
    if (node.type === "ExportNamedDeclaration") {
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
    }
    return names;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Every named export must be transitively reachable from an entrypoint (any `<page>/dom/page.ts` or root script). Walks the import graph; flags exports with no live consumer. Catches 2-hop dead chains (X exports to dead Y, Y has no live consumer) that the single-hop dead-export check misses. STAGED_FUTURE_ALLOWLIST in the rule source can mark intentionally-staged exports.",
        },
        schema: [],
        messages: {
            corpusMissing:
                "closure-graph corpus missing. Run `node scripts/build-closure-graph.mjs` (or `npm run verify`). Fail-close.",
            deadExport:
                "Export `{{ name }}` is not transitively reachable from any entrypoint. Either: (a) delete it, (b) wire a consumer, or (c) add `{{ key }}` to STAGED_FUTURE_ALLOWLIST in closure-transitive-liveness.js with a comment explaining the staging intent.",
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
                const exported = getExportedNamesFromNode(node);
                for (const e of exported) {
                    if (!deadNames.has(e.name)) continue;
                    const key = matchKey + "::" + e.name;
                    context.report({
                        node: e.target,
                        messageId: "deadExport",
                        data: { name: e.name, key },
                    });
                }
            },
        };
    },
};
