const STRINGS_ROOT = "/src/strings/";
const STRINGS_SUFFIXES = ["-strings.ts", "-strings.js"];

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isStringsFile(basename) {
    for (const suffix of STRINGS_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

function isInStringsRoot(filename) {
    const norm = normalize(filename);
    if (norm.startsWith("src/strings/")) return true;
    if (norm.includes(STRINGS_ROOT)) return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files matching *-strings.ts must live in src/strings/. Strings have an editorial change axis (copywriters / translators / A-B copy review), not a code change axis — centralizing the entire content surface in ONE folder makes editorial workflows possible. Scattered strings files defeat the centralization even when they technically follow the suffix convention.",
        },
        schema: [],
        messages: {
            misplacedStringsFile:
                "Strings file '{{basename}}' lives outside src/strings/. Move it there. Editorial review (i18n migration, copy edits, A/B-flagged copy) requires every *-strings.ts to be in one location.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const basename = getBasename(filename);
        if (!isStringsFile(basename)) return {};
        if (isInStringsRoot(filename)) return {};

        return {
            Program(node) {
                context.report({
                    node,
                    messageId: "misplacedStringsFile",
                    data: { basename },
                });
            },
        };
    },
};
