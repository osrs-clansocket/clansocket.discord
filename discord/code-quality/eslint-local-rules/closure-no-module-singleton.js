const ALLOWED_BUILTIN_CONSTRUCTORS = new Set([
    "Map",
    "Set",
    "WeakMap",
    "WeakSet",
    "Date",
    "Array",
    "RegExp",
    "Error",
    "TypeError",
    "RangeError",
    "URL",
    "URLSearchParams",
    "Promise",
    "Uint8Array",
    "Uint16Array",
    "Uint32Array",
    "Int8Array",
    "Int16Array",
    "Int32Array",
    "Float32Array",
    "Float64Array",
    "ArrayBuffer",
    "DataView",
]);

function normalize(p) {
    return p.split("\\").join("/");
}

function isExemptFile(filename) {
    const norm = normalize(filename);
    if (norm.includes("/base/")) return true;
    if (norm.endsWith(".test.ts") || norm.endsWith(".spec.ts")) return true;
    if (norm.includes("/tests/")) return true;
    return false;
}

function getConstructorName(newExpr) {
    if (!newExpr || newExpr.type !== "NewExpression") return null;
    const callee = newExpr.callee;
    if (!callee) return null;
    if (callee.type === "Identifier") return callee.name;
    if (callee.type === "MemberExpression" && callee.property && callee.property.type === "Identifier") {
        return callee.property.name;
    }
    return null;
}

function isAllowedConstructor(name) {
    if (!name) return false;
    return ALLOWED_BUILTIN_CONSTRUCTORS.has(name);
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Bans `export const X = new Y(...)` at module top level. Exported module-scope `new Y()` creates a singleton shared across the entire app — the antithesis of the factory + service-registry pattern. Use `registerService(SERVICE_ID, () => new Y(...))` instead. Built-in containers (Map, Set, Date, typed arrays, etc.) and base/ folder files are exempt. NON-exported module-scope `const X = new Y()` (encapsulated singleton inside a registry module) is also allowed.",
        },
        schema: [],
        messages: {
            moduleSingleton:
                "`export const {{ name }} = new {{ ctor }}(...)` is a module-scope singleton anti-pattern. State-bearing exports must go through the service registry: `registerService(SERVICE_ID, () => new {{ ctor }}(...))` + consumer calls `getService<{{ ctor }}>(SERVICE_ID)`. The factory closure defers construction; the registry handles lifetime. NON-exported module-scope instances (encapsulated inside a registry pattern) are still allowed.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        return {
            ExportNamedDeclaration(node) {
                if (!node.declaration) return;
                if (node.declaration.type !== "VariableDeclaration") return;
                for (const decl of node.declaration.declarations) {
                    if (!decl.init) continue;
                    if (decl.init.type !== "NewExpression") continue;
                    const ctor = getConstructorName(decl.init);
                    if (isAllowedConstructor(ctor)) continue;
                    const name = decl.id && decl.id.type === "Identifier" ? decl.id.name : "<destructured>";
                    context.report({
                        node: decl,
                        messageId: "moduleSingleton",
                        data: { name, ctor: ctor ?? "<expr>" },
                    });
                }
            },
        };
    },
};
