import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const CORPUS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".lint-reports", "closure-graph.json");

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

function buildGraph(corpus) {
    const graph = new Map();
    function addEdge(from, importStr) {
        const resolved = normalizeImport(from, importStr);
        if (!resolved) return;
        if (!graph.has(from)) graph.set(from, new Set());
        graph.get(from).add(resolved);
    }
    for (const imp of corpus.imports) addEdge(imp.file, imp.from);
    for (const imp of corpus.sideEffectImports || []) addEdge(imp.file, imp.from);
    return graph;
}

function findCycles(graph) {
    const WHITE = 0;
    const GRAY = 1;
    const BLACK = 2;
    const color = new Map();
    const parent = new Map();
    const cycles = [];
    const stack = [];

    function visit(start) {
        stack.push({ node: start, idx: 0, targets: null });
        color.set(start, GRAY);
        while (stack.length > 0) {
            const frame = stack[stack.length - 1];
            if (frame.targets === null) frame.targets = Array.from(graph.get(frame.node) || []);
            if (frame.idx >= frame.targets.length) {
                color.set(frame.node, BLACK);
                stack.pop();
                continue;
            }
            const target = frame.targets[frame.idx++];
            const c = color.get(target) ?? WHITE;
            if (c === WHITE) {
                parent.set(target, frame.node);
                color.set(target, GRAY);
                stack.push({ node: target, idx: 0, targets: null });
            } else if (c === GRAY) {
                const cyclePath = [target];
                let cur = frame.node;
                while (cur && cur !== target) {
                    cyclePath.push(cur);
                    cur = parent.get(cur);
                }
                cyclePath.push(target);
                cycles.push(cyclePath.reverse());
            }
        }
    }

    for (const node of graph.keys()) {
        if ((color.get(node) ?? WHITE) === WHITE) visit(node);
    }
    return cycles;
}

const CORPUS = loadCorpus();
const CYCLES = CORPUS ? findCycles(buildGraph(CORPUS)) : [];
const FILES_IN_CYCLES = new Map();
for (const cycle of CYCLES) {
    const repr = cycle.join(" → ");
    for (const file of cycle) {
        if (!FILES_IN_CYCLES.has(file)) FILES_IN_CYCLES.set(file, []);
        FILES_IN_CYCLES.get(file).push(repr);
    }
}

function normalizePath(p) {
    return p.split("\\").join("/");
}

function relFromSrc(filepath) {
    const norm = normalizePath(filepath);
    const idx = norm.indexOf("src/");
    return idx < 0 ? norm : norm.slice(idx);
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Detects circular imports in the codebase. A file A that imports (directly or transitively) a file B that imports A creates a cycle — modules cannot be loaded deterministically, tree-shaking breaks, and the dependency direction is muddled. Cycles indicate misplaced shared concerns; lift the cycled state into a third file both can import.",
        },
        schema: [],
        messages: {
            corpusMissing:
                "closure-graph corpus missing. Run `npm run verify` to regenerate. Fail-close until the corpus is available.",
            cycle:
                "File participates in an import cycle: `{{ chain }}`. Lift the shared concern into a third file both ends can import without circling back.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const rel = relFromSrc(filename);
        return {
            Program(node) {
                if (!CORPUS) {
                    context.report({ node, messageId: "corpusMissing" });
                    return;
                }
                const cycles = FILES_IN_CYCLES.get(rel);
                if (!cycles) return;
                for (const chain of cycles) {
                    context.report({ node, messageId: "cycle", data: { chain } });
                }
            },
        };
    },
};
