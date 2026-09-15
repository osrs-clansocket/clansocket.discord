import { readdirSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import {
    ROLE_FOLDERS,
    isExemptBasename,
    normalizePath,
    getBasename,
} from "./closure-role-folders-manifest.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function listTsFilesIn(absDir) {
    if (!existsSync(absDir)) return [];
    const files = [];
    for (const name of readdirSync(absDir)) {
        const p = join(absDir, name);
        let st;
        try {
            st = statSync(p);
        } catch {
            continue;
        }
        if (st.isFile() && name.endsWith(".ts")) files.push(name);
    }
    return files;
}

function buildDuplicateIndex() {
    const byKey = new Map();
    for (const entry of ROLE_FOLDERS) {
        const absDir = join(ROOT, entry.dir);
        for (const basename of listTsFilesIn(absDir)) {
            if (isExemptBasename(basename)) continue;
            const key = entry.registry + "::" + basename;
            if (!byKey.has(key)) byKey.set(key, []);
            byKey.get(key).push({ entry, basename, fullPath: entry.dir + basename });
        }
    }
    const duplicatesByFile = new Map();
    for (const [key, files] of byKey) {
        if (files.length <= 1) continue;
        const [registry, basename] = key.split("::");
        const locations = files.map((f) => f.fullPath);
        for (const f of files) {
            duplicatesByFile.set(f.fullPath, { basename, registry, locations });
        }
    }
    return duplicatesByFile;
}

const DUPLICATES_BY_FILE = buildDuplicateIndex();

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Two files in different role-folders sharing the same basename within the same registry are a duplicate-identity violation. Identity = registry + basename; collision means two files claim the same role-variant identity. Content-independent dupe smell.",
        },
        schema: [],
        messages: {
            duplicateIdentity:
                "Duplicate role-variant identity: basename '{{ basename }}' appears in multiple role-folders sharing registry '{{ registry }}'. Locations: {{ locations }}. Rename one variant to disambiguate; or split into separate registries via the manifest if these are genuinely distinct identities.",
        },
    },
    create(context) {
        if (DUPLICATES_BY_FILE.size === 0) return {};
        const filename = normalizePath(context.filename || context.getFilename());
        const matched = [...DUPLICATES_BY_FILE.keys()].find((key) => filename.endsWith(key));
        if (!matched) return {};
        const dupe = DUPLICATES_BY_FILE.get(matched);
        return {
            Program(node) {
                context.report({
                    node,
                    messageId: "duplicateIdentity",
                    data: {
                        basename: dupe.basename,
                        registry: dupe.registry,
                        locations: dupe.locations.join(", "),
                    },
                });
            },
        };
    },
};
