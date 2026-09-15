const ID_FIRST_ARG_FUNCTIONS = new Set([
    "getImagePath",
    "getImageAlt",
    "loadImage",
    "preloadImage",
    "hasAsset",
    "getAssetEntry",
    "getSpriteBasePath",
    "getSpriteVariants",
    "getEndpointUrl",
    "getRoutePath",
    "getFont",
    "getPool",
    "hasPool",
    "getService",
    "disposeService",
    "hasService",
    "getMinigame",
    "hasMinigame",
    "getStageIcon",
    "getCheatControl",
    "getCheatEffectsForCheat",
    "getPauseMenuItem",
    "getEasing",
    "getCurve",
    "getCondition",
    "getHeuristic",
    "getEntityRenderer",
    "getSwarmBehavior",
    "getProjectileRenderer",
    "getPortalRenderer",
    "getEffect",
    "getComponent",
    "hasComponent",
    "getCapability",
    "hasCapability",
    "emitEvent",
    "subscribeEvent",
    "listenerCount",
    "hasEventListener",
]);

const ID_FIRST_TWO_ARG_FUNCTIONS = new Set([
    "getSpriteUrl",
    "loadSpriteVariant",
    "preloadSpriteVariant",
    "registerStageIcon",
]);

const ID_OBJECT_REGISTER_FUNCTIONS = new Set([
    "registerAsset",
    "registerPool",
    "registerService",
    "registerMinigame",
    "registerPageFeature",
    "registerPauseMenuItem",
    "registerSnakeSystem",
    "registerCheatEffect",
    "registerEffect",
    "registerComponent",
    "registerCapability",
    "registerEventListener",
]);

const ALLOWED_BASENAME_SUFFIXES = ["-ids.ts", "-ids.js"];
const ALLOWED_BASENAMES = new Set([
    "snake-cheat-schema.ts",
    "snake-config-schema.ts",
]);
const ALLOWED_PATH_SEGMENTS = [".test.", ".spec."];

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
    if (ALLOWED_BASENAMES.has(basename)) return true;
    for (const suffix of ALLOWED_BASENAME_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    for (const segment of ALLOWED_PATH_SEGMENTS) {
        if (basename.includes(segment)) return true;
    }
    return false;
}

function getCalleeName(callee) {
    if (!callee) return null;
    if (callee.type === "Identifier") return callee.name;
    if (callee.type === "MemberExpression" && callee.property && callee.property.type === "Identifier") {
        return callee.property.name;
    }
    return null;
}

function isStringLiteral(node) {
    if (!node) return false;
    if (node.type === "Literal" && typeof node.value === "string") return true;
    if (node.type === "TemplateLiteral" && node.expressions.length === 0) return true;
    return false;
}

function literalValue(node) {
    if (node.type === "Literal") return node.value;
    if (node.type === "TemplateLiteral") {
        const part = node.quasis[0];
        return part && part.value ? part.value.cooked : "";
    }
    return "";
}

function findIdProperty(objectExpr) {
    if (!objectExpr || objectExpr.type !== "ObjectExpression") return null;
    for (const prop of objectExpr.properties) {
        if (prop.type !== "Property") continue;
        const key = prop.key;
        if (!key) continue;
        const keyName = key.type === "Identifier" ? key.name : key.type === "Literal" ? key.value : null;
        if (keyName === "id") return prop;
    }
    return null;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "String-literal IDs are banned in register*/getX positions. Import a const from the matching *-ids.ts file (symbol table / constant pool). Typos crash at runtime; refactor breaks invisibly. See ARCHITECTURE.md ## symbol interning.",
        },
        schema: [],
        messages: {
            literalIdArg:
                "String literal '{{value}}' as id argument to {{callee}}() — import a const from the matching *-ids.ts file instead.",
            literalIdProperty:
                "String literal '{{value}}' as id field in {{callee}}({...}) — import a const from the matching *-ids.ts file instead.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};

        function reportArg(node, calleeName) {
            context.report({
                node,
                messageId: "literalIdArg",
                data: { value: literalValue(node), callee: calleeName },
            });
        }

        function reportProperty(node, calleeName) {
            context.report({
                node,
                messageId: "literalIdProperty",
                data: { value: literalValue(node), callee: calleeName },
            });
        }

        return {
            CallExpression(node) {
                const calleeName = getCalleeName(node.callee);
                if (!calleeName) return;

                if (ID_FIRST_ARG_FUNCTIONS.has(calleeName)) {
                    const first = node.arguments[0];
                    if (isStringLiteral(first)) reportArg(first, calleeName);
                    return;
                }

                if (ID_FIRST_TWO_ARG_FUNCTIONS.has(calleeName)) {
                    const first = node.arguments[0];
                    if (isStringLiteral(first)) reportArg(first, calleeName);
                    const second = node.arguments[1];
                    if (calleeName !== "registerStageIcon" && isStringLiteral(second)) {
                        reportArg(second, calleeName);
                    }
                    return;
                }

                if (ID_OBJECT_REGISTER_FUNCTIONS.has(calleeName)) {
                    const first = node.arguments[0];
                    if (!first) return;
                    if (first.type === "Identifier") return;
                    const idProp = findIdProperty(first);
                    if (idProp && isStringLiteral(idProp.value)) {
                        reportProperty(idProp.value, calleeName);
                    }
                }
            },
        };
    },
};
