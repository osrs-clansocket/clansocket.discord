function normalize(p) {
    return p.split("\\").join("/");
}

function getBasename(p) {
    const norm = normalize(p);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isManagerFile(filename) {
    const basename = getBasename(filename);
    if (!basename.endsWith("-manager.ts")) return false;
    if (basename.endsWith("-manager-types.ts")) return false;
    if (basename.endsWith("-manager-helper.ts")) return false;
    if (basename.endsWith(".test.ts")) return false;
    if (basename.endsWith(".spec.ts")) return false;
    return true;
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
                "Files matching `*-manager.ts` must export a class declaration. The manager naming convention signals stateful axis-1 behavior — a manager file with no class is misnamed (should be axis-2 helper, named for its concrete verb) or missing its stateful component.",
        },
        schema: [],
        messages: {
            missingClass:
                "Manager file `{{ basename }}` must export a class — the `-manager.ts` suffix signals stateful axis-1 behavior. Either: (a) add the missing manager class, or (b) rename to match the file's actual axis-2 role (e.g., `-helper-from-verb.ts`).",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isManagerFile(filename)) return {};
        return {
            Program(node) {
                for (const stmt of node.body) {
                    if (statementExportsClass(stmt)) return;
                }
                context.report({
                    node,
                    messageId: "missingClass",
                    data: { basename: getBasename(filename) },
                });
            },
        };
    },
};
