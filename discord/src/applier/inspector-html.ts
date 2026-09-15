import { STYLES, RENDER_FNS, SNAPSHOT_INIT, LIVE_INIT } from "./inspector-html-assets.ts";

interface GuildSlice {
    guildId: string;
    guildName: string | null;
    refs: any;
    journal: any[];
    journalTotal: number;
    journalShown: number;
}

interface InspectorData {
    snapshottedAt: string;
    activeGuildId: string;
    guilds: GuildSlice[];
}

function escapeForAttr(s: string): string {
    return s.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");
}

function escapeForScript(s: string): string {
    return s.split("</script").join("<\\/script").split("</SCRIPT").join("<\\/SCRIPT");
}

function buildGuildOptions(guilds: GuildSlice[], activeGuildId: string): string {
    return guilds
        .map((g) => {
            const label = g.guildName ? `${g.guildName} (${g.guildId})` : g.guildId;
            const selected = g.guildId === activeGuildId ? " selected" : "";
            return `<option value="${escapeForAttr(g.guildId)}"${selected}>${escapeForAttr(label)}</option>`;
        })
        .join("");
}

function guildCountLabel(data: InspectorData | null): string {
    if (!data) return "loading...";
    if (data.guilds.length === 1) return "1 guild";
    return `${data.guilds.length} guilds tracked`;
}

interface ShellOptions {
    mode: "snapshot" | "live";
    data: InspectorData | null;
    titleName: string;
}

function renderShell(opts: ShellOptions): string {
    const { mode, data, titleName } = opts;
    const liveBadge =
        mode === "live"
            ? `<div class="meta"><span id="live-dot" class="live-dot stale" title="live stream"></span><strong>live</strong></div>`
            : "";
    const optionsHtml = data ? buildGuildOptions(data.guilds, data.activeGuildId) : "";
    const inlinePayload = mode === "snapshot" && data ? JSON.stringify(data, null, 2) : "";
    const dataScript =
        mode === "snapshot"
            ? `<script type="application/json" id="csd-data">${escapeForScript(inlinePayload)}</script>`
            : "";
    const initJs = mode === "snapshot" ? SNAPSHOT_INIT : LIVE_INIT;
    const snapshotMeta = data ? `<div class="meta"><strong>snapshotted:</strong> ${data.snapshottedAt}</div>` : "";
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>csd inspector — ${escapeForAttr(titleName)}</title>
<style>${STYLES}</style>
</head>
<body>
<header>
    <h1>csd inspector</h1>
    <div class="meta"><strong>guild:</strong></div>
    <select id="guild-picker">${optionsHtml}</select>
    <div class="meta"><strong id="guild-label">${guildCountLabel(data)}</strong></div>
    <div class="spacer"></div>
    ${liveBadge}
    ${snapshotMeta}
    <div class="meta"><strong>journal:</strong> <span id="meta-counts">—</span></div>
</header>
<main>
    <aside id="refs-panel"></aside>
    <section class="timeline">
        <h2>Mutation Journal</h2>
        <input id="search" class="search" placeholder="filter by verb or description...">
        <div id="timeline-list"></div>
    </section>
</main>
${dataScript}
<script>${RENDER_FNS}${initJs}</script>
</body>
</html>
`;
}

function pickTitleName(data: InspectorData): string {
    const titleGuild = data.guilds.find((g) => g.guildId === data.activeGuildId) ?? data.guilds[0];
    return titleGuild?.guildName ?? titleGuild?.guildId ?? "no guild";
}

export function renderInspectorHtml(data: InspectorData): string {
    return renderShell({ mode: "snapshot", data, titleName: pickTitleName(data) });
}

export function renderInspectorLiveHtml(titleHint: string): string {
    return renderShell({ mode: "live", data: null, titleName: titleHint });
}
