export const STYLES = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; background: #1a1b1f; color: #e4e4e7; margin: 0; padding: 0; font-size: 13px; line-height: 1.45; }
header { background: #0f1014; border-bottom: 1px solid #2a2b30; padding: 14px 20px; display: flex; gap: 24px; align-items: baseline; position: sticky; top: 0; z-index: 10; }
header .spacer { flex: 1; }
header h1 { margin: 0; font-size: 15px; font-weight: 600; color: #fafafa; }
header .meta { color: #71717a; font-size: 12px; }
header .meta strong { color: #a1a1aa; font-weight: 500; }
header select { background: #14151a; color: #fafafa; border: 1px solid #2a2b30; border-radius: 6px; padding: 4px 10px; font-family: inherit; font-size: 12px; cursor: pointer; }
header select:focus { outline: none; border-color: #4f46e5; }
header .live-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #4ade80; box-shadow: 0 0 8px #4ade80; animation: pulse 2s ease-in-out infinite; vertical-align: middle; margin-right: 6px; }
header .live-dot.stale { background: #f87171; box-shadow: 0 0 8px #f87171; animation: none; }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }
main { display: grid; grid-template-columns: 280px 1fr; min-height: calc(100vh - 53px); }
aside { background: #14151a; border-right: 1px solid #2a2b30; padding: 16px; overflow-y: auto; max-height: calc(100vh - 53px); position: sticky; top: 53px; }
aside h2 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; font-weight: 600; }
aside details { margin-bottom: 12px; }
aside summary { cursor: pointer; padding: 4px 0; color: #d4d4d8; font-size: 12px; }
aside summary:hover { color: #fafafa; }
aside .ref-list { padding-left: 12px; margin-top: 4px; }
aside .ref-row { display: flex; justify-content: space-between; padding: 2px 0; font-size: 11px; color: #a1a1aa; }
aside .ref-row .ref-name { color: #d4d4d8; }
aside .ref-row .ref-id { color: #52525b; font-size: 10px; }
section.timeline { padding: 16px 20px; width: 100%; min-width: 0; }
section.timeline h2 { margin: 0 0 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; font-weight: 600; }
.search { width: 100%; padding: 8px 12px; background: #14151a; border: 1px solid #2a2b30; color: #fafafa; border-radius: 6px; font-family: inherit; font-size: 12px; margin-bottom: 16px; }
.search:focus { outline: none; border-color: #4f46e5; }
.entry { background: #14151a; border: 1px solid #2a2b30; border-radius: 8px; margin-bottom: 8px; overflow: hidden; transition: border-color 0.6s ease; }
.entry.fresh { border-color: #4ade80; box-shadow: 0 0 12px rgba(74, 222, 128, 0.3); }
.entry-header { display: flex; align-items: center; gap: 12px; padding: 10px 14px; cursor: pointer; user-select: none; }
.entry-header:hover { background: #1a1b22; }
.entry .verb { font-weight: 600; color: #fafafa; font-size: 13px; }
.entry .ts { color: #71717a; font-size: 11px; }
.entry .status { padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
.entry .status.success { background: #14532d; color: #4ade80; }
.entry .status.error { background: #7f1d1d; color: #f87171; }
.entry .status.no-inverse { background: #422006; color: #fbbf24; }
.entry .summary { color: #a1a1aa; font-size: 11px; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry .reason { background: #1e1b4b; color: #c7d2fe; padding: 2px 8px; border-radius: 4px; font-size: 10px; font-style: italic; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry-body .reason-panel { background: #1e1b4b; border: 1px solid #4338ca; color: #c7d2fe; padding: 8px 12px; border-radius: 6px; margin-top: 10px; font-size: 12px; font-style: italic; }
.entry-body .reason-panel .label { display: block; font-style: normal; font-size: 10px; text-transform: uppercase; color: #818cf8; letter-spacing: 0.08em; margin-bottom: 4px; }
.entry-body { padding: 0 14px 14px; display: none; }
.entry.open .entry-body { display: block; }
.entry-body .panel { margin-top: 10px; }
.entry-body .panel-label { font-size: 10px; text-transform: uppercase; color: #71717a; letter-spacing: 0.08em; margin-bottom: 4px; }
.entry-body pre { background: #0f1014; border: 1px solid #2a2b30; border-radius: 6px; padding: 10px; overflow-x: auto; margin: 0; font-size: 11px; color: #d4d4d8; white-space: pre-wrap; word-break: break-word; }
.empty { color: #52525b; font-style: italic; padding: 12px; }
`;

export const RENDER_FNS = `
let state = { activeGuildId: null, guilds: [] };
let previousJournalIds = new Set();

function activeSlice() {
    return state.guilds.find(g => g.guildId === state.activeGuildId) || state.guilds[0];
}

function escapeHtml(s) {
    return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function statusOf(entry) {
    if (entry.verb === "undo") return { cls: "success", label: "undo" };
    if (!entry.inverse) return { cls: "no-inverse", label: "no inverse" };
    if (entry.result?.errors && entry.result.errors > 0) return { cls: "error", label: entry.result.errors + " err" };
    return { cls: "success", label: "ok" };
}

function summaryOf(entry) {
    if (entry.result?.summary) return entry.result.summary;
    if (entry.plan?.description) return entry.plan.description;
    return entry.verb;
}

function refsByKind(refs, kind) {
    return Object.entries(refs[kind] || {}).sort(([a], [b]) => a.localeCompare(b));
}

function rebuildPicker() {
    const picker = document.getElementById("guild-picker");
    if (!picker) return;
    picker.innerHTML = state.guilds.map(g => {
        const label = g.guildName ? (g.guildName + " (" + g.guildId + ")") : g.guildId;
        const sel = g.guildId === state.activeGuildId ? " selected" : "";
        return '<option value="' + escapeHtml(g.guildId) + '"' + sel + '>' + escapeHtml(label) + '</option>';
    }).join("");
    const labelText = state.guilds.length === 1 ? "1 guild" : (state.guilds.length + " guilds tracked");
    const labelEl = document.getElementById("guild-label");
    if (labelEl) labelEl.textContent = labelText;
}

function renderRefs() {
    const slice = activeSlice();
    const sidebar = document.getElementById("refs-panel");
    const sections = [["roles", "Roles"], ["categories", "Categories"], ["channels", "Channels"], ["webhooks", "Webhooks"]];
    let html = '<h2>Ref Map</h2>';
    let any = false;
    for (const [kind, label] of sections) {
        const rows = refsByKind(slice.refs, kind);
        if (rows.length === 0) continue;
        any = true;
        html += '<details open><summary>' + label + ' (' + rows.length + ')</summary><div class="ref-list">';
        for (const [ref, id] of rows) {
            html += '<div class="ref-row"><span class="ref-name">' + escapeHtml(ref) + '</span><span class="ref-id">' + escapeHtml(id) + '</span></div>';
        }
        html += '</div></details>';
    }
    if (!any) html += '<p class="empty">no refs persisted for this guild</p>';
    sidebar.innerHTML = html;
}

function renderTimeline(filter) {
    const slice = activeSlice();
    const list = document.getElementById("timeline-list");
    const ftext = (filter || "").toLowerCase();
    const filtered = slice.journal.slice().reverse().filter(e => {
        if (!ftext) return true;
        return e.verb.toLowerCase().includes(ftext) || (e.plan?.description || "").toLowerCase().includes(ftext) || (e.reason || "").toLowerCase().includes(ftext);
    });
    if (filtered.length === 0) {
        list.innerHTML = '<p class="empty">no journal entries for this guild (run csdiscord commands against it to populate)</p>';
        return;
    }
    list.innerHTML = filtered.map(e => {
        const s = statusOf(e);
        const isFresh = !previousJournalIds.has(e.ts);
        const reasonChip = e.reason ? '<span class="reason" title="' + escapeHtml(e.reason) + '">📝 ' + escapeHtml(e.reason) + '</span>' : '';
        const reasonPanel = e.reason ? '<div class="reason-panel"><span class="label">Reason</span>' + escapeHtml(e.reason) + '</div>' : '';
        return '<div class="entry' + (isFresh ? ' fresh' : '') + '">' +
            '<div class="entry-header" onclick="this.parentElement.classList.toggle(\\'open\\')">' +
                '<span class="verb">' + escapeHtml(e.verb) + '</span>' +
                '<span class="status ' + s.cls + '">' + s.label + '</span>' +
                '<span class="summary">' + escapeHtml(summaryOf(e)) + '</span>' +
                reasonChip +
                '<span class="ts">' + escapeHtml(e.ts) + '</span>' +
            '</div>' +
            '<div class="entry-body">' +
                reasonPanel +
                '<div class="panel"><div class="panel-label">Plan</div><pre>' + escapeHtml(JSON.stringify(e.plan, null, 2)) + '</pre></div>' +
                (e.result ? '<div class="panel"><div class="panel-label">Result</div><pre>' + escapeHtml(JSON.stringify(e.result, null, 2)) + '</pre></div>' : "") +
                (e.inverse ? '<div class="panel"><div class="panel-label">Inverse</div><pre>' + escapeHtml(JSON.stringify(e.inverse, null, 2)) + '</pre></div>' : '<div class="panel"><div class="panel-label">Inverse</div><pre>null (irreversible)</pre></div>') +
            '</div>' +
        '</div>';
    }).join("");
    setTimeout(() => {
        for (const el of document.querySelectorAll(".entry.fresh")) el.classList.remove("fresh");
    }, 2000);
    previousJournalIds = new Set(slice.journal.map(e => e.ts));
}

function renderMeta() {
    const slice = activeSlice();
    const el = document.getElementById("meta-counts");
    if (el) el.textContent = slice.journalShown + " of " + slice.journalTotal + " entries";
}

function rerender() {
    renderRefs();
    renderTimeline(document.getElementById("search").value);
    renderMeta();
}
`;

export const SNAPSHOT_INIT = `
document.addEventListener("DOMContentLoaded", () => {
    state = JSON.parse(document.getElementById("csd-data").textContent);
    previousJournalIds = new Set(state.guilds.flatMap(g => g.journal.map(e => e.ts)));
    rebuildPicker();
    rerender();
    document.getElementById("search").addEventListener("input", e => renderTimeline(e.target.value));
    document.getElementById("guild-picker").addEventListener("change", e => { state.activeGuildId = e.target.value; rerender(); });
});
`;

export const LIVE_INIT = `
async function loadInitial() {
    const res = await fetch("/api/data");
    const data = await res.json();
    state = data;
    previousJournalIds = new Set(state.guilds.flatMap(g => g.journal.map(e => e.ts)));
    rebuildPicker();
    rerender();
    setLiveDot(true);
}
function setLiveDot(live) {
    const dot = document.getElementById("live-dot");
    if (dot) dot.classList.toggle("stale", !live);
}
function subscribeStream() {
    const es = new EventSource("/api/stream");
    es.addEventListener("update", e => {
        const update = JSON.parse(e.data);
        const idx = state.guilds.findIndex(g => g.guildId === update.guildId);
        if (idx >= 0) state.guilds[idx] = update.slice;
        else state.guilds.push(update.slice);
        rebuildPicker();
        rerender();
        setLiveDot(true);
    });
    es.addEventListener("error", () => setLiveDot(false));
}
document.addEventListener("DOMContentLoaded", async () => {
    await loadInitial();
    subscribeStream();
    document.getElementById("search").addEventListener("input", e => renderTimeline(e.target.value));
    document.getElementById("guild-picker").addEventListener("change", e => { state.activeGuildId = e.target.value; rerender(); });
});
`;
