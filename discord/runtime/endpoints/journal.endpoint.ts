import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readdirSync, statSync, existsSync } from "node:fs";
import { JOURNAL_FILE, readJournal } from "../storage/journal.storage.ts";
import { REFS_FILE, readRefs } from "../storage/reference.storage.ts";
import { guildFilePath } from "../resolvers/setting.resolver.ts";
import { renderInspectorLiveHtml, type GuildSlice } from "../../presentation/writers/journal.writer.ts";

const POLL_INTERVAL_MS = 1000;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const STATE_FILES = [REFS_FILE, JOURNAL_FILE];

type Client = ServerResponse;

function guildIdOf(file: string, spec: { stem: string; ext: string }): string | null {
    const prefix = `${spec.stem}.`;
    const suffix = `.${spec.ext}`;
    if (!file.startsWith(prefix) || !file.endsWith(suffix) || file === `${spec.stem}${suffix}`) {
        return null;
    }
    return file.slice(prefix.length, -suffix.length);
}

interface ServeOptions {
    port: number;
    host: string;
    limit: number;
    guildIds: string[];
    activeGuildId: string;
    guildNames: Map<string, string | null>;
}

function discoverGuildIds(cwd: string): string[] {
    const ids = readdirSync(cwd).flatMap((file) => STATE_FILES.map((spec) => guildIdOf(file, spec)));
    return [...new Set(ids.filter((id): id is string => id !== null))];
}

export function buildSlice(guildId: string, limit: number, guildName: string | null): GuildSlice {
    const refs = readRefs({ guildId }) ?? { roles: {}, categories: {}, channels: {}, webhooks: {} };
    const all = readJournal({ guildId });
    const journal = all.slice(-limit);
    return { guildId, guildName, refs, journal, journalTotal: all.length, journalShown: journal.length };
}

function sliceOf(guildId: string, opts: ServeOptions): GuildSlice {
    return buildSlice(guildId, opts.limit, opts.guildNames.get(guildId) ?? null);
}

function buildPayload(opts: ServeOptions) {
    return {
        snapshottedAt: new Date().toISOString(),
        activeGuildId: opts.activeGuildId,
        guilds: opts.guildIds.map((id) => sliceOf(id, opts)),
    };
}

function fileMtime(path: string): number {
    return existsSync(path) ? statSync(path).mtimeMs : 0;
}

function trackedFilesFor(guildId: string, cwd: string): string[] {
    return STATE_FILES.map((spec) => guildFilePath(spec.stem, spec.ext, { dir: cwd, guildId }));
}

function openStream(req: IncomingMessage, res: Client, clients: Set<Client>): void {
    res.writeHead(HTTP_OK, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
    });
    res.write("retry: 2000\n\n");
    clients.add(res);
    req.on("close", () => clients.delete(res));
}

function send(res: Client, contentType: string, body: string, status = HTTP_OK): void {
    res.writeHead(status, { "Content-Type": contentType });
    res.end(body);
}

function handleRoute(req: IncomingMessage, res: Client, opts: ServeOptions, clients: Set<Client>): void {
    const url = req.url ?? "/";
    if (url === "/" || url === "/index.html") {
        const titleHint = opts.guildNames.get(opts.activeGuildId) ?? opts.activeGuildId;
        send(res, "text/html; charset=utf-8", renderInspectorLiveHtml(titleHint));
    } else if (url === "/api/data") {
        send(res, "application/json", JSON.stringify(buildPayload(opts)));
    } else if (url === "/api/stream") {
        openStream(req, res, clients);
    } else {
        send(res, "text/plain", "not found", HTTP_NOT_FOUND);
    }
}

function changedGuildIds(opts: ServeOptions, fileMtimes: Map<string, number>, cwd: string): Set<string> {
    const changed = new Set<string>();
    for (const guildId of opts.guildIds) {
        for (const path of trackedFilesFor(guildId, cwd)) {
            const mtime = fileMtime(path);
            const prev = fileMtimes.get(path) ?? 0;
            if (mtime > prev && prev !== 0) {
                changed.add(guildId);
            }
            fileMtimes.set(path, Math.max(mtime, prev));
        }
    }
    return changed;
}

function pollChanges(opts: ServeOptions, clients: Set<Client>, fileMtimes: Map<string, number>, cwd: string): void {
    for (const guildId of changedGuildIds(opts, fileMtimes, cwd)) {
        const payload = JSON.stringify({ guildId, slice: sliceOf(guildId, opts) });
        for (const client of clients) {
            client.write(`event: update\ndata: ${payload}\n\n`);
        }
    }
}

function closeClient(client: Client): void {
    try {
        client.end();
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        process.stderr.write(`inspector: sse client close ignored: ${reason}\n`);
    }
}

export async function startInspectorServer(opts: ServeOptions): Promise<{ stop: () => Promise<void>; url: string }> {
    const cwd = process.cwd();
    const clients = new Set<Client>();
    const fileMtimes = new Map<string, number>();
    for (const path of opts.guildIds.flatMap((guildId) => trackedFilesFor(guildId, cwd))) {
        fileMtimes.set(path, fileMtime(path));
    }
    const server = createServer((req, res) => handleRoute(req, res, opts, clients));
    const watcher = setInterval(() => pollChanges(opts, clients, fileMtimes, cwd), POLL_INTERVAL_MS);
    await new Promise<void>((resolveListen) => server.listen(opts.port, opts.host, () => resolveListen()));
    return {
        url: `http://${opts.host}:${opts.port}`,
        stop: async () => {
            clearInterval(watcher);
            clients.forEach(closeClient);
            clients.clear();
            await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
        },
    };
}

export function discoverGuildIdsFromCwd(): string[] {
    return discoverGuildIds(process.cwd());
}
