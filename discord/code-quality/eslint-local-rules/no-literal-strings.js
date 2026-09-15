const USER_VISIBLE_OBJECT_KEYS = new Set([
    "text",
    "ariaLabel",
    "placeholder",
    "title",
    "headline",
    "detail",
    "footer",
    "label",
    "alt",
    "displayName",
    "homeButtonLabel",
    "description",
    "subtitle",
    "restartLabel",
]);

const USER_VISIBLE_ARRAY_KEYS = new Set(["rageTextWords", "words", "messages"]);

const REGISTRY_METADATA_CALLEES = new Set([
    "registerComponent",
    "registerCapability",
    "registerPool",
    "registerService",
    "registerEventListener",
    "registerAsset",
    "registerEffect",
    "registerMinigame",
    "registerPageFeature",
    "registerPauseMenuItem",
    "registerSnakeSystem",
    "registerCheatEffect",
    "defineVerb",
    "defineHandler",
]);

const RENDERABLE_TEXT_PROPERTIES = new Set(["textContent"]);

const RENDERABLE_ATTRIBUTES = new Set(["aria-label", "title", "placeholder"]);

const EXEMPT_BASENAME_SUFFIXES = [
    "-strings.ts",
    "-strings.js",
    ".test.ts",
    ".test.js",
    ".spec.ts",
    ".spec.js",
];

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

function isStringLiteral(node) {
    if (!node) return false;
    if (node.type === "Literal" && typeof node.value === "string" && node.value.length > 0) return true;
    if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
        const part = node.quasis[0];
        return Boolean(part && part.value && part.value.cooked && part.value.cooked.length > 0);
    }
    return false;
}

function literalValue(node) {
    if (node.type === "Literal") return String(node.value);
    if (node.type === "TemplateLiteral") {
        const part = node.quasis[0];
        return part && part.value ? part.value.cooked : "";
    }
    return "";
}

function getCalleeName(callee) {
    if (!callee) return null;
    if (callee.type === "Identifier") return callee.name;
    if (callee.type === "MemberExpression" && callee.property && callee.property.type === "Identifier") {
        return callee.property.name;
    }
    return null;
}

function findUserVisibleLiteralProps(objectExpr) {
    const matches = [];
    if (!objectExpr || objectExpr.type !== "ObjectExpression") return matches;
    for (const prop of objectExpr.properties) {
        if (prop.type !== "Property") continue;
        const key = prop.key;
        if (!key) continue;
        const keyName = key.type === "Identifier" ? key.name : key.type === "Literal" ? key.value : null;
        if (typeof keyName !== "string" || !USER_VISIBLE_OBJECT_KEYS.has(keyName)) continue;
        if (!isStringLiteral(prop.value)) continue;
        if (literalValue(prop.value) === keyName) continue;
        matches.push({ prop, keyName });
    }
    return matches;
}

function findUserVisibleArrayLiterals(objectExpr) {
    const matches = [];
    if (!objectExpr || objectExpr.type !== "ObjectExpression") return matches;
    for (const prop of objectExpr.properties) {
        if (prop.type !== "Property") continue;
        const key = prop.key;
        if (!key) continue;
        const keyName = key.type === "Identifier" ? key.name : key.type === "Literal" ? key.value : null;
        if (typeof keyName !== "string" || !USER_VISIBLE_ARRAY_KEYS.has(keyName)) continue;
        if (!prop.value || prop.value.type !== "ArrayExpression") continue;
        for (const element of prop.value.elements) {
            if (!element) continue;
            if (isStringLiteral(element)) matches.push({ keyName, element });
        }
    }
    return matches;
}

function isRegistryMetadataObject(objectExpr) {
    let current = objectExpr;
    while (current && current.parent) {
        const parent = current.parent;
        if (parent.type === "CallExpression" && parent.arguments[0]) {
            const isFirstArg = isDescendantOf(objectExpr, parent.arguments[0]);
            if (isFirstArg) {
                const callee = parent.callee;
                if (callee && callee.type === "Identifier" && REGISTRY_METADATA_CALLEES.has(callee.name)) {
                    return true;
                }
            }
        }
        current = parent;
    }
    return false;
}

function isDescendantOf(node, ancestor) {
    let current = node;
    while (current) {
        if (current === ancestor) return true;
        current = current.parent;
    }
    return false;
}

function isRenderableTextPropertyAssignment(node) {
    if (node.type !== "AssignmentExpression") return null;
    if (node.operator !== "=") return null;
    const left = node.left;
    if (!left || left.type !== "MemberExpression") return null;
    if (left.property.type !== "Identifier") return null;
    if (!RENDERABLE_TEXT_PROPERTIES.has(left.property.name)) return null;
    if (!isStringLiteral(node.right)) return null;
    return { name: left.property.name, value: node.right };
}

function isSetAttributeCallWithLiteral(node) {
    if (node.type !== "CallExpression") return null;
    const calleeName = getCalleeName(node.callee);
    if (calleeName !== "setAttribute") return null;
    const attrNode = node.arguments[0];
    const valueNode = node.arguments[1];
    if (!attrNode || attrNode.type !== "Literal" || typeof attrNode.value !== "string") return null;
    if (!RENDERABLE_ATTRIBUTES.has(attrNode.value)) return null;
    if (!isStringLiteral(valueNode)) return null;
    return { attr: attrNode.value, value: valueNode };
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "User-visible string literals must import from a *-strings.ts file in src/strings/. Catches: object properties with user-visible keys (text/ariaLabel/placeholder/title/headline/detail/footer/label/alt/description/displayName/homeButtonLabel/subtitle/restartLabel), array elements of user-visible array keys (rageTextWords/words/messages), .textContent assignments, setAttribute for user-visible attributes.",
        },
        schema: [],
        messages: {
            literalUserVisibleProp:
                "Literal '{{value}}' as {{key}} field — user-visible text must import from src/strings/. Add a const to the relevant *-strings.ts file and reference it here.",
            literalTextProperty:
                "Literal '{{value}}' assigned to .{{name}} — import from a *-strings.ts file. Direct property assignment of user-visible text bypasses centralization.",
            literalSetAttribute:
                "Literal '{{value}}' passed to setAttribute(\"{{attr}}\", ...) — user-visible attribute. Import from a *-strings.ts file.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};

        return {
            ObjectExpression(node) {
                if (isRegistryMetadataObject(node)) return;
                const violations = findUserVisibleLiteralProps(node);
                for (const v of violations) {
                    context.report({
                        node: v.prop.value,
                        messageId: "literalUserVisibleProp",
                        data: { value: literalValue(v.prop.value), key: v.keyName },
                    });
                }
                const arrayViolations = findUserVisibleArrayLiterals(node);
                for (const v of arrayViolations) {
                    context.report({
                        node: v.element,
                        messageId: "literalUserVisibleProp",
                        data: { value: literalValue(v.element), key: `${v.keyName}[]` },
                    });
                }
            },
            CallExpression(node) {
                const attrHit = isSetAttributeCallWithLiteral(node);
                if (attrHit) {
                    context.report({
                        node: attrHit.value,
                        messageId: "literalSetAttribute",
                        data: { value: literalValue(attrHit.value), attr: attrHit.attr },
                    });
                }
            },
            AssignmentExpression(node) {
                const hit = isRenderableTextPropertyAssignment(node);
                if (!hit) return;
                context.report({
                    node: hit.value,
                    messageId: "literalTextProperty",
                    data: { value: literalValue(hit.value), name: hit.name },
                });
            },
        };
    },
};
