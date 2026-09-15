const MANAGED_TYPE_SUFFIXES = [
    "Manager",
    "Service",
    "Registry",
    "Composer",
    "Tracker",
    "Handle",
    "Loop",
    "Pool",
    "Cache",
    "Bus",
    "Observer",
    "Subscriber",
];

const EXEMPT_BASENAME_SUFFIXES = [".test.ts", ".test.js", ".spec.ts", ".spec.js"];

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
    return false;
}

function endsWithManagedSuffix(name) {
    for (const suffix of MANAGED_TYPE_SUFFIXES) {
        if (name.endsWith(suffix)) return true;
    }
    return false;
}

function extractTypeName(typeAnnotation) {
    if (!typeAnnotation) return null;
    if (typeAnnotation.type === "TSTypeReference") {
        const tn = typeAnnotation.typeName;
        if (tn && tn.type === "Identifier") return tn.name;
        if (tn && tn.type === "TSQualifiedName" && tn.right) return tn.right.name;
    }
    return null;
}

function isNullCastToManagedType(node) {
    if (node.type !== "TSAsExpression") return false;
    if (!node.expression || node.expression.type !== "Literal") return false;
    if (node.expression.value !== null) return false;
    const typeName = extractTypeName(node.typeAnnotation);
    if (!typeName) return false;
    return endsWithManagedSuffix(typeName);
}

function isNullAsUnknownAsManaged(node) {
    if (node.type !== "TSAsExpression") return false;
    const inner = node.expression;
    if (!inner || inner.type !== "TSAsExpression") return false;
    if (!inner.expression || inner.expression.type !== "Literal") return false;
    if (inner.expression.value !== null) return false;
    if (!inner.typeAnnotation || inner.typeAnnotation.type !== "TSUnknownKeyword") return false;
    const typeName = extractTypeName(node.typeAnnotation);
    if (!typeName) return false;
    return endsWithManagedSuffix(typeName);
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Bans `null as <ManagerLikeType>` and `null as unknown as <ManagerLikeType>` injection. Null in place of a stateful manager guarantees a runtime crash the moment any method is called. Use `<Type> | null` typing AND check before access. Managed type suffixes: Manager, Service, Registry, Composer, Tracker, Handle, Loop, Pool, Cache, Bus, Observer, Subscriber.",
        },
        schema: [],
        messages: {
            nullManaged:
                "Injecting `null` typed as `{{ typeName }}` (a managed/stateful type) bypasses type safety AND will crash at first method call. Type the field as `{{ typeName }} | null` and check before access.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        return {
            TSAsExpression(node) {
                if (isNullCastToManagedType(node)) {
                    const typeName = extractTypeName(node.typeAnnotation);
                    context.report({ node, messageId: "nullManaged", data: { typeName } });
                    return;
                }
                if (isNullAsUnknownAsManaged(node)) {
                    const typeName = extractTypeName(node.typeAnnotation);
                    context.report({ node, messageId: "nullManaged", data: { typeName } });
                }
            },
        };
    },
};
