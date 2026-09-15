const CLASS_ALLOWED_SUFFIXES = [
    "-manager.ts",
    "-factory.ts",
    "-registry.ts",
    "-cache.ts",
    "-pool.ts",
    "-emitter.ts",
    "-composer.ts",
    "-scheduler.ts",
    "-throttler.ts",
    "-debouncer.ts",
    "-machine.ts",
    "-heap.ts",
    "-hash.ts",
    "-pipeline.ts",
    "-adapter.ts",
    "-effect.ts",
];

const CLASS_ALLOWED_BASENAMES = new Set([
    "lazy.ts",
    "lru-cache.ts",
    "fifo-cache.ts",
    "object-pool.ts",
    "triple-buffer-cache.ts",
    "base-bounded-cache.ts",
    "debouncer.ts",
    "throttler.ts",
]);

function normalize(p) {
    return p.split("\\").join("/");
}

function getBasename(p) {
    const norm = normalize(p);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isClassAllowedFile(filename) {
    const norm = normalize(filename);
    const basename = getBasename(norm);
    if (basename.endsWith(".test.ts") || basename.endsWith(".spec.ts") || basename.endsWith(".d.ts")) return true;
    if (basename.endsWith("-types.ts") || basename.endsWith("-ids.ts") || basename.endsWith("-barrel.ts")) return true;
    if (norm.includes("/base/")) return true;
    if (CLASS_ALLOWED_BASENAMES.has(basename)) return true;
    for (const suffix of CLASS_ALLOWED_SUFFIXES) if (basename.endsWith(suffix)) return true;
    return false;
}

function statementExportsClass(stmt) {
    if (stmt.type === "ExportNamedDeclaration" && stmt.declaration) {
        if (stmt.declaration.type === "ClassDeclaration") return true;
    }
    if (stmt.type === "ClassDeclaration") {
        if (stmt.modifiers?.some((m) => m.type === "ExportKeyword")) return true;
    }
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files that do NOT match a stateful-axis naming pattern (`-manager.ts`, `-factory.ts`, `-registry.ts`, `-cache.ts`, `-pool.ts`, `-emitter.ts`, `-heap.ts`, `-hash.ts`, `-pipeline.ts`, `-adapter.ts`, `-effect.ts`, etc., plus base/ folder + curated basenames) may not export class declarations. Pure-helper files (axis-2: verb-named pure functions) must not contain state-bearing classes — split the class into a properly-named manager/factory file.",
        },
        schema: [],
        messages: {
            classInHelperFile:
                "File `{{ basename }}` exports class `{{ className }}` but the filename pattern does not declare it as a stateful surface. Move the class to a file matching a class-allowed suffix (e.g., `*-manager.ts`, `*-factory.ts`, `*-pipeline.ts`, `*-adapter.ts`), or move to a `base/` folder if foundational. Pure-helper files must export only functions / types.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isClassAllowedFile(filename)) return {};
        return {
            Program(node) {
                for (const stmt of node.body) {
                    if (!statementExportsClass(stmt)) continue;
                    const decl = stmt.type === "ExportNamedDeclaration" ? stmt.declaration : stmt;
                    const className = decl.id ? decl.id.name : "<anonymous>";
                    context.report({
                        node: stmt,
                        messageId: "classInHelperFile",
                        data: { basename: getBasename(filename), className },
                    });
                }
            },
        };
    },
};
