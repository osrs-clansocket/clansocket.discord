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

function isUpperAscii(code) {
    return code >= 65 && code <= 90;
}

function isShowFieldName(name) {
    if (!name) return false;
    if (!name.startsWith("show")) return false;
    if (name.length <= 4) return false;
    return isUpperAscii(name.charCodeAt(4));
}

function isLiteralFalse(node) {
    if (!node) return false;
    if (node.type !== "Literal") return false;
    return node.value === false;
}

function isLiteralTrue(node) {
    if (!node) return false;
    if (node.type !== "Literal") return false;
    return node.value === true;
}

function getMemberPropertyName(node) {
    if (!node) return null;
    if (node.type !== "MemberExpression") return null;
    if (!node.property) return null;
    if (node.property.type !== "Identifier") return null;
    return node.property.name;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "`show*` flags must default to HIDE (reader uses `=== true`). Inverse polarity (`!== false`) defaults to SHOW, which is unsafe — adding a new field starts showing across every existing config that doesnt declare it. Either rename to `hide*` (matching the inverse polarity) or invert the reader to `=== true`.",
        },
        schema: [],
        messages: {
            inversePolarity:
                "Reader for `{{ name }}` uses `!== false` (defaults to SHOW when undefined). `show*` flags must default to HIDE: use `=== true` (and treat undefined as `not set` = hide). If the field should default to SHOW, rename to `hide*` to match the polarity.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        return {
            BinaryExpression(node) {
                if (node.operator !== "!==" && node.operator !== "!=") return;
                const leftName = getMemberPropertyName(node.left);
                if (!leftName || !isShowFieldName(leftName)) return;
                if (!isLiteralFalse(node.right)) return;
                context.report({ node, messageId: "inversePolarity", data: { name: leftName } });
            },
            LogicalExpression(node) {
                if (node.operator !== "??" && node.operator !== "||") return;
                const leftName = getMemberPropertyName(node.left);
                if (!leftName || !isShowFieldName(leftName)) return;
                if (!isLiteralTrue(node.right)) return;
                context.report({ node, messageId: "inversePolarity", data: { name: leftName } });
            },
        };
    },
};
