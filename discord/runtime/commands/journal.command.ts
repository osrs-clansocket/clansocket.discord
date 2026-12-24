import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { splitList } from "../../core/grammars/argument.grammar.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { buildSlice, startInspectorServer, discoverGuildIdsFromCwd } from "../endpoints/journal.endpoint.ts";
import { renderInspectorHtml, type GuildSlice } from "../../presentation/writers/journal.writer.ts";

const DEFAULT_PORT = 7400;
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_LIMIT = 500;
const SHUTDOWN_TIMEOUT_MS = 5000;

function reasonOf(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

function writeEvent(event: Record<string, unknown>): void {
    process.stdout.write(`${JSON.stringify({ ok: true, ...event })}\n`);
}

function trackedGuildIds(bridge: Bridge, raw: string | undefined): string[] {
    const fromFlag = raw ? splitList(raw) : null;
    const ids = new Set<string>(fromFlag ?? discoverGuildIdsFromCwd());
    ids.add(bridge.config.guildId);
    return [...ids];
}

function nullName(): null {
    return null;
}

async function fetchGuildNames(bridge: Bridge, guildIds: string[]): Promise<Map<string, string | null>> {
    try {
        const client = await bridge.getClient();
        const nameOf = (id: string) => client.guilds.fetch(id).then((g) => g.name, nullName);
        const names = await Promise.all(guildIds.map(nameOf));
        return new Map(guildIds.map((id, i) => [id, names[i] ?? null]));
    } catch {
        return new Map(guildIds.map((id) => [id, null]));
    }
}

function forceExit(message: string): never {
    process.stderr.write(`inspector: ${message}\n`);
    process.exit(1);
}

async function shutdown(bridge: Bridge, stop: () => Promise<void>, signal: string): Promise<void> {
    writeEvent({ event: "inspector-stopping", signal });
    const timeoutMessage = `shutdown timeout (${SHUTDOWN_TIMEOUT_MS}ms), forcing exit`;
    setTimeout(() => forceExit(timeoutMessage), SHUTDOWN_TIMEOUT_MS).unref();
    try {
        await stop();
        await bridge.close();
        writeEvent({ event: "inspector-stopped" });
        process.exit(0);
    } catch (err) {
        forceExit(`shutdown error: ${reasonOf(err)}`);
    }
}

function installShutdown(bridge: Bridge, stop: () => Promise<void>): void {
    let shuttingDown = false;
    const handle = async (signal: string) => {
        if (shuttingDown) {
            forceExit(`second ${signal} received, forcing exit`);
        }
        shuttingDown = true;
        await shutdown(bridge, stop, signal);
    };
    process.on("SIGINT", () => handle("SIGINT"));
    process.on("SIGTERM", () => handle("SIGTERM"));
    process.on("uncaughtException", (err) => {
        process.stderr.write(`inspector: uncaught exception: ${reasonOf(err)}\n`);
        void handle("uncaughtException");
    });
    process.on("unhandledRejection", (reason) => {
        process.stderr.write(`inspector: unhandled rejection: ${reasonOf(reason)}\n`);
        void handle("unhandledRejection");
    });
}

function sliceSummary(s: GuildSlice) {
    const refs = s.refs ?? { roles: {}, categories: {}, channels: {}, webhooks: {} };
    return {
        guildId: s.guildId,
        guildName: s.guildName,
        journalShown: s.journalShown,
        journalTotal: s.journalTotal,
        refsCount: {
            roles: Object.keys(refs.roles).length,
            categories: Object.keys(refs.categories).length,
            channels: Object.keys(refs.channels).length,
            webhooks: Object.keys(refs.webhooks).length,
        },
    };
}

const GUILDS_DEFAULT =
    "default: auto-discover all .csd-refs.<id>.json + mutations.<id>.jsonl in cwd, plus current bridge guild";

export const journalServe = defineVerb({
    meta: {
        name: "inspector:serve",
        summary:
            "long-running local HTTP server that renders the inspector page with realtime SSE updates as journal + refs files change. Open the URL in browser.",
        destructive: false,
        flags: [
            { name: "port", type: "number", description: `port to listen on (default ${DEFAULT_PORT})` },
            {
                name: "host",
                type: "string",
                description: `host to bind (default ${DEFAULT_HOST}; loopback-only by default for security)`,
            },
            { name: "guilds", type: "string", description: `comma-separated guild ids to include (${GUILDS_DEFAULT})` },
            { name: "limit", type: "number", description: `max journal entries per guild (default ${DEFAULT_LIMIT})` },
            {
                name: "skipLive",
                type: "boolean",
                description: "skip Discord guild-name fetches (faster startup; ids only)",
            },
        ],
        examples: [
            "csdiscord inspector:serve",
        ],
    },
    async run({ bridge, flags }) {
        const port = flags.port ?? DEFAULT_PORT;
        const host = flags.host ?? DEFAULT_HOST;
        const guildIds = trackedGuildIds(bridge, flags.guilds);
        const guildNames = flags.skipLive
            ? new Map<string, string | null>(guildIds.map((id) => [id, null]))
            : await fetchGuildNames(bridge, guildIds);
        const activeGuildId = bridge.config.guildId;
        const options = { port, host, limit: flags.limit ?? DEFAULT_LIMIT, guildIds, activeGuildId, guildNames };
        const { url, stop } = await startInspectorServer(options);
        installShutdown(bridge, stop);
        return {
            event: "inspector-listening",
            url,
            host,
            port,
            guildsTracked: guildIds,
            activeGuildId,
            pollInterval: "1000ms",
            hint: "open the URL in your browser; the page will live-update as journal + refs files change. Ctrl+C to stop.",
        };
    },
});

export const journalSnapshot = defineVerb({
    meta: {
        name: "inspector:snapshot",
        summary:
            "render a self-contained multi-guild HTML inspector page (journal + refs + guild switcher). Open in browser.",
        destructive: false,
        flags: [
            { name: "out", type: "string", required: true, description: "output path for the HTML file" },
            { name: "guilds", type: "string", description: `comma-separated guild ids to embed (${GUILDS_DEFAULT})` },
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
            "csdiscord inspector:snapshot --out inspector.html",
            "csdiscord inspector:snapshot --out offline.html --skipLive",
        ],
    },
    async run({ bridge, flags }) {
        if (!flags.out) {
            throw new Error("inspector:snapshot requires --out <path>");
        }
        const guildIds = trackedGuildIds(bridge, flags.guilds);
        const names = flags.skipLive ? new Map<string, string | null>() : await fetchGuildNames(bridge, guildIds);
        const limit = flags.limit ?? DEFAULT_LIMIT;
        const slices = guildIds.map((id) => buildSlice(id, limit, names.get(id) ?? null));
        const html = renderInspectorHtml({
            snapshottedAt: new Date().toISOString(),
            activeGuildId: bridge.config.guildId,
            guilds: slices,
        });
        const outPath = resolve(process.cwd(), flags.out);
        writeFileSync(outPath, html, "utf8");
        return { writtenTo: outPath, guildsEmbedded: slices.map(sliceSummary), activeGuildId: bridge.config.guildId };
    },
});
