const ALLOWED_BUILTIN_BASES = new Set(["Error", "TypeError", "RangeError", "Map", "Set", "EventTarget", "Array"]);

function normalize(path) {
    return path.split("\\").join("/");
}

function isFileInBaseFolder(filename) {
    const norm = normalize(filename);
    return norm.includes("/base/") || norm.endsWith("/base.ts");
}

function getExtendedClassName(node) {
    if (!node.superClass) return null;
    if (node.superClass.type === "Identifier") return node.superClass.name;
    if (node.superClass.type === "CallExpression" && node.superClass.callee.type === "Identifier")
        return node.superClass.callee.name;
    return null;
}

function isAllowedBase(name) {
    if (!name) return true;
    if (name.startsWith("Base")) return true;
    if (ALLOWED_BUILTIN_BASES.has(name)) return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Bans `class X extends Y` where Y is not a foundational base class (name starts with `Base*`) or a built-in (Error/Map/Set/EventTarget/Array). Business logic must compose, not inherit. Foundational contracts (BaseEmitter, BaseBoundedCache, BaseRegistry) are the only legitimate extension targets — everything else should compose via registry/factory/service patterns.",
        },
        schema: [],
        messages: {
            businessInheritance:
                "`class {{ child }} extends {{ parent }}` — {{ parent }} is not a foundational base (no `Base*` prefix, not a JS built-in). Business logic must compose. Lift shared behavior into a registry / factory / service, or move {{ parent }} into `src/lib/**/base/` if it is genuinely foundational.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isFileInBaseFolder(filename)) return {};
        return {
            ClassDeclaration(node) {
                if (!node.superClass) return;
                const parent = getExtendedClassName(node);
                if (isAllowedBase(parent)) return;
                const child = node.id ? node.id.name : "<anonymous>";
                context.report({ node, messageId: "businessInheritance", data: { child, parent: parent ?? "<expr>" } });
            },
            ClassExpression(node) {
                if (!node.superClass) return;
                const parent = getExtendedClassName(node);
                if (isAllowedBase(parent)) return;
                const child = node.id ? node.id.name : "<anonymous>";
                context.report({ node, messageId: "businessInheritance", data: { child, parent: parent ?? "<expr>" } });
            },
        };
    },
};
