const PAD = (s, n) => String(s).padEnd(n);

export function renderGlobalHelp(COMMANDS) {
    const list = [...COMMANDS.values()]
        .map((m) => `  ${PAD(m.meta.name, 22)} ${m.meta.destructive ? "[mutator]" : "         "}  ${m.meta.summary}`)
        .join("\n");
    return (
        `csd — claude-discord bridge\n\n` +
        `usage: csd <command> [--flag value ...]\n` +
        `       csd <command> --help     # per-verb help\n` +
        `       csd --json-tree          # dump full command grammar as json (for programmatic introspection)\n\n` +
        `config: .env in cwd or flags. required: DISCORD_BOT_TOKEN, DISCORD_GUILD_ID.\n` +
        `        optional: DISCORD_OWNER_USER_ID, DISCORD_AUDIT_CHANNEL_ID, DESTRUCTIVE_POSTURE.\n\n` +
        `commands:\n${list}\n\n` +
        `global flags:\n` +
        `  --pretty       pretty-print json output\n` +
        `  --apply        commit a mutator (mutators dry-run by default)\n` +
        `  --dry          force dry-run (useful when posture=yolo)\n` +
        `  --token <t>    discord bot token (overrides DISCORD_BOT_TOKEN)\n` +
        `  --guild <id>   guild snowflake (overrides DISCORD_GUILD_ID)\n` +
        `  --owner <id>   owner user snowflake (overrides DISCORD_OWNER_USER_ID)\n` +
        `  --posture <p>  strict | yolo (overrides DESTRUCTIVE_POSTURE)\n` +
        `  --reason <r>   free-form note recorded on the journal entry + audit embed (mutators only)\n` +
        `  --help         show this message, or per-verb help when after a command\n\n` +
        `mutators: dry-run is the default. pass --apply to commit. every applied mutation\n` +
        `is journaled to mutations.jsonl (in cwd) with an inverse op, so 'csd undo' can\n` +
        `reverse the most recent change. if DISCORD_AUDIT_CHANNEL_ID is set, every applied\n` +
        `mutation also posts a one-line audit message to that channel.\n`
    );
}

export function renderVerbHelp(mod) {
    const m = mod.meta;
    const header = `csd ${m.name}${m.destructive ? "  [mutator — dry by default, --apply to commit]" : ""}`;
    const flagLines = (m.flags ?? [])
        .map((f) => {
            const req = f.required ? " required" : "";
            const def = f.default !== undefined ? ` default=${JSON.stringify(f.default)}` : "";
            const annotations = [req.trim(), def.trim()].filter(Boolean).join(", ");
            const annotationsPart = annotations ? `(${annotations})` : "";
            return `  --${PAD(f.name, 16)} ${PAD(f.type, 8)} ${annotationsPart}\n                       ${f.description}`;
        })
        .join("\n");
    const exampleLines = (m.examples ?? []).map((e) => `  ${e}`).join("\n");
    return (
        `${header}\n\n${m.summary}\n\n` +
        (flagLines ? `flags:\n${flagLines}\n\n` : "") +
        (exampleLines ? `examples:\n${exampleLines}\n` : "")
    );
}

export function buildJsonTree(COMMANDS) {
    return {
        commands: [...COMMANDS.values()].map((mod) => ({
            name: mod.meta.name,
            summary: mod.meta.summary,
            destructive: Boolean(mod.meta.destructive),
            flags: mod.meta.flags ?? [],
            examples: mod.meta.examples ?? [],
        })),
    };
}
