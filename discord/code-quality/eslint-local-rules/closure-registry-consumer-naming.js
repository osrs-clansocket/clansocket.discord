import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const CORPUS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".lint-reports", "closure-graph.json");

const MANAGER_SUBSCRIBE_FNS = new Set([
    "registerGhostMotion",
    "registerSegmentMotion",
    "registerSnakeSpeedTrack",
]);

const STANDARD_PREFIXES = ["get", "list", "has"];

function loadCorpus() {
    try {
        return JSON.parse(readFileSync(CORPUS_PATH, "utf8"));
    } catch {
        return null;
    }
}

function isUpperAscii(code) {
    return code >= 65 && code <= 90;
}

function suffixOf(fnName, prefix) {
    if (!fnName.startsWith(prefix)) return null;
    if (fnName.length <= prefix.length) return null;
    if (!isUpperAscii(fnName.charCodeAt(prefix.length))) return null;
    return fnName.slice(prefix.length);
}

function buildRegistryFiles(corpus) {
    const byRegistryFile = new Map();
    for (const r of corpus.registers) {
        if (MANAGER_SUBSCRIBE_FNS.has(r.fn)) continue;
        if (!byRegistryFile.has(r.fn)) byRegistryFile.set(r.fn, new Set());
        byRegistryFile.get(r.fn).add(r.file);
    }
    return byRegistryFile;
}

function hasStandardConsumer(corpus, suffix) {
    for (const c of corpus.consumers) {
        for (const prefix of STANDARD_PREFIXES) {
            const s = suffixOf(c.fn, prefix);
            if (!s) continue;
            if (s === suffix) return true;
            if (s === suffix + "s") return true;
            if (s + "s" === suffix) return true;
        }
    }
    return false;
}

function findNonStandardRegistries(corpus) {
    const byKind = buildRegistryFiles(corpus);
    const offenders = [];
    for (const [fn, files] of byKind.entries()) {
        const suffix = suffixOf(fn, "register");
        if (!suffix) continue;
        if (hasStandardConsumer(corpus, suffix)) continue;
        offenders.push({ suffix, fn, files: [...files] });
    }
    return offenders;
}

const CORPUS = loadCorpus();
const OFFENDERS = CORPUS ? findNonStandardRegistries(CORPUS) : null;

function isMatchingRegisterDecl(node, registerFn) {
    if (node.type !== "FunctionDeclaration") return false;
    if (!node.id || !node.id.name) return false;
    return node.id.name === registerFn;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Every Registry<T> MUST expose at least one standard consumer: `getX(id)`, `listXs()`, or `hasX(id)`. Bespoke verb-suffix consumers (`getCheatEffectsForCheat`, `listApplicablePageFeatures`, `evaluateCondition`, etc.) defeat cross-cutting tooling that pattern-matches registries by convention. If a registry needs a bespoke selector, add it ALONGSIDE the standard `getX/listXs/hasX` — don't replace.",
        },
        schema: [],
        messages: {
            corpusMissing:
                "closure-graph corpus missing. Run `node scripts/build-closure-graph.mjs` (or `npm run verify`). Fail-close.",
            nonStandard:
                "Registry `{{ suffix }}` has no standard consumer (get{{ suffix }} / list{{ suffix }}s / has{{ suffix }}). Bespoke verb-suffix consumers defeat audit tooling. Add a standard accessor; the bespoke one can stay alongside.",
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
        if (!OFFENDERS || OFFENDERS.length === 0) return {};
        const filename = (context.filename || context.getFilename()).split("\\").join("/");
        return {
            FunctionDeclaration(node) {
                for (const off of OFFENDERS) {
                    if (!off.files.some((f) => filename.endsWith(f))) continue;
                    if (!isMatchingRegisterDecl(node, off.fn)) continue;
                    context.report({ node, messageId: "nonStandard", data: { suffix: off.suffix } });
                }
            },
        };
    },
};
