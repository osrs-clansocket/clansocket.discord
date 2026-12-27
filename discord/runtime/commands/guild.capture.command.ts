import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractFullState, ALL_SECTIONS, DEFAULT_SECTIONS, type CaptureState } from "../extractors/guild.extractor.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import { stateToConfig } from "../../core/generators/guild.generator.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { splitList } from "../../core/grammars/argument.grammar.ts";

const INDENT = 2;

function parseSections(raw: string | undefined): string[] | undefined {
    return raw ? splitList(raw) : undefined;
}

export function writeJson(out: string, value: unknown): string {
    const path = resolve(process.cwd(), out);
    writeFileSync(path, `${JSON.stringify(value, null, INDENT)}\n`, "utf8");
    return path;
}

function sectionCount(value: unknown): number | string {
    if (Array.isArray(value)) {
        return value.length;
    }
    return value ? "1" : "0";
}

function countsOf(dump: CaptureState): Record<string, number | string> {
    const values = new Map<string, unknown>(Object.entries(dump));
    return Object.fromEntries(
        dump.sectionsIncluded.map((section) => [
            section,
            section in dump.unread ? "unread" : sectionCount(values.get(section)),
        ]),
    );
}

export const guildExtract = defineVerb({
    meta: {
        name: "state:extract",
        summary:
            "extract the full guild state in detail (forensic JSON dump: every channel, role, thread, perm, webhook, and so on)",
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
            "csdiscord state:extract --out server-dump.json",
            "csdiscord state:extract --out audit.json --sections all --maxAudit 500",
            "csdiscord state:extract --out backup.json --sections guild,roles,channels,threads",
        ],
    },
    async run({ bridge, flags }) {
        if (!flags.out) {
            throw new Error("state:extract requires --out <path>");
        }
        const dump = await extractFullState(bridge, {
            sections: parseSections(flags.sections),
            maskSecrets: !flags.unmask,
            maxBans: flags.maxBans || undefined,
            maxAuditEntries: flags.maxAudit || undefined,
            maxMembers: flags.maxMembers || undefined,
        });
        const path = writeJson(flags.out, dump);
        return { writtenTo: path, maskSecrets: dump.maskSecrets, counts: countsOf(dump), unread: dump.unread };
    },
});

export const guildSnapshot = defineVerb({
    meta: {
        name: "state:snapshot",
        summary: "snapshot live guild state to a preset-shaped JSON config",
        destructive: false,
        flags: [
            { name: "out", type: "string", required: true, description: "output path for snapshot JSON" },
            { name: "mode", type: "string", description: "config mode: preset (default) or patch" },
            { name: "portable", type: "boolean", description: "omit discord ids (snapshot is portable across guilds)" },
            { name: "skipOverwrites", type: "boolean", description: "omit permission overwrites from snapshot" },
        ],
        examples: [
            "csdiscord state:snapshot --out backup.json",
            "csdiscord state:snapshot --out preset.json --portable",
        ],
    },
    async run({ bridge, flags }) {
        if (!flags.out) {
            throw new Error("state:snapshot requires --out <path>");
        }
        const state = await fetchCurrentState(bridge);
        const mode = flags.mode === "patch" ? "patch" : "preset";
        const config = stateToConfig(state, {
            mode,
            includeIds: !flags.portable,
            includeOverwrites: !flags.skipOverwrites,
        });
        const path = writeJson(flags.out, config);
        return {
            writtenTo: path,
            mode,
            counts: {
                roles: config.roles.length,
                categories: config.categories.length,
                rootChannels: config.rootChannels.length,
                permissions: config.permissions.length,
                webhooks: config.webhooks.length,
            },
        };
    },
});
