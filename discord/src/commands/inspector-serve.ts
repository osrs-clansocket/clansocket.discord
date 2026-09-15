import { defineVerb } from "../bridge/verb-registry.ts";
import { startInspectorServer, discoverGuildIdsFromCwd } from "../applier/inspector-server.ts";

const DEFAULT_PORT = 7400;
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_LIMIT = 500;
const SHUTDOWN_TIMEOUT_MS = 5000;

function parseGuildsFlag(value: string | undefined): string[] | null {
    if (!value) return null;
    return value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

async function fetchGuildNames(bridge: any, guildIds: string[]): Promise<Map<string, string | null>> {
    const out = new Map<string, string | null>();
    try {
        const client = await bridge.getClient();
        const results = await Promise.all(
            guildIds.map(async (id) => {
                try {
                    const g = await client.guilds.fetch(id);
                    return [id, g?.name ?? null] as const;
                } catch {
                    return [id, null] as const;
                }
            }),
        );
        for (const [id, name] of results) out.set(id, name);
    } catch {
        for (const id of guildIds) out.set(id, null);
    }
    return out;
}

function installShutdown(bridge: any, stop: () => Promise<void>): void {
    let shuttingDown = false;
    const handle = async (signal: string) => {
        if (shuttingDown) {
            process.stderr.write(`inspector: second ${signal} received, forcing exit\n`);
            process.exit(1);
        }
        shuttingDown = true;
        process.stdout.write(JSON.stringify({ ok: true, event: "inspector-stopping", signal }) + "\n");
        const timeout = setTimeout(() => {
            process.stderr.write(`inspector: shutdown timeout (${SHUTDOWN_TIMEOUT_MS}ms), forcing exit\n`);
            process.exit(1);
        }, SHUTDOWN_TIMEOUT_MS);
        timeout.unref();
        try {
            await stop();
            await bridge.close();
            process.stdout.write(JSON.stringify({ ok: true, event: "inspector-stopped" }) + "\n");
            process.exit(0);
        } catch (err: any) {
            process.stderr.write(`inspector: shutdown error — ${err?.message ?? err}\n`);
            process.exit(1);
        }
    };
    process.on("SIGINT", () => handle("SIGINT"));
    process.on("SIGTERM", () => handle("SIGTERM"));
    process.on("uncaughtException", (err) => {
        process.stderr.write(`inspector: uncaught exception — ${err?.message ?? err}\n`);
        handle("uncaughtException");
    });
    process.on("unhandledRejection", (reason) => {
        process.stderr.write(`inspector: unhandled rejection — ${(reason as any)?.message ?? reason}\n`);
        handle("unhandledRejection");
    });
}

export default defineVerb({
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
            {
                name: "guilds",
                type: "string",
                description:
                    "comma-separated guild ids to include (default: auto-discover all .csd-refs.<id>.json + mutations.<id>.jsonl in cwd, plus current bridge guild)",
            },
            { name: "limit", type: "number", description: `max journal entries per guild (default ${DEFAULT_LIMIT})` },
            {
                name: "skipLive",
                type: "boolean",
                description: "skip Discord guild-name fetches (faster startup; ids only)",
            },
        ],
        examples: [
            "csd inspector:serve",
        ],
    },
    async run({ bridge, flags }) {
        const port = Number(flags.port ?? DEFAULT_PORT);
        const host = String(flags.host ?? DEFAULT_HOST);
        const limit = Number(flags.limit ?? DEFAULT_LIMIT);
        const fromFlag = parseGuildsFlag(flags.guilds);
        const discovered = discoverGuildIdsFromCwd();
        const guildIdsSet = new Set<string>(fromFlag ?? discovered);
        guildIdsSet.add(bridge.config.guildId);
        const guildIds = [...guildIdsSet];
        const guildNames = flags.skipLive
            ? new Map<string, string | null>(guildIds.map((id) => [id, null]))
            : await fetchGuildNames(bridge, guildIds);
        const { url, stop } = await startInspectorServer({
            port,
            host,
            limit,
            guildIds,
            activeGuildId: bridge.config.guildId,
            guildNames,
        });
        installShutdown(bridge, stop);
        return {
            event: "inspector-listening",
            url,
            host,
            port,
            guildsTracked: guildIds,
            activeGuildId: bridge.config.guildId,
            pollInterval: "1000ms",
            hint: "open the URL in your browser; the page will live-update as journal + refs files change. Ctrl+C to stop.",
        };
    },
});
