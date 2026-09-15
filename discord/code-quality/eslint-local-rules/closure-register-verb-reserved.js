const REGISTRY_FILE_SUFFIXES = ["-registry.ts", "-registry.js"];

const EXEMPT_BASENAME_SUFFIXES = [".test.ts", ".test.js", ".spec.ts", ".spec.js"];

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isUpperAscii(code) {
    return code >= 65 && code <= 90;
}

function isRegisterFnName(name) {
    if (!name.startsWith("register")) return false;
    if (name.length <= 8) return false;
    return isUpperAscii(name.charCodeAt(8));
}

function isRegistryFile(basename) {
    for (const suffix of REGISTRY_FILE_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

function isExemptFile(filename) {
    const basename = getBasename(filename);
    for (const suffix of EXEMPT_BASENAME_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

function hasExportModifier(node) {
    if (!node.modifiers) return false;
    for (const m of node.modifiers) {
        if (m.type === "ExportKeyword") return true;
        if (typeof m.kind === "number" && m.kind === 95) return true;
    }
    return false;
}

function isExportedFunction(node) {
    if (node.type === "FunctionDeclaration") {
        const parent = node.parent;
        if (parent && parent.type === "ExportNamedDeclaration") return true;
        if (parent && parent.type === "ExportDefaultDeclaration") return true;
        return false;
    }
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "The `register*` verb is reserved for module-scope dispatch-table operations (functions that mutate a global Registry<T>). Manager-instance subscribers (functions that register a callback with a specific manager INSTANCE) must use `subscribe*` / `add*` / `track*` / `attach*`. The verb collision in registerGhostMotion / registerSegmentMotion / registerSnakeSpeedTrack obscures tooling and audit.",
        },
        schema: [],
        messages: {
            reservedVerb:
                "Function `{{ name }}` uses the `register*` prefix but is declared outside a *-registry.ts file. The `register*` verb is reserved for dispatch-table registrations. Rename to `subscribe{{ suffix }}` / `track{{ suffix }}` / `attach{{ suffix }}` depending on the operation's semantics.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        const basename = getBasename(filename);
        if (isRegistryFile(basename)) return {};
        return {
            FunctionDeclaration(node) {
                if (!isExportedFunction(node)) return;
                if (!node.id || !node.id.name) return;
                const name = node.id.name;
                if (!isRegisterFnName(name)) return;
                const suffix = name.slice("register".length);
                context.report({ node, messageId: "reservedVerb", data: { name, suffix } });
            },
        };
    },
};
