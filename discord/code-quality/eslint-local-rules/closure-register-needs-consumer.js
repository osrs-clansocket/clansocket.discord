import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const CORPUS_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".lint-reports", "closure-graph.json");

const MANAGER_SUBSCRIBE_FNS = new Set([
    "registerGhostMotion",
    "registerSegmentMotion",
    "registerSnakeSpeedTrack",
]);

const EXEMPT_KINDS_BESPOKE_CONSUMERS = new Set([
    "CheatEffect",
    "Condition",
    "Curve",
    "Easing",
    "Effect",
    "EntityRenderer",
    "EventListener",
    "Heuristic",
    "PageFeature",
    "Pool",
]);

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

function buildClosureIndex(corpus) {
    const registers = new Map();
    for (const r of corpus.registers) {
        if (MANAGER_SUBSCRIBE_FNS.has(r.fn)) continue;
        const suffix = suffixOf(r.fn, "register");
        if (!suffix) continue;
        if (!registers.has(suffix)) registers.set(suffix, []);
        registers.get(suffix).push(r);
    }
    const consumerSuffixes = new Set();
    for (const c of corpus.consumers) {
        for (const prefix of ["get", "list", "has"]) {
            const suffix = suffixOf(c.fn, prefix);
            if (!suffix) continue;
            consumerSuffixes.add(suffix);
            if (suffix.endsWith("s")) consumerSuffixes.add(suffix.slice(0, -1));
            if (suffix.endsWith("es")) consumerSuffixes.add(suffix.slice(0, -2));
        }
    }
    return { registers, consumerSuffixes };
}

const CORPUS = loadCorpus();
const INDEX = CORPUS ? buildClosureIndex(CORPUS) : null;

function findOrphanRegistries() {
    if (!INDEX) return null;
    const orphans = [];
    for (const [suffix, regs] of INDEX.registers.entries()) {
        if (EXEMPT_KINDS_BESPOKE_CONSUMERS.has(suffix)) continue;
        if (INDEX.consumerSuffixes.has(suffix)) continue;
        const lowered = suffix.charAt(0).toLowerCase() + suffix.slice(1);
        if (INDEX.consumerSuffixes.has(lowered)) continue;
        orphans.push({ suffix, files: regs.map((r) => r.file), count: regs.length });
    }
    return orphans;
}

const ORPHANS = findOrphanRegistries();

function isRegisterCall(node) {
    if (!node || node.type !== "CallExpression") return false;
    if (!node.callee || node.callee.type !== "Identifier") return false;
    return suffixOf(node.callee.name, "register") !== null;
}

function getCallSuffix(node) {
    if (!node.callee) return null;
    return suffixOf(node.callee.name, "register");
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Every dispatch-table registry (anything declared via `registerX(...)`) MUST have at least one consumer site (`getX(...)`, `listXs()`, `hasX(...)`). Write-only registries are dead infrastructure — consumers bypass them via direct import OR the registry serves zero purpose. Either delete the registry's consumer API, OR migrate every consumer to dispatch via `getX(id)`.",
        },
        schema: [],
        messages: {
            corpusMissing:
                "closure-graph corpus missing. Run `node scripts/build-closure-graph.mjs` (or `npm run verify`). Fail-close.",
            orphanRegistry:
                "Registry `{{ suffix }}` is write-only: {{ count }} register{{ suffix }}() call(s), 0 get{{ suffix }}/list{{ suffix }}s/has{{ suffix }} consumer sites. Either DELETE the consumer API and treat as a roster, OR migrate every consumer to dispatch via the registry. Cannot have both halves living simultaneously.",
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
        if (!ORPHANS || ORPHANS.length === 0) return {};
        return {
            CallExpression(node) {
                if (!isRegisterCall(node)) return;
                const suffix = getCallSuffix(node);
                const orphan = ORPHANS.find((o) => o.suffix === suffix);
                if (!orphan) return;
                context.report({
                    node,
                    messageId: "orphanRegistry",
                    data: { suffix, count: String(orphan.count) },
                });
            },
        };
    },
};
