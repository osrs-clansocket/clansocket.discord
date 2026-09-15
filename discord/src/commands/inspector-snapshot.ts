import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { readJournal } from "../bridge/mutation-journal.ts";
import { readRefs } from "../bridge/refs-sidecar.ts";
import { renderInspectorHtml } from "../applier/inspector-html.ts";
import { discoverGuildIdsFromCwd } from "../applier/inspector-server.ts";
import { defineVerb } from "../bridge/verb-registry.ts";

const DEFAULT_LIMIT = 500;

function parseGuildsFlag(value: string | undefined): string[] | null {
    if (!value) return null;
    return value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

async function fetchGuildName(bridge: any, guildId: string): Promise<string | null> {
    try {
        const client = await bridge.getClient();
        const g = await client.guilds.fetch(guildId);
        return g?.name ?? null;
    } catch {
        return null;
    }
}

function buildSlice(guildId: string, limit: number): any {
    const refs = readRefs({ guildId }) ?? { roles: {}, categories: {}, channels: {}, webhooks: {} };
    const all = readJournal({ guildId });
    const journal = all.slice(-limit);
    return {
        guildId,
        refs,
        journal,
        journalTotal: all.length,
        journalShown: journal.length,
    };
}

export default defineVerb({
    meta: {
        name: "inspector:snapshot",
        summary:
            "render a self-contained multi-guild HTML inspector page (journal + refs + guild switcher). Open in browser.",
        destructive: false,
        flags: [
            { name: "out", type: "string", required: true, description: "output path for the HTML file" },
            {
                name: "guilds",
                type: "string",
                description:
                    "comma-separated guild ids to embed (default: auto-discover all .csd-refs.<id>.json + mutations.<id>.jsonl in cwd, plus current bridge guild)",
            },
            {
                name: "limit",
                type: "number",
                description: `max journal entries per guild (default ${DEFAULT_LIMIT}, most-recent kept)`,
            },
            {
                name: "skipLive",
                type: "boolean",
                description: "skip Discord guild-name fetches (faster, offline-safe; ids only)",
            },
        ],
        examples: [
            "csd inspector:snapshot --out inspector.html",
            "csd inspector:snapshot --out offline.html --skipLive",
        ],
    },
    async run({ bridge, flags }) {
        if (!flags.out) throw new Error("inspector:snapshot requires --out <path>");
        const cwd = process.cwd();
        const fromFlag = parseGuildsFlag(flags.guilds);
        const discovered = discoverGuildIdsFromCwd();
        const guildIdsSet = new Set<string>(fromFlag ?? discovered);
        guildIdsSet.add(bridge.config.guildId);
        const guildIds = [...guildIdsSet];
        const limit = Number(flags.limit ?? DEFAULT_LIMIT);
        const slices = guildIds.map((id) => buildSlice(id, limit));
        if (!flags.skipLive) {
            const names = await Promise.all(slices.map((s: any) => fetchGuildName(bridge, s.guildId)));
            for (let i = 0; i < slices.length; i++) slices[i].guildName = names[i];
        } else {
            for (const s of slices) s.guildName = null;
        }
        const html = renderInspectorHtml({
            snapshottedAt: new Date().toISOString(),
            activeGuildId: bridge.config.guildId,
            guilds: slices,
        });
        const outPath = resolve(cwd, flags.out);
        writeFileSync(outPath, html, "utf8");
        return {
            writtenTo: outPath,
            guildsEmbedded: slices.map((s: any) => ({
                guildId: s.guildId,
                guildName: s.guildName,
                journalShown: s.journalShown,
                journalTotal: s.journalTotal,
                refsCount: {
                    roles: Object.keys(s.refs.roles).length,
                    categories: Object.keys(s.refs.categories).length,
                    channels: Object.keys(s.refs.channels).length,
                    webhooks: Object.keys(s.refs.webhooks).length,
                },
            })),
            activeGuildId: bridge.config.guildId,
        };
    },
});
