# REFERENCE.md

reference for `claude-discord-bridge`.

publishable npm package. CLI binary + programmatic library. both wrap `discord.js v14`. lets a node process (claude code, flowbuilder, any backend) perform CRUD against one discord guild via a bot.

this file holds package-specific reference + invariants + the full discord-surface catalog.

---

## boot protocol — FIRST TURN of every conversation involving this tool

When a conversation first involves csd (user mentions Discord management, this folder, runs a csd verb, asks "help me set up my Discord server", etc.), Claude's FIRST move BEFORE any action is:

1. **Detect familiarity signal**. Skip the check question if any of these are true:
   - `.csd-refs.json` exists at cwd AND has populated entries (returning user, already onboarded)
   - `mutations.jsonl` has >0 entries (user has run the tool before)
   - The user's first message contains a specific actionable verb with concrete arguments (`"create a channel named X"`, `"open a ticket for user 12345"`) → just do it
   - The user explicitly says "I know what I'm doing" / "skip onboarding"

2. **If no signal**: use `AskUserQuestion` with this exact question:
   > **Question header**: "Tool familiarity"
   > **Question**: "Have you used `claude-discord-bridge` (csd) with an AI before?"
   > **Options**:
   > - "New — onboard me" → execute `NEW-USER-ONBOARDING.md` phased protocol from Phase 1
   > - "Returning — let's get to it" → run `csd state:dump --pretty` for context + ask what they want to do
   > - "I just want to do one thing" → ask what, do only that, skip the tour

3. **Returning-user path**:
   - Read `.csd-refs.json` (already-tracked refs)
   - Read tail of `CHANGELOG.md` (recent work + open items)
   - Briefly acknowledge state ("guild has N channels, M roles tracked"), then `AskUserQuestion`: "What do you want to do today?" with options derived from CHANGELOG's deferred items + obvious next steps

4. **New-user path**: follow `NEW-USER-ONBOARDING.md` end-to-end. Don't skip phases. Don't dump the whole tool surface in one message — the doc paces it.

Never assume the user knows the tool. Never explain what they didn't ask about. The doc + the AskUserQuestion checkpoints handle pacing.

---

## what this is

| fact | value |
|---|---|
| package name | `claude-discord-bridge` |
| cli binaries | `csd` (main), `csd-listener` (interaction-handler runtime), `csd-inspect` (live inspector server) |
| library entry | `src/index.ts` |
| cli entry | `bin/csd.ts` (thin shim → `src/cli/dispatch.ts`); `bin/csd-inspect.ts` prepends `inspector:serve` to argv and delegates to dispatch |
| runtime | node >= 20, esm-only (`"type": "module"`) |
| deps | `discord.js@^14.16.3`, `dotenv@^16.4.5` |
| license | MIT |

one bot, one guild per bridge instance. multi-guild = multiple bridges, OR repeated CLI calls with `--guild <id>` swapping the env per invocation. state files (`.csd-refs.<guildId>.json`, `mutations.<guildId>.jsonl`) are guild-scoped, so multiple guilds can share a cwd without corrupting each other's refs or journals. Legacy non-scoped files (`.csd-refs.json`, `mutations.jsonl`) are migrated on first write per guild.

---

## invocation

two surfaces, single source of truth (the per-verb modules in `src/commands/`).

### cli

```
csd <command> [--flag value ...]
csd <command> --help            # per-verb help
csd --help                      # global help
csd --json-tree                 # full grammar dump (use this to discover the surface programmatically)
```

config priority: `--flag` > env var > built-in default. auto-loads `.env` from cwd.

required: `DISCORD_BOT_TOKEN` (or `--token`), `DISCORD_GUILD_ID` (or `--guild`).
optional: `DISCORD_OWNER_USER_ID`, `DISCORD_AUDIT_CHANNEL_ID`, `DESTRUCTIVE_POSTURE`, `BRIDGE_LOG_LEVEL`.

#### global flags (apply to every verb)

| flag | effect |
|---|---|
| `--pretty` | pretty-print JSON output |
| `--apply` | commit a mutator (mutators dry-run by default) |
| `--dry` | force dry-run (useful when `DESTRUCTIVE_POSTURE=yolo`) |
| `--token <t>` / `--guild <id>` / `--owner <id>` / `--posture <p>` | env overrides |
| `--reason <r>` | free-form note stamped on the journal entry (top-level `reason` field) AND attached as a `Reason` embed field on the audit post. Mutators only. Inspector renders it as a `📝` chip in the journal card header + dedicated highlighted panel above Plan/Result/Inverse. Search box matches reason text. |
| `--help` | global help, or per-verb help when after a command |

#### `@file:` flag value prefix (universal)

Any flag value beginning with `@file:<path>` is read from disk by the arg-parser before the verb sees it. Works on every flag, every verb. Solves the shell-newline mangling problem on Windows when passing multi-line content (long embed JSON, message bodies with bullet lists, forum tag arrays, etc).

Example:
```
csd message:send --channel 12345 --content "@file:./body.txt" --apply
csd channel:edit --id 67890 --tags "@file:./forum-tags.json" --apply
csd thread:create --parent 11111 --name "Tutorial" --message "@file:./tutorial.txt" --attach ./screenshot.png --apply
```

### library

```js
import { createBridge, commands } from "claude-discord-bridge";

const bridge = createBridge({ botToken, guildId });
const info = await commands.guildInfo({ bridge });
await bridge.close();
```

every exported helper is in `src/index.mjs` — read that file to see what the library re-exports.

---

## package layout

each role-folder holds one concern. files are present-tense singular per their parent folder where applicable.

```
bin/csd.mjs                       cli shim → dispatch
src/index.mjs                     library exports (createBridge + helpers + commands.*)
src/bridge/
  create-bridge.mjs               factory, lazy connect, cached client, .close()
  config-resolver.mjs             config validation, posture enum (strict|yolo)
  permissions-encoder.mjs         name list ⇄ BigInt bitfield (encodePermissions / decodePermissions / listPermissionNames)
  mutation-journal.mjs            append-only mutations.jsonl + readLastUndoable + journalLocation
  audit-poster.mjs                best-effort one-line post to DISCORD_AUDIT_CHANNEL_ID
src/cli/
  arg-parser.mjs                  --flag value parser
  output-formatter.mjs            emitOk / emitFail — stdout/stderr split with json envelope
  dispatch.mjs                    orchestrator: read vs mutator, dry vs apply, journal, audit
  help-renderer.mjs               renderGlobalHelp / renderVerbHelp / buildJsonTree
src/commands/
  _registry.mjs                   cli-verb-name → module map. SINGLE SOURCE OF TRUTH for what verbs exist.
  index.mjs                       library exports per verb (camelCase aliases)
  <verb>.mjs                      one verb per file. see verb interface below.
examples/smoke-library.mjs        programmatic-usage demo
.env.template                     copy → .env, fill in real values
mutations.jsonl                   journal (created on first applied mutation, gitignored via .env exclusion)
```

to see the current verb list: `cat src/commands/_registry.mjs` or `csd --json-tree`.

---

## config + posture

resolved at bridge construction by `src/bridge/config-resolver.mjs`. frozen, attached to `bridge.config`. invalid config throws — no `process.exit` inside the library.

posture controls mutator defaults:

| posture | mutator default | how to override |
|---|---|---|
| `strict` (default) | dry-run | pass `--apply` to commit |
| `yolo` | commit | pass `--dry` to force dry-run |

audit posting is INDEPENDENT of posture — fires whenever `auditChannelId` is set AND a mutation was applied. failure does not break the operation.

---

## verb interface contract

read-only verb (`meta.destructive = false`):

```js
export const meta = {
    name: "guild:info",           // namespaced colon-separated
    summary: "<one-line>",
    destructive: false,
    flags: [
        { name: "pretty", type: "boolean", description: "..." },
    ],
    examples: ["csd guild:info --pretty"],
};
export async function run({ bridge, flags, positional }) {
    // do work, return data
    return { ... };
}
```

mutator verb (`meta.destructive = true`):

```js
export const meta = {
    name: "channel:create",
    summary: "<one-line>",
    destructive: true,
    flags: [
        { name: "name", type: "string", required: true, description: "..." },
        { name: "type", type: "string", default: "text", description: "..." },
    ],
    examples: ["csd channel:create --name general --type text --apply"],
};

export async function plan({ bridge, flags, positional }) {
    // validate flags, fetch any needed state, return a diff description.
    // SHOULD NOT mutate anything.
    return {
        action: "create channel",
        description: `create ${flags.type ?? "text"} channel "${flags.name}"`,
        // any verb-specific fields the caller wants to see in dry mode
    };
}

export async function apply({ bridge, plan, flags }) {
    // do the actual mutation. return result + inverse.
    const ch = await (await bridge.getGuild()).channels.create({ name: ..., type: ... });
    return {
        result: { id: ch.id, name: ch.name, type: ... },
        inverse: { verb: "channel:delete", args: { id: ch.id } },  // null if irreversible
        summary: `created #${ch.name} (id=${ch.id})`,
    };
}
```

dispatch flow (in `src/cli/dispatch.mjs`):

1. parse args, resolve verb from registry
2. `--help` after verb → render per-verb help, exit
3. construct bridge from flags + env
4. **read-only**: call `run()`, emit `{ok:true, data}`
5. **mutator**:
   - call `plan()` always
   - dry (default in strict, or `--dry` in yolo) → emit `{ok:true, data:{dryRun:true, plan}}`, exit
   - apply (`--apply`, or yolo posture without `--dry`) → call `apply()`, journal the entry, audit-post if configured, emit `{ok:true, data:{dryRun:false, plan, result, journaled, audit}}`
6. throw inside any verb → catch → emit `{ok:false, code:"E_RUNTIME", message, stack}`, exit 1

journal entry shape (in `mutations.jsonl`):

```json
{"ts":"<iso>","verb":"<name>","plan":{...},"result":{...},"inverse":{"verb":"<inverse-name>","args":{...}}}
```

undo entry shape (logged by the `undo` verb's own journal write):

```json
{"ts":"<iso>","verb":"undo","plan":{"undoOf":{"ts":"<original-ts>","verb":"<original-verb>"},"inverse":{...}},"result":{...},"inverse":null}
```

`readLastUndoable()` in `src/bridge/mutation-journal.mjs` scans bottom-up, skips undo entries, skips entries with no inverse, skips entries already pointed at by an undo. returns the first match or null.

---

## adding a new verb

procedure (per workspace rules: no aliases, no compat shims, atomic refactor):

1. **pick the name** — singular noun, colon-separated, lowercase. `channel:create` not `channels:create`. `role:assign` not `assign-role`.
2. **create one file** at `src/commands/<noun>-<verb>.mjs`. follow the verb interface contract above.
3. **for mutators**: write a real `inverse` op when possible. for irreversible mutations (bulk-delete messages, ban with message-purge, scheduled-event delete), set `inverse: null` and the journal entry becomes audit-only (undo will skip it).
4. **register**: add the import + push to the array in `src/commands/_registry.mjs`. also add the library-side camelCase export in `src/commands/index.mjs`.
5. **flags + examples in `meta`**: fills in per-verb `--help` automatically. flag shape: `{name, type, required?, default?, description}`.
6. **permissions**: if the verb writes permission bitfields, accept names via `encodePermissions(flags.perms)` from `src/bridge/permissions-encoder.mjs`. never expose raw BigInt to users.
7. **smoke-test** both surfaces:
   - cli: `csd <verb> --help`, then `csd <verb> [flags]` (dry first, then `--apply`)
   - library: import + call from `examples/smoke-library.mjs` style
8. **undo round-trip**: if the verb has an inverse, apply then `csd undo --apply` and verify the original state restores.

what NOT to do:
- never add a verb without `flags` + `examples` in `meta` — breaks `--help` + `--json-tree` discoverability
- never co-locate two verbs in one file
- never bypass dispatch by importing discord.js directly in `bin/` — verbs own all discord calls
- never alias old verb names to new ones (no-legacy rule)
- never `process.exit` from inside a verb — throw

---

## discord api surface — what the bot can manipulate

each row is a manipulable surface in the discord REST API. the **status** column shows current verb coverage in this package.

status legend: **shipped** = verb exists in `src/commands/`, **open** = discord supports it but no verb yet.

### guild (server) settings
| surface | verbs | status | notes |
|---|---|---|---|
| name | `guild:set --name` | open | basic |
| description | `guild:set --description` | open | shown publicly on community servers |
| icon | `guild:set --icon <path>` | open | upload PNG/JPG/GIF, or base64 |
| banner | `guild:set --banner <path>` | open | needs boost lvl 2+ |
| splash | `guild:set --splash <path>` | open | needs boost lvl 1+ |
| discovery splash | `guild:set --discovery-splash <path>` | open | community servers only |
| vanity URL | `guild:vanity --code <slug>` | open | needs boost lvl 3 |
| verification level | `guild:set --verification <level>` | open | none/low/medium/high/veryhigh |
| explicit content filter | `guild:set --filter <mode>` | open | disabled/members_without_roles/all_members |
| default notifications | `guild:set --notifications <mode>` | open | all_messages/only_mentions |
| AFK channel + timeout | `guild:set --afk-channel --afk-timeout` | open | |
| system channel + flags | `guild:set --system-channel --system-flags` | open | toggle welcome/boost/setup-tips msgs |
| preferred locale | `guild:set --locale` | open | |
| MFA requirement | `guild:set --mfa` | open | owner-only via API |
| premium progress bar | `guild:set --premium-bar` | open | show/hide boost bar |
| widget | `guild:widget --enabled --channel` | open | embeddable server widget |
| welcome screen | `guild:welcome-screen` (set) | open | community servers — text + suggested channels |
| onboarding | `guild:onboarding` (set) | open | community servers — prompts, default channels, mode |
| raid-alert channel | `guild:set --raid-alert-channel` | open | community servers |
| info read | `guild:info` | shipped | |

### channels (text / announcement / voice / stage / forum / media / category)
| surface | verbs | status |
|---|---|---|
| list | `channel:list` | shipped |
| create | `channel:create` | open |
| edit | `channel:edit` | shipped |
| delete | `channel:delete` | shipped |
| clean (delete ALL messages, bulk for ≤14d + parallel single-delete for older, single bridge connection) | `channel:clean` | shipped — `--channel`, `--max` (default 10000 cap), inverse = null (irreversible) |
| move / reposition | `channel:move`, `channel:reorder` | open |
| clone | `channel:clone` | open |
| convert text↔announcement (in-place via channel:edit --type, community-only) | `channel:edit --type announcement` | shipped — incompatible type changes (text↔forum etc) still trigger delete+recreate |
| voice/stage props (bitrate, user limit, rtc region, video quality) | `channel:edit` | shipped |
| forum/media props (tags, default reaction, sort, layout) | `channel:edit --tags / --defaultReaction / --defaultSort / --defaultLayout` | shipped — declarative via channel entries in `discord-server.json` (`tags[]`, `defaultReaction`, `defaultSort: latest\|creation`, `defaultLayout: list\|gallery\|notset`) |
| permission overwrites | `channel:permission set/get/clear` | shipped |
| category edit (rename / move) | `category:edit` | shipped |

### threads
| surface | verbs | status |
|---|---|---|
| create | `thread:create` (public/private/announcement/forum-post) | shipped — `--attach <comma-list>` for starter-post file uploads, `--tags <comma-list>` to apply forum tag ids at creation |
| edit | `thread:edit` | open |
| archive/unarchive | `thread:archive` (+`--unarchive`) | shipped |
| lock/unlock | `thread:lock` (+`--unlock`) | shipped |
| add/remove member | `thread:add-member`, `thread:remove-member` | shipped |
| pin / unpin (forum post sticky) | `thread:pin`, `thread:unpin` | shipped |
| list | `thread:list` (active by default, `--archived` for archived) | shipped |
| ticket-domain wrapper (private thread + invite user + greeting) | `ticket:open` | shipped |
| ticket-domain wrapper (post reason + lock + archive) | `ticket:close` | shipped |

### roles
| surface | verbs | status |
|---|---|---|
| list | `role:list` | shipped |
| create | `role:create` (name, color, perms by name, hoist, mentionable, icon) | open |
| edit | `role:edit` | open |
| delete | `role:delete` | open |
| reorder positions | `role:reorder` | open |
| assign / unassign to member | `role:assign`, `role:unassign` | open |
| bulk-assign | `role:bulk-assign` | open |
| icon image / unicode emoji | `role:edit --icon / --emoji` | open |

caveat: bot can only manage roles positioned strictly below its own highest role. for setup work, hoist the bridge bot's role near the top.

### members
| surface | verbs | status |
|---|---|---|
| list / search | `member:list`, `member:search` | open |
| edit (nick, roles, voice channel, mute, deafen) | `member:edit` | open |
| timeout (communication_disabled_until, 1s–28d) | `member:timeout`, `member:timeout-clear` | open |
| kick | `member:kick` | open |
| ban / unban | `member:ban`, `member:unban` | open |
| bulk-ban (up to 200/call) | `member:bulk-ban` | open |
| dm | `member:dm` | open — gated by recipient's privacy setting |

### messages
| surface | verbs | status |
|---|---|---|
| send (text / embeds / attachments / components / polls / stickers) | `message:send` | shipped — `--attach <comma-list>` for local file uploads (any path; multiple files comma-separated) |
| edit | `message:edit` | shipped |
| delete | `message:delete` | shipped |
| fetch bulk | `message:list` | shipped — `--channel`, `--limit` (max 100/call), `--before` / `--after` / `--around` for pagination |
| fetch single | `message:get` | open |
| reply to | `message:reply` | open |
| pin / unpin | `message:pin`, `message:unpin` | shipped |
| crosspost (announcement) | `message:crosspost` | open |
| forward | `message:forward` | open |
| bulk-purge (≤100/call, <14d old) | `message:purge` | shipped — inverse = null (irreversible) |
| reactions add/remove/clear | `message:react`, `message:unreact`, `message:reactions clear` | open |

### webhooks
| surface | verbs | status |
|---|---|---|
| create per-channel | `webhook:create` | shipped |
| list | `webhook:list` | open |
| delete | `webhook:delete` | shipped |
| edit (name, avatar, channel — preserves url) | `webhook:edit` | shipped |
| send-via-webhook (custom username + avatar) | `webhook:send` | open |
| follow-webhook (announcement subscriptions) | `webhook:follow` | open |

### invites
| surface | verbs | status |
|---|---|---|
| create | `invite:create` (max-age, max-uses, temporary, unique) | open |
| list (with use counts + creator) | `invite:list` | open |
| delete | `invite:delete` | open |

### emojis + stickers + soundboard
| surface | verbs | status |
|---|---|---|
| emoji create/edit/delete | `emoji:create`, `emoji:edit`, `emoji:delete` | open |
| sticker create/edit/delete | `sticker:create`, `sticker:edit`, `sticker:delete` | open |
| soundboard sound create/delete/list | `sound:create`, `sound:delete`, `sound:list` | open |

### scheduled events
| surface | verbs | status |
|---|---|---|
| create (voice/stage/external) | `event:create` | open |
| edit | `event:edit` | open |
| delete | `event:delete` | open — inverse possible if we cache full event |
| list | `event:list` | open |
| attendee list | `event:attendees` | open |

### auto-moderation rules
| surface | verbs | status |
|---|---|---|
| create (keyword/spam/mention-spam/harmful-link/regex) | `automod:create` | open |
| edit | `automod:edit` | open |
| delete | `automod:delete` | open |
| list | `automod:list` | open |

### bans + audit log
| surface | verbs | status |
|---|---|---|
| list bans (paginated) | `ban:list` | open |
| audit log read (filter by action/user/target) | `audit:read` | open |

### integrations
| surface | verbs | status |
|---|---|---|
| list | `integration:list` | open |
| delete | `integration:delete` | open |

### voice states
| surface | verbs | status |
|---|---|---|
| disconnect from voice | `voice:disconnect` | open |
| move between channels | `voice:move` | open |
| bot self stage-speaker | `voice:speak` | open |

### slash commands (application commands)
| surface | verbs | status |
|---|---|---|
| register/update guild commands | `slash:set` | open — bot defines schemas |
| register/update global commands | `slash:set-global` | open |
| delete | `slash:delete` | open |

interaction *handling* is bot-runtime work, NOT this CLI's scope.

### stage instances + polls
| surface | verbs | status |
|---|---|---|
| stage start/end | `stage:start`, `stage:end` | open |
| poll create (via message:send) | `message:send --poll ...` | open |
| poll end early | `poll:end` | open |
| poll voter list | `poll:voters` | open |

### journal / observability
| surface | verbs | status |
|---|---|---|
| undo last mutation | `undo` | shipped |
| list journal | `journal:list` | open |
| replay journal entry | `journal:replay <ts>` | open |
| prune journal | `journal:prune --before <ts>` | open |

### preset / patch / snapshot
| surface | verbs | status |
|---|---|---|
| whole-state convergence apply | `apply` | shipped — refuses `mode: "preset"` configs |
| validated delta apply (creates + updates only, no orphan-delete) | `patch` | shipped — requires `mode: "patch"`; refs must resolve via `.csd-refs.json` or be marked `_new: true` |
| preset swap (renames preserve ids; orphan-delete per `policy`) | `preset:swap` | shipped — requires `mode: "preset"` + `--allowDestructive` flag |
| live state → preset JSON | `state:snapshot` | shipped — `--out <path>`; `--portable` to omit ids |
| dump persisted ref→id map | `state:dump` | shipped — reads `.csd-refs.json`; `--config <path>` annotates with `_external` markers |
| forensic full-state extract (every channel, role, thread, perm, webhook, invite, emoji, automod rule, etc.) | `state:extract` | shipped — `--out <path>`, `--sections all` for heavy sections (bans/audit/members), `--unmask` to include webhook URLs/tokens |
| audit guild for perm gaps, stale state, slug collisions, missing topics, automod coverage | `audit:run` | shipped — smart detectors (server-name owner exemption, bot-meta exemption, kind-scoped slug check, intentional-divergence config flag, bot-hierarchy via `--botRoleName`). `--post` to send branded embed; `--out` to write JSON. |
| self-contained HTML inspector page (journal + refs, opens in browser) | `inspector:snapshot` | shipped — `--out <path>`, `--limit <N>` for journal entries, `--skipLive` for offline-safe (no guild-name fetch). One-shot snapshot; re-run to refresh. |
| live HTTP inspector server with SSE realtime updates as journal/refs change | `inspector:serve` (also via `csd-inspect` top-level bin) | shipped — `--port <N>` (default 7400), `--host <h>` (default 127.0.0.1 loopback-only), `--guilds <comma-list>` (default: auto-discover from cwd state files + current bridge guild), `--limit <N>`, `--skipLive`. Loopback-only by default for security. Idempotent shutdown via SIGINT/SIGTERM with 5s timeout fallback. Polls journal+refs files every 1s; pushes deltas as SSE `update` events. |

### branding
| surface | source | status |
|---|---|---|
| brand config (colors per tone, footer, author, thumbnail) | top-level `brand` field in `discord-server.json` or standalone `brand.json` | shipped — loaded at bridge construction; `auditPost` auto-applies via `brandPayload(embed, brand, tone)`. Tones: `default` / `info` / `success` / `warning` / `error`. User-authored `messages[].embed` content is NOT branded (only system audit posts are). |

---

## conventions locked in (do not break)

- **dry-run by default for mutators**. every `meta.destructive=true` verb computes `plan()` before `apply()`. dispatcher emits the plan in dry mode; `--apply` commits.
- **journal stores inverse, undo dispatches it**. every applied mutation appends to `mutations.jsonl` with an inverse op when reversible (`null` when not). `csd undo` walks the journal bottom-up and runs the inverse via the registry. no separate undo logic per verb.
- **audit is best-effort**. `auditPost()` never throws, never blocks the operation. failure is recorded in the result's `audit` field.
- **permissions by name, never bitfield in API**. verbs accept `--perms ManageMessages,SendMessages`. `encodePermissions()` does the conversion. raw bitfield strings still work for backwards-data compatibility (eg reading existing discord state), but new verb flags name perms.
- **singular nouns in verb names**. `channel:list`, NOT `channels:list`. `role:create`, NOT `roles:create`.
- **library throws, CLI catches**. nothing in `src/bridge/` or `src/commands/` calls `process.exit`. dispatcher catches and maps to exit codes.
- **no aliases for renamed verbs**. workspace no-legacy rule applies. rename + update callsites atomically.
- **one verb per file**, named `<noun>-<verb>.mjs` under `src/commands/`.
- **register at `_registry.mjs`**. dispatcher reads from there. library exports go in `src/commands/index.mjs`.

---

## gotchas

- **community-server features** (welcome screen, onboarding, discovery splash, raid-alert channel, text↔announcement conversion, channel-following) require the server to have "Community" enabled in Server Settings.
- **boost-gated surfaces**: invite splash needs boost lvl 1, banner needs lvl 2, vanity URL needs lvl 3.
- **role hierarchy**: bot manages only roles strictly below its own highest role. position the bridge bot's role high before topology work, then lower it after.
- **owner-only actions the bot literally cannot do**: transfer ownership to itself, delete the server, enable Community/Discovery, change MFA requirement. these will throw `DiscordAPIError[50013]` "Missing Permissions" even with Administrator.
- **rate limits**: ~50 req/sec global, plus per-route. for batch ops the verb's `apply()` should throttle internally (`discord.js` queues automatically but very-large batches can still bucket-overflow).
- **irreversible ops**: `message:purge`, `member:ban` with message-delete, `event:delete`, hard channel delete (cache pre-state if you want to attempt restore). set `inverse: null` in `apply()` return — journal still records what happened, undo skips it.
- **intents required**: bridge default intents are `Guilds, GuildMembers, GuildMessages, MessageContent`. members + message-content are PRIVILEGED — toggle them on in the discord dev portal Bot tab. without `GuildMembers`, `member:*` verbs see only the bot itself.
- **partials**: bridge does NOT enable partial structures. `messageReactionAdd` events on uncached messages would arrive as partials — not relevant for the CLI shape but matters if anyone embeds bridge in a long-running listener.
- **windows path quirks**: `appendFileSync` in `mutation-journal.mjs` writes `\n` line endings. journal files written on windows are parseable on linux/mac and vice versa.

---

## example usages

### read-only inspection
```
csd guild:info --pretty
csd channel:list --pretty
csd role:list --decoded --pretty           # decoded → permissions as named array
```

### dry-run a mutator (when verbs ship)
```
csd channel:create --name general --type text                 # dry, prints plan
csd channel:create --name general --type text --apply         # commits, journals, audits
```

### undo last applied mutation
```
csd undo                # dry-run: shows what would be undone
csd undo --apply        # apply the undo, journaled as verb=undo
```

### library composition (flowbuilder step)
```js
import { createBridge, commands } from "claude-discord-bridge";

const bridge = createBridge({ botToken, guildId, auditChannelId });
try {
    const newChannel = await commands.channelCreate({ bridge, flags: { name, type: "text", category } });
    // ... downstream steps consume newChannel.id
} catch (err) {
    // rollback path:
    await commands.undoApply({ bridge, plan: await commands.undoPlan({ bridge }) });
} finally {
    await bridge.close();
}
```

### permissions by name
```js
import { encodePermissions, decodePermissions, listPermissionNames } from "claude-discord-bridge";

const bits = encodePermissions("ManageMessages,KickMembers,BanMembers");  // → BigInt
const names = decodePermissions(bits);                                    // → string[]
const valid = listPermissionNames();                                      // → all valid names
```

### programmatic surface discovery
```bash
csd --json-tree --pretty > tool-tree.json
# every verb's name, summary, flags, examples, destructive flag — for codegen / LLM context.
```

---

## verification

- `node ./bin/csd.mjs --help` → renders global help, exits 0
- `node ./bin/csd.mjs --json-tree --pretty` → emits full grammar
- `node ./bin/csd.mjs guild:info --pretty` → connects, fetches guild, emits json (requires `.env`)
- `node ./examples/smoke-library.mjs` → exercises library mode end-to-end (requires `.env`)
- after any verb addition: per-verb `--help` renders, dry-run emits a plan, `--apply` journals, `csd undo --apply` reverses (if inverse defined)

---

## meta

- **source canonical**: code in `src/` and `bin/` wins on any disagreement with this doc.
- **list-of-truth**: `src/commands/_registry.mjs` is the only authoritative list of what verbs exist. this doc's "discord api surface" table marks **shipped** vs **open** but the registry is the truth on shipped.
- **on disagreement**: fix this doc.
- **history**: structural changes append to `CHANGELOG.md` (sibling of this file). this doc stays present-tense, final-state only.
- **no second form**: a replaced verb, flag or module leaves with the change that replaces it. the package keeps no legacy path, no fallback and no alias.
