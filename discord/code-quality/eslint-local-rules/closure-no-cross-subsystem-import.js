function normalize(p) {
    return p.split("\\").join("/");
}

function relativeFromSrc(filepath) {
    const norm = normalize(filepath);
    const idx = norm.indexOf("src/");
    return idx < 0 ? norm : norm.slice(idx);
}

function isInBaseFolder(filepath) {
    const rel = relativeFromSrc(filepath);
    return rel.includes("/base/");
}

function resolveImportPath(importerFile, importStr) {
    if (!importStr.startsWith(".")) return null;
    const rel = relativeFromSrc(importerFile);
    const importerDir = rel.substring(0, rel.lastIndexOf("/"));
    const parts = (importerDir + "/" + importStr).split("/");
    const stack = [];
    for (const p of parts) {
        if (p === "" || p === ".") continue;
        if (p === "..") {
            stack.pop();
            continue;
        }
        stack.push(p);
    }
    let result = stack.join("/");
    if (result.endsWith(".js")) result = result.slice(0, -3) + ".ts";
    return result;
}

function isAllowedFromBase(resolvedPath) {
    if (resolvedPath.includes("/base/")) return true;
    if (resolvedPath.startsWith("src/types/")) return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files in any `base/` folder (foundational layer) may only import from another `base/` folder or `src/types/`. Foundational code cannot depend on non-foundational subsystems — that would invert the dependency direction and undermine the base/ tier's role as universal-foundation. External (non-relative) imports are exempt (e.g., node builtins, typescript).",
        },
        schema: [],
        messages: {
            crossSubsystem:
                "File in base/ folder imports from outside base/ + src/types/: `{{ importStr }}` resolves to `{{ resolved }}`. Foundational code must be tier-0 — either move the import target into base/, lift the shared concept into types/, or move this file out of base/ (it is not actually foundational).",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isInBaseFolder(filename)) return {};
        return {
            ImportDeclaration(node) {
                const importStr = node.source.value;
                if (typeof importStr !== "string") return;
                if (!importStr.startsWith(".")) return;
                const resolved = resolveImportPath(filename, importStr);
                if (!resolved) return;
                if (isAllowedFromBase(resolved)) return;
                context.report({ node, messageId: "crossSubsystem", data: { importStr, resolved } });
            },
        };
    },
};
