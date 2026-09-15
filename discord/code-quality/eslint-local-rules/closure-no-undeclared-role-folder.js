import { readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import {
    ROLE_FOLDERS,
    NOT_ROLE_FOLDERS,
    isExemptBasename,
    normalizePath,
} from "./closure-role-folders-manifest.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = join(ROOT, "src");
const MIN_FILES_FOR_PATTERN = 2;

function isDeclaredAsRoleFolder(relDir) {
    for (const entry of ROLE_FOLDERS) {
        if (entry.dir === relDir) return true;
    }
    return false;
}

function isDeclaredAsNotRoleFolder(relDir) {
    for (const not of NOT_ROLE_FOLDERS) {
        if (not === relDir) return true;
    }
    return false;
}

function extractRoleSuffix(basename) {
    if (!basename.endsWith(".ts")) return null;
    const noExt = basename.slice(0, -3);
    const idx = noExt.lastIndexOf("-");
    if (idx < 0) return null;
    return noExt.slice(idx + 1);
}

function walkDirs(rootDir, onDir) {
    if (!existsSync(rootDir)) return;
    let entries;
    try {
        entries = readdirSync(rootDir);
    } catch {
        return;
    }
    onDir(rootDir);
    for (const name of entries) {
        const p = join(rootDir, name);
        let st;
        try {
            st = statSync(p);
        } catch {
            continue;
        }
        if (st.isDirectory()) walkDirs(p, onDir);
    }
}

function findUndeclaredRoleFolderCandidates() {
    const offenders = [];
    walkDirs(SRC, (absDir) => {
        const rel = normalizePath(absDir.slice(ROOT.length + 1)) + "/";
        if (isDeclaredAsRoleFolder(rel)) return;
        if (isDeclaredAsNotRoleFolder(rel)) return;

        let directEntries;
        try {
            directEntries = readdirSync(absDir);
        } catch {
            return;
        }
        const tsFiles = [];
        for (const name of directEntries) {
            const p = join(absDir, name);
            let st;
            try {
                st = statSync(p);
            } catch {
                continue;
            }
            if (st.isFile() && name.endsWith(".ts")) tsFiles.push(name);
        }

        const nonExempt = tsFiles.filter((f) => !isExemptBasename(f));
        if (nonExempt.length < MIN_FILES_FOR_PATTERN) return;

        const suffixes = nonExempt.map(extractRoleSuffix);
        if (suffixes.some((s) => s === null)) return;

        const first = suffixes[0];
        const allSame = suffixes.every((s) => s === first);
        if (!allSame) return;

        offenders.push({ relDir: rel, role: first, files: nonExempt });
    });
    return offenders;
}

const OFFENDERS = findUndeclaredRoleFolderCandidates();

const OFFENDER_FILE_KEYS = new Map();
for (const off of OFFENDERS) {
    for (const f of off.files) {
        OFFENDER_FILE_KEYS.set(off.relDir + f, off);
    }
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Folders containing ≥2 non-exempt files all sharing the same role-suffix must be declared in ROLE_FOLDERS (role-folder intent) or NOT_ROLE_FOLDERS (incidental shape, not a role-folder). The shape alone is ambiguous; explicit declaration is mandatory to prevent unannounced role-folder drift.",
        },
        schema: [],
        messages: {
            undeclaredRoleFolder:
                "Folder '{{ relDir }}' contains {{ count }} files all matching '*-{{ role }}.ts' but is not declared in ROLE_FOLDERS or NOT_ROLE_FOLDERS. Choose explicitly: (a) add to ROLE_FOLDERS as {dir: '{{ relDir }}', role: '{{ role }}', registry: '<choose>'} if this IS a new role-folder pattern; or (b) add to NOT_ROLE_FOLDERS if the shared suffix is incidental and this is a domain/shape folder. Declaration lives at code-quality/eslint-local-rules/closure-role-folders-manifest.js.",
        },
    },
    create(context) {
        if (OFFENDER_FILE_KEYS.size === 0) return {};
        const filename = normalizePath(context.filename || context.getFilename());
        const matched = [...OFFENDER_FILE_KEYS.keys()].find((key) => filename.endsWith(key));
        if (!matched) return {};
        const off = OFFENDER_FILE_KEYS.get(matched);
        return {
            Program(node) {
                context.report({
                    node,
                    messageId: "undeclaredRoleFolder",
                    data: {
                        relDir: off.relDir,
                        count: String(off.files.length),
                        role: off.role,
                    },
                });
            },
        };
    },
};
