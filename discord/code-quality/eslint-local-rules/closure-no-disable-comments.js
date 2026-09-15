const BANNED_PREFIXES = ["eslint-disable", "eslint-enable", "stylelint-disable", "stylelint-enable"];

function isBannedDirective(value) {
    const trimmed = value.trimStart();
    for (const p of BANNED_PREFIXES) if (trimmed.startsWith(p)) return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Bans `eslint-disable*` and `stylelint-disable*` comment directives. The `no-comments` rule exempts these to allow tooling directives, but the codebase's policy is no per-site rule disabling — if a rule fires on something genuinely correct, refine the rule or restructure the code. Inline-disable as escape hatch undermines architectural discipline.",
        },
        schema: [],
        messages: {
            banned:
                "Disable directive `{{ preview }}` — disabling rules per-site masks architectural debt. Fix the underlying violation OR refine the rule. Inline-disable is banned codebase-wide.",
        },
    },
    create(context) {
        const src = context.sourceCode ?? context.getSourceCode();
        return {
            Program() {
                const comments = src.getAllComments();
                for (const c of comments) {
                    if (!isBannedDirective(c.value)) continue;
                    const preview = c.value.trim().slice(0, 60).split("\n")[0];
                    context.report({ loc: c.loc, messageId: "banned", data: { preview } });
                }
            },
        };
    },
};
