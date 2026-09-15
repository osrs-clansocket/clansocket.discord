const EXEMPT_BASENAME_SUFFIXES = [".test.ts", ".test.js", ".spec.ts", ".spec.js"];

const MIN_CHAIN_LENGTH = 3;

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

function memberKey(node) {
    if (!node) return null;
    if (node.type === "MemberExpression") {
        const obj = memberKey(node.object);
        const prop = node.property && node.property.type === "Identifier" ? node.property.name : null;
        if (!obj || !prop) return null;
        return obj + "." + prop;
    }
    if (node.type === "Identifier") return node.name;
    return null;
}

function extractDiscriminator(test) {
    if (!test || test.type !== "BinaryExpression") return null;
    if (test.operator !== "===" && test.operator !== "==") return null;
    const left = memberKey(test.left);
    if (!left) return null;
    if (test.right.type !== "Literal") return null;
    return { key: left, value: String(test.right.value) };
}

function isAssertNever(node) {
    if (!node) return false;
    if (node.type === "ThrowStatement") return true;
    if (node.type === "BlockStatement") {
        for (const s of node.body) {
            if (s.type === "ThrowStatement") return true;
            if (s.type === "ExpressionStatement" && s.expression && s.expression.type === "CallExpression") {
                const callee = s.expression.callee;
                if (callee && callee.type === "Identifier" && callee.name.toLowerCase().includes("never")) return true;
                if (callee && callee.type === "Identifier" && callee.name === "assertNever") return true;
            }
            if (s.type === "VariableDeclaration") {
                for (const d of s.declarations) {
                    if (
                        d.id &&
                        d.id.typeAnnotation &&
                        d.id.typeAnnotation.typeAnnotation &&
                        d.id.typeAnnotation.typeAnnotation.type === "TSNeverKeyword"
                    ) {
                        return true;
                    }
                }
            }
        }
    }
    return false;
}

function walkChain(node, key) {
    const branches = [];
    while (node && node.type === "IfStatement") {
        const disc = extractDiscriminator(node.test);
        if (!disc || disc.key !== key) return { final: node, branches };
        branches.push(disc.value);
        if (!node.alternate) return { final: null, branches };
        if (node.alternate.type === "IfStatement") {
            node = node.alternate;
        } else {
            return { final: node.alternate, branches };
        }
    }
    return { final: null, branches };
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "When an if/else-if chain switches on a discriminator (`x.kind === \"a\"` / `x.slot === \"b\"`), the terminal arm must be an exhaustiveness assertion — either a final `else { throw new Error(...) }` or `assertNever(x.kind)`. Without it, adding a new discriminator value silently drops contributions through the chain. Type-union additions become silent dead-letter holes.",
        },
        schema: [],
        messages: {
            notExhaustive:
                "If/else-if chain on `{{ key }}` (values {{ values }}) has no exhaustiveness terminal. Add `else { throw new Error(...) }` or `else { const _exhaustive: never = {{ key }}; }`. Without it, adding a new value to the union silently drops cases here.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        const seen = new WeakSet();
        return {
            IfStatement(node) {
                if (seen.has(node)) return;
                const disc = extractDiscriminator(node.test);
                if (!disc) return;
                const result = walkChain(node, disc.key);
                if (result.branches.length < MIN_CHAIN_LENGTH) return;
                let walker = node;
                while (walker && walker.type === "IfStatement") {
                    seen.add(walker);
                    walker = walker.alternate;
                }
                if (!result.final) {
                    context.report({
                        node,
                        messageId: "notExhaustive",
                        data: { key: disc.key, values: result.branches.join(", ") },
                    });
                    return;
                }
                if (!isAssertNever(result.final)) {
                    context.report({
                        node,
                        messageId: "notExhaustive",
                        data: { key: disc.key, values: result.branches.join(", ") },
                    });
                }
            },
        };
    },
};
