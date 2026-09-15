export const ENGINE_PATH_PREFIXES = ["src/bridge/"];

export const DOMAIN_PATH_PREFIXES = ["src/commands/", "src/applier/", "src/cli/", "src/listener/"];

export const MIXED_PATH_PREFIXES = ["src/types/", "src/strings/"];

export const STRING_LAYERS = new Map([["src/strings/preset-strings.ts", "domain"]]);

export const TYPE_LAYERS = new Map([
    ["src/types/verb-types.ts", "engine"],
    ["src/types/handler-types.ts", "engine"],
    ["src/types/audit-types.ts", "engine"],
    ["src/types/preset-types.ts", "engine"],
    ["src/types/audit-findings-types.ts", "domain"],
    ["src/types/cli-types.ts", "domain"],
    ["src/types/applier-types.ts", "domain"],
]);

export function normalizePath(path) {
    return path.split("\\").join("/");
}

export function relativeFromSrc(filepath) {
    const norm = normalizePath(filepath);
    const idx = norm.indexOf("src/");
    return idx < 0 ? norm : norm.slice(idx);
}

export function classifyFile(filepath) {
    const rel = relativeFromSrc(filepath);
    if (TYPE_LAYERS.has(rel)) return TYPE_LAYERS.get(rel);
    if (STRING_LAYERS.has(rel)) return STRING_LAYERS.get(rel);
    if (rel.startsWith("src/types/")) return null;
    if (rel.startsWith("src/strings/")) return "domain";
    for (const p of ENGINE_PATH_PREFIXES) if (rel.startsWith(p)) return "engine";
    for (const p of DOMAIN_PATH_PREFIXES) if (rel.startsWith(p)) return "domain";
    return null;
}

export function resolveImportPath(importerFile, importStr) {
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
