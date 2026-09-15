function isUnknownKeyword(node) {
    return node && node.type === "TSUnknownKeyword";
}

function isAsExpression(node) {
    return node && (node.type === "TSAsExpression" || node.type === "AsExpression");
}

const EXEMPT_BASENAME_SUFFIXES = [".test.ts", ".test.js", ".spec.ts", ".spec.js"];

const EXEMPT_FILE_PATHS = new Set([
    "src/lib/cache/triple-buffer-cache.ts",
    "src/lib/game-engine/ai/conditions/all-of-condition.ts",
    "src/lib/game-engine/ai/conditions/any-of-condition.ts",
    "src/lib/game-engine/ai/conditions/count-dropped-below-condition.ts",
    "src/lib/game-engine/ai/conditions/count-reached-condition.ts",
    "src/lib/game-engine/ai/conditions/score-reached-condition.ts",
    "src/lib/game-engine/ai/conditions/time-elapsed-condition.ts",
    "src/lib/game-engine/config/config-manager.ts",
    "src/lib/game-engine/entity/renderers/circle-renderer.ts",
    "src/lib/game-engine/entity/renderers/rect-renderer.ts",
    "src/lib/game-engine/entity/renderers/rounded-rect-renderer.ts",
    "src/lib/game-engine/level/curves/constant-curve.ts",
    "src/lib/game-engine/level/curves/exponential-curve.ts",
    "src/lib/game-engine/level/curves/linear-curve.ts",
    "src/lib/game-engine/level/curves/polynomial-curve.ts",
    "src/lib/game-engine/level/curves/step-curve.ts",
    "src/lib/game-engine/level/curves/table-curve.ts",
    "src/lib/dom/el.ts",
    "src/pages/shell/dom/minigames/snake/snake-state-builder.ts",
]);

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isExemptFile(filename) {
    const basename = getBasename(filename);
    for (const suffix of EXEMPT_BASENAME_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    const norm = normalize(filename);
    for (const exempt of EXEMPT_FILE_PATHS) {
        if (norm.endsWith(exempt)) return true;
    }
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Bans `expr as unknown as Type` double-casts outside test files. Double-casting bypasses TypeScript's type safety. The 25+ sites in this module suggest the underlying typing (Registry<T>, factory contracts) needs tightening rather than escape via cast. Either narrow the producer type or use a generic constraint that accepts the variants.",
        },
        schema: [],
        messages: {
            doubleCast:
                "`as unknown as` double-cast bypasses type safety. Fix the underlying typing: either tighten Registry<T>'s generic constraint, or split the registry per-shape so each factory's type matches exactly. Test files exempt.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        return {
            TSAsExpression(node) {
                const inner = node.expression;
                if (!isAsExpression(inner)) return;
                if (!isUnknownKeyword(inner.typeAnnotation)) return;
                context.report({ node, messageId: "doubleCast" });
            },
        };
    },
};
