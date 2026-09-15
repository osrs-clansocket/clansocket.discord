function isEngineFile(filename) {
    const normalized = filename.split("\\").join("/");
    if (!normalized.includes("/lib/game-engine/")) return false;
    if (normalized.endsWith(".test.ts")) return false;
    return true;
}

function callsValues(callExpr) {
    if (!callExpr || callExpr.type !== "CallExpression") return false;
    const callee = callExpr.callee;
    if (!callee || callee.type !== "MemberExpression") return false;
    const prop = callee.property;
    if (!prop) return false;
    if (prop.type === "Identifier" && prop.name === "values") return true;
    return false;
}

function statementHasReturn(node) {
    if (!node) return false;
    if (node.type === "ReturnStatement") return true;
    if (node.type === "BlockStatement") {
        for (const s of node.body) {
            if (s.type === "ReturnStatement") return true;
        }
    }
    return false;
}

function bodyHasEarlyReturn(body) {
    if (!body || body.type !== "BlockStatement") return false;
    for (const stmt of body.body) {
        if (stmt.type !== "IfStatement") continue;
        if (statementHasReturn(stmt.consequent)) return true;
        if (stmt.alternate && statementHasReturn(stmt.alternate)) return true;
    }
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Ban O(N) linear-scan-with-early-return lookups in engine code. Use a Map<key, item> secondary index for O(1) access.",
        },
        schema: [],
        messages: {
            scan: "Linear-scan lookup with early return detected. This is O(N) — use a Map<key, item> secondary index for O(1) access. Keep the index in sync at every mutation site (spawn/move/kill).",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (!isEngineFile(filename)) return {};

        return {
            ForOfStatement(node) {
                if (!callsValues(node.right)) return;
                if (!bodyHasEarlyReturn(node.body)) return;
                context.report({
                    node,
                    messageId: "scan",
                });
            },
        };
    },
};
