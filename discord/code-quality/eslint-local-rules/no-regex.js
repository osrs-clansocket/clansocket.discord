// Local rule: no-regex — bans regex literals + new RegExp(). Pattern matching must use
// string methods (includes / startsWith / endsWith / split) or character scans (charCodeAt
// loop) so the match logic is statically traceable and ASTs can verify it. Mirrors
// `clansocket-app/shared/config/eslint-rules/no-regex.cjs`, message simplified.
//
// Not auto-fixable: the right replacement depends on what the regex was matching.

export default {
    meta: {
        type: "problem",
        docs: { description: "Ban regex — pattern + structure must stay homoiconic" },
        schema: [],
        messages: {
            literal: "Regex literal /{{ pattern }}/{{ flags }} — replace with string methods or charCodeAt scan. Regex opacifies match logic.",
            constructor: "new RegExp({{ arg }}) — dynamic regex compiled at runtime. Replace with explicit string-method match.",
        },
    },
    create(context) {
        return {
            Literal(node) {
                if (!node.regex) return;
                context.report({
                    node,
                    messageId: "literal",
                    data: { pattern: node.regex.pattern, flags: node.regex.flags },
                });
            },
            NewExpression(node) {
                if (node.callee.type !== "Identifier" || node.callee.name !== "RegExp") return;
                const arg = node.arguments[0];
                const display = arg && arg.type === "Literal" ? String(arg.value) : "dynamic";
                context.report({
                    node,
                    messageId: "constructor",
                    data: { arg: display },
                });
            },
        };
    },
};
