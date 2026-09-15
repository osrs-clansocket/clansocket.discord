function normalizePath(p) {
    return p.split("\\").join("/");
}

function getBasename(p) {
    const norm = normalizePath(p);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isBarrelFile(filename) {
    return getBasename(filename).endsWith("-barrel.ts");
}

function isSideEffectImport(stmt) {
    if (stmt.type !== "ImportDeclaration") return false;
    if (!stmt.specifiers || stmt.specifiers.length === 0) return true;
    return false;
}

function isGlobCall(stmt) {
    if (stmt.type !== "VariableDeclaration") return false;
    for (const decl of stmt.declarations) {
        if (!decl.init) continue;
        const init = decl.init;
        if (init.type !== "CallExpression") continue;
        if (init.callee.type !== "MemberExpression") continue;
        const obj = init.callee.object;
        const prop = init.callee.property;
        if (obj.type !== "MetaProperty") continue;
        if (prop.type !== "Identifier" || prop.name !== "glob") continue;
        return true;
    }
    return false;
}

function getImportTarget(stmt) {
    if (stmt.type !== "ImportDeclaration") return null;
    if (!stmt.source || typeof stmt.source.value !== "string") return null;
    return stmt.source.value;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files matching `*-barrel.ts` must use `import.meta.glob` for discovery rather than enumerate sibling imports by hand. Hand-imported barrels require an edit every time a new variant is added; glob barrels discover variants automatically. Operationalizes the self-registration mandate at the build layer.",
        },
        schema: [],
        messages: {
            barrelMustGlob:
                "Barrel file '{{ basename }}' uses {{ count }} hand-written side-effect imports. Replace with `const modules = import.meta.glob(\"./<pattern>\", { eager: true }); void modules;` so new variants are discovered automatically. Pattern can typically be inferred from the imported filenames' common prefix/suffix.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isBarrelFile(filename)) return {};
        const basename = getBasename(filename);

        return {
            Program(node) {
                if (isGlobCall(node.body.find((s) => s.type === "VariableDeclaration") ?? {})) return;
                for (const stmt of node.body) {
                    if (isGlobCall(stmt)) return;
                }
                let sideEffectCount = 0;
                for (const stmt of node.body) {
                    if (isSideEffectImport(stmt)) {
                        const target = getImportTarget(stmt);
                        if (target && target.startsWith(".")) sideEffectCount++;
                    }
                }
                if (sideEffectCount < 2) return;
                context.report({
                    node,
                    messageId: "barrelMustGlob",
                    data: { basename, count: String(sideEffectCount) },
                });
            },
        };
    },
};
