# claude-discord-bridge

CLI and library that lets an AI assistant (or any Node.js backend) manage a Discord server through natural-language instructions. You describe what you want; the tool executes via your bot.

The package wraps `discord.js v14` with three properties that make AI collaboration safe:

1. **Dry-run by default.** Every destructive verb computes a plan and prints it. Nothing changes on Discord until you pass `--apply`.
2. **Journaled and undoable.** Every applied mutation appends to `mutations.jsonl` with an inverse operation. `csd undo --apply` reverses the most recent change.
3. **Branded audit trail.** Every applied mutation posts a rich embed to a designated audit channel, color-coded by outcome, with your configured footer and author.

One bot, one guild per bridge instance. Multi-guild deployments use multiple bridges (or repeated CLI calls with `--guild <id>` per invocation — state files are guild-scoped so the same cwd works for any number of guilds).

---

## Quick start

```
npm install claude-discord-bridge
```

Set up a `.env` next to your project:

```
DISCORD_BOT_TOKEN=<your bot token>
DISCORD_GUILD_ID=<your guild id>
DISCORD_AUDIT_CHANNEL_ID=<channel id for audit posts>   # optional but recommended
```

Verify the connection:

```
csd guild:info --pretty
```

If that prints your server metadata, you're ready.

The package installs three top-level commands:

| Command | What it does |
|---|---|
| `csd <verb> [flags]` | Run any of the shipped verbs (apply, patch, channel:create, role:assign, ticket:open, audit:run, etc.). Main CLI surface. `csd --json-tree --pretty` enumerates every verb. |
| `csd-listener` | Long-running bot process for handling Discord interactions (button clicks, modals, slash-command callbacks). Optional; only needed if you've wired listener handlers. |
| `csd-inspect [flags]` | Long-running local HTTP server that renders a live web inspector of the mutation journal + ref maps with realtime SSE updates as files change. Open the printed URL in a browser. Equivalent to `csd inspector:serve`. |

For first-time setup with an AI assistant (Claude Code or similar), open this folder and ask the assistant for help. It will read `REFERENCE.md`, detect that you're a new user, and follow the `NEW-USER-ONBOARDING.md` protocol to walk you through capability tour, env setup, and your first action.

---

## What you can ask the AI to do

The capability surface groups into ten families. Detailed verb-by-verb status is in `REFERENCE.md`.

| Family | Examples |
|---|---|
| **Server setup** | "Set up a server with categories for Updates, Support, Community." → applier writes `discord-server.json` and applies it. |
| **Single operations** | "Create channel #releases under Updates." / "Rename role Backer to Supporter." / "Give the developer role to user 12345." |
| **Tickets** | "Open a private support ticket for user X about API key rotation." / "Close ticket thread Z with reason Y." |
| **Threads + forums** | "Add a 'feature' tag to #suggestions." / "Pin this thread as guidelines." / "Lock and archive that off-topic thread." |
| **Announcement channels** | "Convert #releases to an announcement channel so other servers can follow it." |
| **Messages** | "Edit the welcome embed to fix the typo." / "Bulk-delete the last 50 messages in #spam." / "Pin the announcement." |
| **Webhooks** | "Create a webhook in #git-activity for the GitHub integration." / "Rename this webhook without losing its URL." |
| **Audits** | "Audit my server for stale permissions, orphan webhooks, dangerous overrides, missing topics, and drift from config." |
| **Backups + presets** | "Snapshot the current state to preset-A.json." / "Swap to preset-B.json (with orphan-delete acknowledged)." / "Extract a forensic dump with every channel, role, thread, perm, webhook, automod rule, integration." |
| **Branding** | "Make all audit posts use this color palette, footer text, and author icon." |

Discoverable programmatically:

```
csd --json-tree --pretty > tool-tree.json
```

That emits every verb's name, summary, flags, examples, and destructive-flag. Useful for codegen, LLM context-loading, or just browsing.

---

## How a session typically flows

1. You open Claude (or any AI assistant) in this folder.
2. The assistant reads `REFERENCE.md`, sees the boot protocol section, and asks: "Have you used `csd` with an AI before?"
3. If new, the assistant follows `NEW-USER-ONBOARDING.md` — phased, with `AskUserQuestion` checkpoints between phases. Tailors to your Discord-admin experience level.
4. If returning, it reads `.csd-refs.json` and `CHANGELOG.md` to understand state, then asks what you want to do today.
5. You describe a goal in plain English. The assistant picks verbs, builds a plan, shows it to you (dry-run), and applies it after your confirmation.
6. Every change posts an audit embed to your audit channel. The mutation journal grows. `csd undo --apply` reverses any reversible op.

---

## Architecture

```
bin/csd.ts                          CLI entry — thin shim into dispatch
src/index.ts                        Library entry — exports createBridge, verbs, helpers
src/bridge/                         Engine layer (lazy connection, permissions encoder, journal, audit poster, ref persistence, brand loader)
src/cli/                            CLI orchestrator (arg parser, dispatcher, help renderer)
src/applier/                        Diff computer + per-section executors + state fetcher + state-to-config transformer + extractor
src/commands/                       One verb per file. Auto-discovered via _barrel.ts. 45+ verbs across guild/role/channel/category/thread/message/webhook/ticket/state/preset/patch families.
src/listener/                       Optional long-running interaction handler (button clicks, modals). Currently bare; ships with zero handlers.
src/types/                          Type files (engine + domain layers, validated by closure-layer-manifest)
src/strings/                        User-visible string constants (preset-strings, audit-strings)
```

Verbs self-register via `defineVerb({meta, plan, apply})`. Adding a verb means creating one file. The barrel picks it up. The CLI exposes it. The library exports it.

Apply pipeline:

```
discord-server.json
       │
       ▼
  validateConfig  (structural + ref shape + brand + policy)
       │
       ▼
  fetchCurrentState  (full live snapshot via discord.js)
       │
       ▼
  computeDiff(config, state, persistedRefs)
       │   uses ref-first lookup; renames preserve channel/role/webhook IDs
       │   orphan detection in mode: "preset"
       │   forum-field diff (tags, default reaction, sort, layout)
       │   compatible-type-change detection (text↔announcement in-place)
       ▼
  executeDiff(bridge, diff, refMap)
       │   per-section appliers call verbs in order
       │   each verb plan() → apply() → journals → audits
       │   refMap persisted to .csd-refs.json after success
       ▼
  postAuditSummary  (branded embed to DISCORD_AUDIT_CHANNEL_ID)
```

---

## Detailed docs

| Doc | What's in it |
|---|---|
| `REFERENCE.md` | AI-facing reference. Boot protocol, package layout, verb interface contract, Discord API surface catalog with shipped/open status per verb, configuration, conventions, gotchas. The file an AI reads when first entering this folder. |
| `NEW-USER-ONBOARDING.md` | Interactive PAG-style script the AI follows on the first session with a new user. Five phases gated by `AskUserQuestion` checkpoints. Tailors to expertise level. |
| `CHANGELOG.md` | Append-only structural change log. Every feature ship, every architectural decision, every deferred item. |
| `DISCORD-VISION.md` | Original 18-section vision document from the ClanSocket reference deployment. Useful as a worked example of how to design a server before applying. |
| `DISCORD-SETUP-CHECKLIST.md` | 15-phase setup checklist from the ClanSocket reference deployment. Hierarchical, with per-phase gates. |

---

## CLI usage

```
csd <command> [--flag value ...]
csd <command> --help            # per-verb help
csd --help                      # global help
csd --json-tree                 # full grammar dump (for programmatic discovery)
```

Configuration priority: `--flag` > environment variable > built-in default. The CLI auto-loads `.env` from the current working directory.

### Required configuration

| Env var | Flag | Description |
|---|---|---|
| `DISCORD_BOT_TOKEN` | `--token` | Bot token from the Discord Developer Portal. |
| `DISCORD_GUILD_ID` | `--guild` | Snowflake ID of the target guild. |

### Optional configuration

| Env var | Flag | Default | Description |
|---|---|---|---|
| `DISCORD_OWNER_USER_ID` | `--owner` | null | Human operator snowflake. |
| `DISCORD_AUDIT_CHANNEL_ID` | — | null | Channel where the bridge posts mutation audit embeds. |
| `DESTRUCTIVE_POSTURE` | `--posture` | `strict` | `strict` requires `--apply` to commit; `yolo` commits by default. |
| `BRIDGE_LOG_LEVEL` | — | `info` | Stderr diagnostics level. |
| `BRAND_CONFIG_PATH` | `--brandConfigPath` | discovered | Path to a JSON file containing a `brand` block. Falls back to looking for `discord-server.json` or `brand.json` in cwd. |

### Output shape

All CLI responses are single-line JSON:

```json
{"ok":true,"data":{...}}
{"ok":false,"code":"E_RUNTIME","message":"..."}
```

Pass `--pretty` to indent stdout for human reading. Stderr is reserved for diagnostics and errors.

Mutator dry-run shape:

```json
{"ok":true,"data":{"dryRun":true,"plan":{...}}}
```

Applied shape:

```json
{
  "ok": true,
  "data": {
    "dryRun": false,
    "plan": {...},
    "result": {...},
    "journaled": "2026-06-27T...",
    "audit": {"posted": true}
  }
}
```

Error codes: `E_CONFIG`, `E_UNKNOWN_COMMAND`, `E_VERB_SHAPE`, `E_RUNTIME`.

---

## Library usage

```js
import { createBridge, commands } from "claude-discord-bridge";

const bridge = createBridge({
    botToken: process.env.DISCORD_BOT_TOKEN,
    guildId: process.env.DISCORD_GUILD_ID,
    auditChannelId: process.env.DISCORD_AUDIT_CHANNEL_ID,
});

const info = await commands.guildInfo({ bridge });
console.log(info.name, info.memberCount);

await bridge.close();
```

### `createBridge(config)` → `Bridge`

| Field | Required | Default | Description |
|---|---|---|---|
| `botToken` | yes | — | Bot token. |
| `guildId` | yes | — | Target guild snowflake. |
| `ownerUserId` | no | null | Human operator snowflake. |
| `auditChannelId` | no | null | Audit channel. |
| `posture` | no | `"strict"` | `"strict"` or `"yolo"`. |
| `logLevel` | no | `"info"` | `"silent"`, `"error"`, `"info"`, or `"debug"`. |
| `brand` | no | discovered | Inline brand object, or loaded from `BRAND_CONFIG_PATH`. |
| `intents` | no | sensible default | Override discord.js intents. |

The bridge connects lazily. `getClient()` and `getGuild()` log in on first call. Always `await bridge.close()` to disconnect when done.

### Helper exports

```js
import {
    createBridge,
    resolveConfig,
    encodePermissions,
    decodePermissions,
    listPermissionNames,
    journalAppend,
    readJournal,
    readLastUndoable,
    journalLocation,
    auditPost,
    readRefs,
    writeRefs,
    pruneRefs,
    refsLocation,
    defineVerb,
    defineHandler,
    getVerb,
    listVerbs,
    commands,
} from "claude-discord-bridge";
```

Type exports:

```ts
import type {
    VerbModule, VerbMeta, VerbContext, VerbApplyResult,
    HandlerModule, HandlerMeta, HandlerContext,
    AuditPayload,
    RefMap, Mode, Policy, Orphan, PatchEntryMarker,
    BrandConfig, BrandColors, BrandFooter, BrandAuthor, EmbedTone,
    ExtractOptions,
} from "claude-discord-bridge";
```

---

## Bot setup

1. Create an application at https://discord.com/developers/applications
2. On the **Bot** tab, generate a token. Enable **Server Members Intent** and **Message Content Intent** under "Privileged Gateway Intents".
3. On **OAuth2 → URL Generator**, select scope `bot` and the permissions you want the bridge to have. `Administrator` is the simplest choice for setup work; you can scope down later.
4. Open the generated URL and invite the bot to your guild.
5. Copy the guild snowflake (right-click server icon with Developer Mode enabled in User Settings → Advanced).
6. Write your `.env` and run `csd guild:info --pretty` to verify.

---

## Multi-guild

The same bot can manage multiple guilds. Each guild keeps separate state via filename scoping:

| File | Path |
|---|---|
| Ref persistence | `.csd-refs.<guildId>.json` |
| Mutation journal | `mutations.<guildId>.jsonl` |

Switch guilds in two ways:

1. **Per-folder** — one folder per guild, each with its own `.env`. Independent state, simplest pattern.
2. **Shared cwd, per-invocation `--guild`** — `csd --guild <id-A> apply` and `csd --guild <id-B> apply` use separate scoped files in the same folder. No corruption between guilds.

Legacy non-scoped files (`.csd-refs.json`, `mutations.jsonl`) are auto-migrated to the guild-scoped form on first write per guild. Existing single-guild deployments continue to work without action.

---

## Mutation journal and undo

Every applied mutation appends a line to `mutations.<guildId>.jsonl` in the current working directory:

```json
{
  "ts": "2026-06-27T...",
  "verb": "channel:create",
  "plan": {...},
  "result": {...},
  "inverse": {"verb": "channel:delete", "args": {"id": "..."}}
}
```

`csd undo` reads the last reversible entry and runs its inverse. The undo itself is journaled with `verb: "undo"` and `plan.undoOf.ts` so it can be tracked but not double-undone.

Irreversible operations (`message:purge`, `webhook:delete`, channel delete with messages) record `inverse: null`. `csd undo` skips them.

The journal grows monotonically. Prune by hand if it gets noisy. A future `journal:prune --before <ts>` verb will automate this.

---

## Permissions

Pass permission names instead of bitfields wherever a verb accepts them. Valid names come from `discord.js`'s `PermissionsBitField.Flags` (`ManageMessages`, `SendMessages`, `EmbedLinks`, `ManageChannels`, `ManageRoles`, etc.). Multiple names are comma-separated.

```
csd role:create --name Mod --perms ManageMessages,KickMembers,BanMembers --apply
```

Programmatically:

```js
import { encodePermissions, decodePermissions, listPermissionNames } from "claude-discord-bridge";

const bits = encodePermissions("ManageMessages,SendMessages");  // → BigInt
const names = decodePermissions(bits);                          // → ["SendMessages", "ManageMessages"]
const all = listPermissionNames();                              // → ["AddReactions", ...]
```

Raw bitfield strings still work (`encodePermissions("8")` → `8n`) for migration from existing tooling.

---

## Ref persistence and rename detection

The applier persists a `.csd-refs.json` sidecar at the project root mapping every config `ref` to its live Discord ID. On subsequent applies, lookups happen by ref instead of by name. The consequence: renaming a channel in your config (or a role, or a webhook) becomes an in-place `channel:edit --name` operation that preserves the channel ID. Messages, member-role-assignments, and webhook URLs all survive the rename.

First-run behavior: with no sidecar, the applier seeds refs by name match against live state, then writes the sidecar after the first apply. Subsequent applies use pure ref-first lookup.

This is the foundation for safe preset swapping. Without it, `preset:swap` would have to delete-then-create channels, losing all message history.

---

## Preset / patch modes

| Mode | Verb | Semantics |
|---|---|---|
| `legacy` (mode absent) | `csd apply` | Convergent apply, no orphan detection. Backwards-compatible default. |
| `mode: "preset"` | `csd preset:swap --allowDestructive` | Full convergence including orphan-delete per policy. Entities in live state but not in the new preset are flagged for deletion. `--allowDestructive` is required to acknowledge the semantics. |
| `mode: "patch"` | `csd patch` | Validated delta apply. Every ref must resolve via `.csd-refs.json`, or carry `_new: true` for explicit create-intent. All-or-nothing: validator fails fast if any ref is unresolved. Never orphan-deletes. |

`csd state:snapshot --out X.json` produces a `mode: "preset"`-shaped JSON from live state, suitable for backup or as the basis for a modified preset.

`csd state:extract --out X.json --sections all` produces a comprehensive forensic dump (16 sections by default, plus opt-in bans / audit log / members) intended for inspection rather than reapply.

---

## Branding

Top-level `brand` block in `discord-server.json` (or standalone `brand.json` discovered automatically):

```json
{
  "brand": {
    "name": "YourBrand",
    "colors": {
      "default": 5793266,
      "info": 5793266,
      "success": 5763719,
      "warning": 16705372,
      "error": 15548997
    },
    "footer": {
      "text": "YourBrand • tagline",
      "iconUrl": "https://example.com/footer.png"
    },
    "author": {
      "name": "YourBrand",
      "iconUrl": "https://example.com/author.png",
      "url": "https://example.com"
    },
    "thumbnailUrl": "https://example.com/thumb.png"
  }
}
```

The bridge loads the brand at construction. Every system-generated audit embed gets wrapped with the brand's color (per tone), footer, author, and thumbnail. User-authored embeds in `messages[].embed` are untouched — branding applies only to system audit posts, not to your content.

Tones: `default`, `info`, `success`, `warning`, `error`. Each call site picks the appropriate tone; the brand maps it to a color. Falls back to the embed's existing color if the brand has no entry for that tone.

---

## Adding a new verb

Workspace policy: no aliases, no compat shims, atomic refactor.

1. Pick the name. Singular noun, colon-separated, lowercase. `channel:create` not `channels:create`. `role:assign` not `assign-role`.
2. Create one file at `src/commands/<noun>-<verb>.ts`. Follow the verb interface contract.
3. For mutators, write a real `inverse` op when possible. For irreversible mutations, set `inverse: null`. The journal entry is recorded; `csd undo` skips it.
4. Register? Nothing to do. The barrel auto-discovers all `src/commands/*.ts` files at runtime.
5. Permissions: if the verb writes permission bitfields, accept names via `encodePermissions(flags.perms)`. Never expose raw BigInt to users.
6. Smoke-test: per-verb `--help` should render, dry-run should emit a plan, `--apply` should journal and audit-post.

---

## Verification

The package ships a 7-step verify pipeline:

```
npm run verify
```

| Step | What it checks |
|---|---|
| typecheck | `tsc --noEmit` against all sources. |
| sync-closure-graph | Regenerates the closure graph used by lint rules. |
| lint --fix | ~36 local lint rules (closure-graph reachability, no-regex, no-mixed-concerns, etc.) plus prettier + sonarjs. |
| loc-check | File length limits (200 lines per source file). |
| dupes | jscpd cross-file duplicate detection. |
| test | Vitest test suite. |
| test-floor | Asserts test count stays above the floor. |
| aggregate | Compiles all violations into `.lint-reports/summary.md`. |

The pipeline must be 7/7 green before any change ships.

---

## License

MIT
