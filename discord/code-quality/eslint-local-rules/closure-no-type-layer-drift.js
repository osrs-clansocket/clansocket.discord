import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import {
    TYPE_LAYERS,
    STRING_LAYERS,
    classifyFile,
    relativeFromSrc,
    resolveImportPath,
} from "./closure-layer-manifest.js";

const CORPUS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".lint-reports", "closure-graph.json");

function loadCorpus() {
    try {
        return JSON.parse(readFileSync(CORPUS_PATH, "utf8"));
    } catch {
        return null;
    }
}

const CORPUS = loadCorpus();

function deriveLayer(corpus, targetFile) {
    let engineImporters = 0;
    let domainImporters = 0;
    for (const imp of corpus.imports) {
        const resolved = resolveImportPath(imp.file, imp.from);
        if (!resolved) continue;
        if (resolved !== targetFile) continue;
        const importerLayer = classifyFile(imp.file);
        if (importerLayer === "engine") engineImporters++;
        else if (importerLayer === "domain") domainImporters++;
    }
    if (engineImporters === 0 && domainImporters === 0) return "unused";
    if (engineImporters > 0) return "engine";
    return "domain";
}

function collectDrift(corpus) {
    const drift = [];
    const all = new Map();
    for (const [path, layer] of TYPE_LAYERS.entries()) all.set(path, layer);
    for (const [path, layer] of STRING_LAYERS.entries()) all.set(path, layer);
    for (const [path, declared] of all.entries()) {
        const derived = deriveLayer(corpus, path);
        if (derived === "unused") continue;
        if (declared === "engine" && derived === "domain") {
            drift.push({ path, declared, derived });
        }
    }
    return drift;
}

const DRIFT = CORPUS ? collectDrift(CORPUS) : null;

function isManifestFile(filename) {
    const rel = relativeFromSrc(filename);
    return rel.endsWith("closure-layer-manifest.js") || filename.endsWith("closure-layer-manifest.js");
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "TYPE_LAYERS / STRING_LAYERS entries must match the import-graph reality. If a file is declared `engine` but only domain code imports it, that's drift — the declaration is overclaiming. Engine declaration is the stricter constraint (must be usable by engine code); domain is permissive (only domain code can use it). This rule surfaces the case where a file's declared layer is more permissive than its actual usage warrants.",
        },
        schema: [],
        messages: {
            corpusMissing:
                "closure-graph corpus missing. Run `npm run verify` to regenerate. Fail-close until the corpus is available.",
            engineOverclaim:
                "File `{{ path }}` is declared `engine` in closure-layer-manifest.js but only domain code (pages/, strings/, icons/, events/) actually imports it. Either: (a) reclassify as `domain` to match usage, or (b) wire an engine consumer.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isManifestFile(filename)) return {};
        return {
            Program(node) {
                if (!CORPUS) {
                    context.report({ node, messageId: "corpusMissing" });
                    return;
                }
                for (const d of DRIFT) {
                    context.report({ node, messageId: "engineOverclaim", data: { path: d.path } });
                }
            },
        };
    },
};
