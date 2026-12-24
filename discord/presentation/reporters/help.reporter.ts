import type { VerbFlag, VerbModule } from "../../core/types/verb.types.ts";

const NAME_COLUMN = 22;
const FLAG_COLUMN = 16;
const TYPE_COLUMN = 8;

const PAD = (s: string, n: number) => s.padEnd(n);

const GLOBAL_HEAD = [
    "csdiscord: ClanSocket Discord tool",
    "",
    "usage: csdiscord <command> [--flag value ...]",
    "       csdiscord <command> --help     # per-verb help",
    "       csdiscord --json-tree          # dump full command grammar as json (for programmatic introspection)",
    "",
    "config: .env in cwd or flags. required: DISCORD_BOT_TOKEN, DISCORD_GUILD_ID.",
    "        optional: DISCORD_OWNER_USER_ID, DISCORD_AUDIT_CHANNEL_ID, DESTRUCTIVE_POSTURE.",
    "",
].join("\n");

const GLOBAL_TAIL = [
    "global flags:",
    "  --pretty       pretty-print json output",
    "  --apply        commit a mutator (mutators dry-run by default)",
    "  --dry          force dry-run (useful when posture=yolo)",
    "  --token <t>    discord bot token (overrides DISCORD_BOT_TOKEN)",
    "  --guild <id>   guild snowflake (overrides DISCORD_GUILD_ID)",
    "  --owner <id>   owner user snowflake (overrides DISCORD_OWNER_USER_ID)",
    "  --posture <p>  strict | yolo (overrides DESTRUCTIVE_POSTURE)",
    "  --reason <r>   free-form note recorded on the journal entry + audit embed (mutators only)",
    "  --help         show this message, or per-verb help when after a command",
    "",
    "mutators: dry-run is the default. pass --apply to commit. every applied mutation",
    "is journaled to mutations.<guild>.jsonl (in cwd) with an inverse op, so 'csdiscord undo' can",
    "reverse the most recent change. if DISCORD_AUDIT_CHANNEL_ID is set, every applied",
    "mutation also posts a one-line audit message to that channel.",
    "",
].join("\n");

function commandLine(m: VerbModule): string {
    const kind = m.meta.destructive ? "[mutator]" : "         ";
    return `  ${PAD(m.meta.name, NAME_COLUMN)} ${kind}  ${m.meta.summary}`;
}

function flagLine(f: VerbFlag): string {
    const req = f.required ? " required" : "";
    const def = f.default !== undefined ? ` default=${JSON.stringify(f.default)}` : "";
    const annotations = [req.trim(), def.trim()].filter(Boolean).join(", ");
    const annotationsPart = annotations ? `(${annotations})` : "";
    const head = `  --${PAD(f.name, FLAG_COLUMN)} ${PAD(f.type, TYPE_COLUMN)} ${annotationsPart}`;
    return `${head}\n                       ${f.description}`;
}

export function renderGlobalHelp(COMMANDS: ReadonlyMap<string, VerbModule>) {
    const list = [...COMMANDS.values()].map(commandLine).join("\n");
    return `${GLOBAL_HEAD}\ncommands:\n${list}\n\n${GLOBAL_TAIL}`;
}

export function renderVerbHelp(mod: VerbModule) {
    const m = mod.meta;
    const header = `csdiscord ${m.name}${m.destructive ? "  [mutator: dry by default, --apply to commit]" : ""}`;
    const flagLines = (m.flags ?? []).map(flagLine).join("\n");
    const exampleLines = (m.examples ?? []).map((e) => `  ${e}`).join("\n");
    const flagsPart = flagLines ? `flags:\n${flagLines}\n\n` : "";
    const examplesPart = exampleLines ? `examples:\n${exampleLines}\n` : "";
    return `${header}\n\n${m.summary}\n\n${flagsPart}${examplesPart}`;
}
