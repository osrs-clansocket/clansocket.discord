import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { classifyFile, relativeFromSrc, resolveImportPath } from "./closure-layer-manifest.js";

const CORPUS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".lint-reports", "closure-graph.json");

function loadCorpus() {
    try {
        return JSON.parse(readFileSync(CORPUS_PATH, "utf8"));
    } catch {
        return null;
    }
}

const CORPUS = loadCorpus();

function collectViolationsForFile(corpus, sourceFile) {
    const violations = [];
    for (const imp of corpus.imports) {
        const impFile = relativeFromSrc(imp.file);
        if (impFile !== sourceFile) continue;
        const resolved = resolveImportPath(imp.file, imp.from);
        if (!resolved) continue;
        const targetLayer = classifyFile(resolved);
        if (targetLayer === "domain") {
            violations.push({ from: imp.from, resolved, names: imp.names });
        }
    }
    return violations;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files in engine paths (src/lib/**) may not import from domain paths (src/pages/**, src/strings/**, src/icons/**, src/events/**). Engine code is game-agnostic; importing domain code inverts the dependency direction and prevents engine reuse. Operationalizes Interface Segregation (ISP) at the layer boundary.",
        },
        schema: [],
        messages: {
            corpusMissing:
                "closure-graph corpus missing. Run `npm run verify` to regenerate. Fail-close until the corpus is available.",
            engineImportsDomain:
                "Engine file imports from domain layer: `{{from}}` resolves to `{{resolved}}` (domain). Engine code (src/lib/**) is game-agnostic — domain code (pages/strings/icons/events) cannot be its dependency. Either: (a) move the imported file into engine if it's actually generic, (b) restructure so engine emits events the domain subscribes to, or (c) inject the dependency via a generic interface.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const rel = relativeFromSrc(filename);
        if (classifyFile(rel) !== "engine") return {};
        return {
            Program(node) {
                if (!CORPUS) {
                    context.report({ node, messageId: "corpusMissing" });
                    return;
                }
                const violations = collectViolationsForFile(CORPUS, rel);
                for (const v of violations) {
                    context.report({
                        node,
                        messageId: "engineImportsDomain",
                        data: { from: v.from, resolved: v.resolved },
                    });
                }
            },
        };
    },
};
