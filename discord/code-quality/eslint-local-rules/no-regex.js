export default {
    meta: {
        type: "problem",
        docs: { description: "Ban regex — pattern + structure must stay homoiconic" },
        schema: [],
        messages: {
            literal:
                "Regex literal /{{ pattern }}/{{ flags }} — replace with string methods or charCodeAt scan. Regex opacifies match logic.",
            constructor:
                "new RegExp({{ arg }}) — dynamic regex compiled at runtime. Replace with explicit string-method match.",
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
                context.report({ node, messageId: "constructor", data: { arg: display } });
            },
        };
    },
};
