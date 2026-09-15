import {
    normalizePath,
    getBasename,
    isExemptBasename,
    findEntryForFile,
    matchesEntryPattern,
    findSuffixDeclarationFor,
} from "./closure-role-folders-manifest.js";

function describePattern(entry) {
    if (entry.prefix) return entry.prefix + "<name>.ts";
    return "<name>-" + entry.role + ".ts";
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files in declared role-folders must match the folder's role pattern (suffix-style `*-<role>.ts` or prefix-style `<prefix><name>.ts`). Files using a declared role-suffix anywhere must live in the corresponding declared folder.",
        },
        schema: [],
        messages: {
            wrongPatternInFolder:
                "File '{{ basename }}' in declared role-folder '{{ dir }}' must match pattern '{{ pattern }}'. Rename to match, or move out of the role-folder.",
            wrongLocationForSuffix:
                "File '{{ basename }}' uses declared role-suffix '-{{ role }}.ts' which is registered to live in '{{ declaredDir }}'. Choose one: (a) move the file to '{{ declaredDir }}'; or (b) if this is a NEW role-folder for a different registry, declare it in ROLE_FOLDERS at code-quality/eslint-local-rules/closure-role-folders-manifest.js with its own {dir, role, registry} entry.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const norm = normalizePath(filename);
        const basename = getBasename(norm);
        if (isExemptBasename(basename)) return {};

        const entry = findEntryForFile(norm);
        if (entry) {
            return {
                Program(node) {
                    if (matchesEntryPattern(basename, entry)) return;
                    context.report({
                        node,
                        messageId: "wrongPatternInFolder",
                        data: {
                            basename,
                            dir: entry.dir,
                            pattern: describePattern(entry),
                        },
                    });
                },
            };
        }

        const suffixEntry = findSuffixDeclarationFor(basename);
        if (suffixEntry) {
            return {
                Program(node) {
                    context.report({
                        node,
                        messageId: "wrongLocationForSuffix",
                        data: {
                            basename,
                            role: suffixEntry.role,
                            declaredDir: suffixEntry.dir,
                        },
                    });
                },
            };
        }

        return {};
    },
};
