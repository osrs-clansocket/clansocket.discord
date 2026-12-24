import { collectExternalIds } from "../../core/resolvers/reference.resolver.ts";
import { writeJson } from "./guild.capture.command.ts";
import { readConfig } from "./guild.difference.command.ts";
import { readRefs, refsLocation } from "../storage/reference.storage.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import type { RefMap } from "../../core/types/preset.types.ts";

type AnnotatedRef = { id: string; external?: true };

function annotateMap(map: Record<string, string>, externalIds: Set<string>): Record<string, AnnotatedRef> {
    return Object.fromEntries(
        Object.entries(map).map(([ref, id]) => [ref, externalIds.has(id) ? { id, external: true } : { id }]),
    );
}

function annotateAll(refs: RefMap, externalIds: Set<string>) {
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
            "csdiscord state:dump --pretty",
            "csdiscord state:dump --config guild.declaration.json --pretty",
            "csdiscord state:dump --out refs.json",
        ],
    },
    async run({ bridge, flags }) {
        const guildId = bridge.config.guildId;
        const refs = readRefs({ guildId });
        const emptyRefs: RefMap = { roles: {}, categories: {}, channels: {}, webhooks: {} };
        const baseRefs = refs ?? emptyRefs;
        let annotated: RefMap | ReturnType<typeof annotateAll> = baseRefs;
        let externalCount = 0;
        if (flags.config) {
            const { config } = readConfig("state:dump", flags.config);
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
            return { ...payload, writtenTo: writeJson(flags.out, payload) };
        }
        return payload;
    },
});
