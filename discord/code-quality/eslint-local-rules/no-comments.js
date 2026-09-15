// Local rule: no-comments — auto-fixes by deleting every non-directive comment. Pattern
// mirrors `clansocket-app/shared/config/eslint-rules/no-comments.cjs`, simplified for this
// projects scope: same directive allowlist (eslint-disable / eslint-enable / eslint-env /
// global / @ts- / shebang / c8), same trailing-newline removal when the comment sits on its
// own line, no 4D report builder (kept message terse).
//
// Why: comments drift from the code they describe. Naming + structure must carry intent.

const DIRECTIVE_PREFIXES = [
    "eslint-disable",
    "eslint-enable",
    "eslint-env",
    "global ",
    "globals ",
    "@ts-",
    "!",
    "c8",
    "/",
];

function isDirective(value) {
    const trimmed = value.trimStart();
    return DIRECTIVE_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

export default {
    meta: {
        type: "problem",
        docs: { description: "Remove all comments — code is self-documenting" },
        fixable: "code",
        schema: [],
        messages: {
            report: 'Comment "{{ preview }}" — delete it. If intent is unclear without prose, rename. Auto-fix removes.',
        },
    },
    create(context) {
        const src = context.sourceCode ?? context.getSourceCode();
        return {
            Program() {
                const comments = src.getAllComments();
                for (const comment of comments) {
                    if (isDirective(comment.value)) continue;
                    const preview = comment.value.trim().slice(0, 60).replace(/\n/g, " ");
                    context.report({
                        loc: comment.loc,
                        messageId: "report",
                        data: { preview },
                        fix(fixer) {
                            const start = comment.range[0];
                            let end = comment.range[1];
                            const text = src.getText();
                            if (end < text.length && text.charCodeAt(end) === 10) end++;
                            const before = start > 0 ? text.slice(0, start) : "";
                            const lineStart = before.lastIndexOf("\n") + 1;
                            const prefix = text.slice(lineStart, start);
                            if (prefix.trim().length === 0) {
                                return fixer.removeRange([lineStart === 0 ? 0 : lineStart, end]);
                            }
                            let trimStart = start;
                            while (trimStart > lineStart && text.charCodeAt(trimStart - 1) === 32) {
                                trimStart--;
                            }
                            return fixer.removeRange([trimStart, end]);
                        },
                    });
                }
            },
        };
    },
};
