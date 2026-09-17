const EXEMPT_BASENAME_SUFFIXES = ["-types.ts", "-types.js", ".test.ts", ".test.js", ".spec.ts", ".spec.js"];

const EXEMPT_PATH_FRAGMENTS = ["/src/types/", "/tests/"];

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
    for (const fragment of EXEMPT_PATH_FRAGMENTS) {
        if (norm.includes(fragment)) return true;
    }
    return false;
}

function isExportedTypeDecl(node) {
    if (node.type === "ExportNamedDeclaration" && node.declaration) {
        if (node.declaration.type === "TSInterfaceDeclaration")
            return { kind: "interface", name: node.declaration.id?.name };
        if (node.declaration.type === "TSTypeAliasDeclaration")
            return { kind: "type", name: node.declaration.id?.name };
    }
    return null;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "TypeScript `export interface X { ... }` and `export type X = ...` declarations must live in src/types/*-types.ts files. Code files contain runtime + imported types only. Same reasoning as src/strings/ and src/icons/: type schema review needs ONE location. Non-exported (file-local) interfaces and type aliases are fine; only exported types must be centralized.",
        },
        schema: [],
        messages: {
            inlineExportedInterface:
                "Exported interface `{{name}}` declared outside src/types/. Move it to src/types/<subsystem>-types.ts (or create a new types file). Code files must not contain `export interface` or `export type` declarations; inline non-exported types are allowed.",
            inlineExportedTypeAlias:
                "Exported type alias `{{name}}` declared outside src/types/. Move it to src/types/<subsystem>-types.ts (or create a new types file). Code files must not contain `export type X = ...` declarations; inline non-exported types are allowed.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        return {
            ExportNamedDeclaration(node) {
                const decl = isExportedTypeDecl(node);
                if (!decl) return;
                if (decl.kind === "interface") {
                    context.report({ node, messageId: "inlineExportedInterface", data: { name: decl.name } });
                } else {
                    context.report({ node, messageId: "inlineExportedTypeAlias", data: { name: decl.name } });
                }
            },
        };
    },
};
