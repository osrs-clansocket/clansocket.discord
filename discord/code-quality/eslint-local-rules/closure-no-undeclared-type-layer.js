import { TYPE_LAYERS, relativeFromSrc } from "./closure-layer-manifest.js";

function isTypesFile(filepath) {
    const rel = relativeFromSrc(filepath);
    return rel.startsWith("src/types/") && (rel.endsWith("-types.ts") || rel.endsWith("-types.js"));
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Every src/types/*-types.ts must be classified in closure-layer-manifest.js as `engine` or `domain`. Forces explicit layer-assignment on every new types file so the engine→domain import rule can decide correctly. Operationalizes ISP at the types layer.",
        },
        schema: [],
        messages: {
            undeclaredTypeLayer:
                "Types file `{{path}}` has no layer classification. Add an entry to TYPE_LAYERS in `code-quality/eslint-local-rules/closure-layer-manifest.js` — `engine` (game-agnostic, importable by lib/) or `domain` (game-specific / surface-specific, only importable by pages/ + other domain code).",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isTypesFile(filename)) return {};
        const rel = relativeFromSrc(filename);
        if (TYPE_LAYERS.has(rel)) return {};
        return {
            Program(node) {
                context.report({ node, messageId: "undeclaredTypeLayer", data: { path: rel } });
            },
        };
    },
};
