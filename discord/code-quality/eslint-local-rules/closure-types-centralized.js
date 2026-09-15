const TYPES_ROOT = "/src/types/";
const TYPES_SUFFIXES = ["-types.ts", "-types.js"];

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isTypesFile(basename) {
    for (const suffix of TYPES_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

function isInTypesRoot(filename) {
    const norm = normalize(filename);
    if (norm.startsWith("src/types/")) return true;
    if (norm.includes(TYPES_ROOT)) return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files matching *-types.ts must live in src/types/. TypeScript type definitions have a separate change axis from runtime code (type review, schema evolution, contract audits) — centralizing the entire type surface in ONE flat folder makes type-only review possible. Scattered type files dilute the code files they live next to.",
        },
        schema: [],
        messages: {
            misplacedTypesFile:
                "Types file '{{basename}}' lives outside src/types/. Move it there. Type-only review (interface audits, generic constraint refactors, schema migrations) requires every *-types.ts to be in one flat location.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const basename = getBasename(filename);
        if (!isTypesFile(basename)) return {};
        if (isInTypesRoot(filename)) return {};

        return {
            Program(node) {
                context.report({
                    node,
                    messageId: "misplacedTypesFile",
                    data: { basename },
                });
            },
        };
    },
};
