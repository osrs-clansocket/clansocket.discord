import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { collectExternalIds } from "../applier/external-collector.ts";
import { readRefs, refsLocation } from "../bridge/refs-sidecar.ts";
import { defineVerb } from "../bridge/verb-registry.ts";

function annotateMap(map: Record<string, string>, externalIds: Set<string>): any {
    const out: Record<string, any> = {};
    for (const [ref, id] of Object.entries(map)) {
        out[ref] = externalIds.has(id) ? { id, external: true } : { id };
    }
    return out;
}

function annotateAll(refs: any, externalIds: Set<string>) {
    return {
        roles: annotateMap(refs.roles, externalIds),
        categories: annotateMap(refs.categories, externalIds),
        channels: annotateMap(refs.channels, externalIds),
        webhooks: annotateMap(refs.webhooks, externalIds),
    };
}

export default defineVerb({
    meta: {
        name: "state:dump",
        summary: "emit the persisted ref→id map from .csd-refs.json (optionally annotated with _external markers)",
        destructive: false,
        flags: [
            { name: "out", type: "string", description: "write to file instead of stdout" },
            {
                name: "config",
                type: "string",
                description: "annotate refs by cross-referencing _external entries in this config",
            },
            { name: "pretty", type: "boolean", description: "pretty-print JSON output" },
        ],
        examples: [
            "csd state:dump --pretty",
            "csd state:dump --config discord-server.json --pretty",
            "csd state:dump --out refs.json",
        ],
    },
    async run({ bridge, flags }) {
        const guildId = bridge.config.guildId;
        const refs = readRefs({ guildId });
        const emptyRefs = { roles: {}, categories: {}, channels: {}, webhooks: {} };
        const baseRefs = refs ?? emptyRefs;
        let annotated: any = baseRefs;
        let externalCount = 0;
        if (flags.config) {
            const configPath = resolve(process.cwd(), flags.config);
            if (!existsSync(configPath)) throw new Error(`config file not found at ${configPath}`);
            const config = JSON.parse(readFileSync(configPath, "utf8"));
            const externalIds = collectExternalIds(config);
            externalCount = externalIds.size;
            annotated = annotateAll(baseRefs, externalIds);
        }
        const payload = {
            location: refsLocation({ guildId }),
            guildId,
            exists: refs !== null,
            externalCount,
            refs: annotated,
        };
        if (flags.out) {
            const path = resolve(process.cwd(), flags.out);
            writeFileSync(path, JSON.stringify(payload, null, 2) + "\n", "utf8");
            return { ...payload, writtenTo: path };
        }
        return payload;
    },
});
