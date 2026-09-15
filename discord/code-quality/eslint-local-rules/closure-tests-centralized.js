const TESTS_ROOT = "/tests/";
const TEST_SUFFIXES = [".test.ts", ".test.js", ".spec.ts", ".spec.js"];

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isTestFile(basename) {
    for (const suffix of TEST_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

function isInTestsRoot(filename) {
    const norm = normalize(filename);
    if (norm.startsWith("tests/")) return true;
    if (norm.includes(TESTS_ROOT)) return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Test files (*.test.ts / *.test.js / *.spec.ts / *.spec.js) must live in the centralized tests/ folder mirroring the source structure. Scattered tests in src/ defeat the editorial axis (running all tests, finding gaps, parallel structure with sources). Same reasoning as src/strings/ and src/icons/: one location, one audit.",
        },
        schema: [],
        messages: {
            misplacedTestFile:
                "Test file '{{basename}}' lives outside tests/. Move it to tests/<mirror-src-path>/{{basename}}. Tests must mirror src/ structure inside the central tests/ folder (e.g. src/lib/cache/X.ts -> tests/lib/cache/X.test.ts).",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const basename = getBasename(filename);
        if (!isTestFile(basename)) return {};
        if (isInTestsRoot(filename)) return {};

        return {
            Program(node) {
                context.report({
                    node,
                    messageId: "misplacedTestFile",
                    data: { basename },
                });
            },
        };
    },
};
