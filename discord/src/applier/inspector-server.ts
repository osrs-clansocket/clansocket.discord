import { createServer } from "node:http";
import { readdirSync, statSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { readJournal } from "../bridge/mutation-journal.ts";
import { readRefs } from "../bridge/refs-sidecar.ts";
import { renderInspectorLiveHtml } from "./inspector-html.ts";

const POLL_INTERVAL_MS = 1000;
const REFS_PREFIX = ".csd-refs.";
const REFS_SUFFIX = ".json";
const JOURNAL_PREFIX = "mutations.";
const JOURNAL_SUFFIX = ".jsonl";

interface ServeOptions {
    port: number;
    host: string;
    limit: number;
    guildIds: string[];
    activeGuildId: string;
    guildNames: Map<string, string | null>;
}

function discoverGuildIds(cwd: string): string[] {
    const ids = new Set<string>();
    for (const file of readdirSync(cwd)) {
        if (file.startsWith(REFS_PREFIX) && file.endsWith(REFS_SUFFIX) && file !== ".csd-refs.json") {
            ids.add(file.slice(REFS_PREFIX.length, -REFS_SUFFIX.length));
        }
        if (file.startsWith(JOURNAL_PREFIX) && file.endsWith(JOURNAL_SUFFIX) && file !== "mutations.jsonl") {
            ids.add(file.slice(JOURNAL_PREFIX.length, -JOURNAL_SUFFIX.length));
        }
    }
    return [...ids];
}

function buildSlice(guildId: string, limit: number, guildNames: Map<string, string | null>): any {
    const refs = readRefs({ guildId }) ?? { roles: {}, categories: {}, channels: {}, webhooks: {} };
    const all = readJournal({ guildId });
    const journal = all.slice(-limit);
    return {
        guildId,
        guildName: guildNames.get(guildId) ?? null,
        refs,
        journal,
        journalTotal: all.length,
        journalShown: journal.length,
    };
}

function buildPayload(opts: ServeOptions): any {
    return {
        snapshottedAt: new Date().toISOString(),
        activeGuildId: opts.activeGuildId,
        guilds: opts.guildIds.map((id) => buildSlice(id, opts.limit, opts.guildNames)),
    };
}

function fileMtime(path: string): number {
    if (!existsSync(path)) return 0;
    return statSync(path).mtimeMs;
}

function trackedFilesFor(guildId: string, cwd: string): string[] {
    return [
        resolve(cwd, `${REFS_PREFIX}${guildId}${REFS_SUFFIX}`),
        resolve(cwd, `${JOURNAL_PREFIX}${guildId}${JOURNAL_SUFFIX}`),
    ];
}

function handleRoute(req: any, res: any, opts: ServeOptions, sseClients: Set<any>): void {
    const url = req.url ?? "/";
    if (url === "/" || url === "/index.html") {
        const titleHint = opts.guildNames.get(opts.activeGuildId) ?? opts.activeGuildId;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(renderInspectorLiveHtml(titleHint));
        return;
    }
    if (url === "/api/data") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(buildPayload(opts)));
        return;
    }
    if (url === "/api/stream") {
        res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
        });
        res.write("retry: 2000\n\n");
        sseClients.add(res);
        req.on("close", () => sseClients.delete(res));
        return;
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
}

function pollChanges(opts: ServeOptions, sseClients: Set<any>, fileMtimes: Map<string, number>, cwd: string): void {
    const changedGuilds = new Set<string>();
    for (const guildId of opts.guildIds) {
        for (const path of trackedFilesFor(guildId, cwd)) {
            const mtime = fileMtime(path);
            const prev = fileMtimes.get(path) ?? 0;
            if (mtime > prev) {
                if (prev !== 0) changedGuilds.add(guildId);
                fileMtimes.set(path, mtime);
            }
        }
    }
    for (const guildId of changedGuilds) {
        const slice = buildSlice(guildId, opts.limit, opts.guildNames);
        const payload = JSON.stringify({ guildId, slice });
        for (const client of sseClients) {
            client.write(`event: update\ndata: ${payload}\n\n`);
        }
    }
}

function closeSseClient(client: any): void {
    try {
        client.end();
    } catch (err) {
        process.stderr.write(`inspector: sse client close ignored — ${(err as any)?.message ?? err}\n`);
    }
}

export async function startInspectorServer(opts: ServeOptions): Promise<{ stop: () => Promise<void>; url: string }> {
    const cwd = process.cwd();
    const sseClients = new Set<any>();
    const fileMtimes = new Map<string, number>();
    for (const guildId of opts.guildIds) {
        for (const path of trackedFilesFor(guildId, cwd)) fileMtimes.set(path, fileMtime(path));
    }
    const server = createServer((req, res) => handleRoute(req, res, opts, sseClients));
    const watcher = setInterval(() => pollChanges(opts, sseClients, fileMtimes, cwd), POLL_INTERVAL_MS);
    await new Promise<void>((resolveListen) => server.listen(opts.port, opts.host, () => resolveListen()));
    return {
        url: `http://${opts.host}:${opts.port}`,
        stop: async () => {
            clearInterval(watcher);
            for (const client of sseClients) closeSseClient(client);
            sseClients.clear();
            await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
        },
    };
}

export function discoverGuildIdsFromCwd(): string[] {
    return discoverGuildIds(process.cwd());
}
