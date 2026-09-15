import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractFullState, ALL_SECTIONS, DEFAULT_SECTIONS } from "../applier/state-extractor.ts";
import { defineVerb } from "../bridge/verb-registry.ts";

function parseSections(raw: string | undefined): string[] | undefined {
    if (!raw) return undefined;
    return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

export default defineVerb({
    meta: {
        name: "state:extract",
        summary:
            "extract the full guild state in detail (forensic JSON dump — every channel, role, thread, perm, webhook, etc.)",
        destructive: false,
        flags: [
            { name: "out", type: "string", required: true, description: "output path for extracted JSON" },
            {
                name: "sections",
                type: "string",
                description: `comma-separated list of sections to include. defaults to safe set: ${DEFAULT_SECTIONS.join(",")}. Use "all" to include heavy/sensitive: ${ALL_SECTIONS.join(",")}`,
            },
            {
                name: "unmask",
                type: "boolean",
                description: "include webhook urls + tokens (default: masked for safety)",
            },
            { name: "maxBans", type: "number", description: "cap ban-list pagination (default 1000)" },
            { name: "maxAudit", type: "number", description: "cap audit-log pagination (default 200)" },
            { name: "maxMembers", type: "number", description: "cap member-list pagination (default 1000)" },
        ],
        examples: [
            "csd state:extract --out server-dump.json",
            "csd state:extract --out audit.json --sections all --maxAudit 500",
            "csd state:extract --out backup.json --sections guild,roles,channels,threads",
        ],
    },
    async run({ bridge, flags }) {
        if (!flags.out) throw new Error("state:extract requires --out <path>");
        const sections = parseSections(flags.sections);
        const dump = await extractFullState(bridge, {
            sections,
            maskSecrets: !flags.unmask,
            maxBans: flags.maxBans ? Number(flags.maxBans) : undefined,
            maxAuditEntries: flags.maxAudit ? Number(flags.maxAudit) : undefined,
            maxMembers: flags.maxMembers ? Number(flags.maxMembers) : undefined,
        });
        const path = resolve(process.cwd(), flags.out);
        writeFileSync(path, JSON.stringify(dump, null, 2) + "\n", "utf8");
        const counts: Record<string, number | string> = {};
        for (const section of dump.sectionsIncluded) {
            const v = dump[section];
            if (Array.isArray(v)) counts[section] = v.length;
            else if (v) counts[section] = "1";
            else counts[section] = "0";
        }
        return { writtenTo: path, maskSecrets: dump.maskSecrets, counts };
    },
});
