export const ROLE_FOLDERS = [
    { dir: "src/commands/", prefix: "", registry: "verb" },
    { dir: "src/listener/handlers/", role: "handler", registry: "interaction-handler" },
];

export const NOT_ROLE_FOLDERS = [
    "src/bridge/",
    "src/cli/",
    "src/applier/",
    "src/listener/",
    "src/strings/",
];

export const EXEMPT_BASENAMES = new Set(["_registry.ts", "index.ts"]);

export const EXEMPT_BASENAME_SUFFIXES = [
    "-types.ts",
    "-ids.ts",
];

export function normalizePath(p) {
    return p.split("\\").join("/");
}

export function getBasename(p) {
    const norm = normalizePath(p);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

export function isExemptBasename(basename) {
    if (EXEMPT_BASENAMES.has(basename)) return true;
    for (const suffix of EXEMPT_BASENAME_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

export function getParentDir(normPath) {
    const idx = normPath.lastIndexOf("/");
    return idx >= 0 ? normPath.slice(0, idx + 1) : "";
}

export function isInDeclaredDir(normPath, declaredDir) {
    const parent = getParentDir(normPath);
    if (parent === declaredDir) return true;
    if (parent.endsWith("/" + declaredDir)) return true;
    return false;
}

export function findEntryForFile(normPath) {
    let best = null;
    let bestLength = -1;
    for (const entry of ROLE_FOLDERS) {
        if (!isInDeclaredDir(normPath, entry.dir)) continue;
        if (entry.dir.length > bestLength) {
            best = entry;
            bestLength = entry.dir.length;
        }
    }
    return best;
}

export function matchesEntryPattern(basename, entry) {
    if (entry.prefix !== undefined) return basename.endsWith(".ts");
    if (entry.role) return basename.endsWith("-" + entry.role + ".ts");
    return false;
}

export function findSuffixDeclarationFor(basename) {
    for (const entry of ROLE_FOLDERS) {
        if (!entry.role) continue;
        if (basename.endsWith("-" + entry.role + ".ts")) return entry;
    }
    return null;
}
