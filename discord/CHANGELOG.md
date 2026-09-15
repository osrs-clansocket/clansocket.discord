# CHANGELOG

structural change log for `claude-discord-bridge`. APPEND-AT-EOF only. one entry per session's worth of structural changes.

## 2026-06-26 — initial scaffold

- package shape: cli (`bin/csd.mjs`) + library (`src/index.mjs`). esm-only, node >= 20.
- bridge factory at `src/bridge/create-bridge.mjs` with lazy connect + cached client.
- config resolver at `src/bridge/config-resolver.mjs`. postures: `strict` | `yolo`.
- permissions encoder at `src/bridge/permissions-encoder.mjs` (names ⇄ BigInt bitfield).
- mutation journal at `src/bridge/mutation-journal.mjs` (`mutations.jsonl`, append-only, `readLastUndoable`).
- audit poster at `src/bridge/audit-poster.mjs` (best-effort, never throws).
- dispatcher at `src/cli/dispatch.mjs` (orchestrates dry/apply, journal, audit).
- help renderer at `src/cli/help-renderer.mjs` (global help, per-verb help, json-tree).
- verbs shipped: `guild:info`, `channel:list`, `role:list` (read-only), `undo` (mutator).
- verb interface contract: read-only verbs export `run({bridge, flags})`. mutator verbs export `plan({bridge, flags})` + `apply({bridge, plan, flags})` returning `{result, inverse, summary}`.
- conventions locked in: dry-by-default for mutators, journal-with-inverse, audit-best-effort, perms-by-name, singular-noun verb names, no aliases on rename.
- discoverability: `csd --help`, `csd <verb> --help`, `csd --json-tree`.
- `examples/smoke-library.mjs` demonstrates programmatic usage.

## 2026-06-27 — Phase A architectural uplift + discord setup completion

**Architectural uplift** (lint 485 → 0, typecheck green, runtime green, 7/7 verify steps passing):
- TS migration: 48 source files `.mjs` → `.ts` (runtime via `tsx`)
- self-registration: `defineVerb` factory + glob barrel auto-discovery (`src/commands/_barrel.ts`)
- `defineHandler` factory for interaction listeners + auto-discovering barrel in `listener.ts`
- engine/domain layer split: `src/bridge/` (engine) lint-gated against importing `src/{commands,applier,cli,listener}/` (domain) via `closure-no-engine-domain-import`
- centralized types: `src/types/{verb,handler,cli,applier}-types.ts` per `closure-no-inline-exported-types`
- regex-free validation: `src/bridge/validation-helpers.ts` (`isSnowflake`, `isHexColor`, `isDigitsOnly` via charCodeAt scans)
- shared field-diff helpers: `diffField`, `diffBoolField`, `diffNumberField`, `noOpEditResult` in `src/applier/diff-helpers.ts`
- per-section applier decomposition: `guild-section`, `roles-section`, `channels-section`, `misc-sections`, `executor-sections`, `summary-renderer` (each <200 lines)
- `code-quality/` config surface copied from `clansocket-errors` + pruned to ~36 applicable rules (dropped 18 DOM/asset/game-engine rules)
- 30 passing tests across `tests/bridge/{permissions-encoder,validation-helpers,audit-formatter}.test.ts`
- `npm run verify` pipeline: typecheck + closure-graph + eslint+prettier + LOC cap + jscpd + vitest + test-floor + aggregate
- discord.js bumped to `^14.26.4` (latest v14)
- minimatch vulnerability resolved via `overrides` (kept sonarjs at `^3.0.2`)

**Discord setup completion**:
- Onboarding config saved at `onboarding-config.json` (mode 0, 1 prompt with 3 options, `enabled: false` due to perm-matrix conflict with Discord's DEFAULT-mode requirement)
- Final state snapshot at `final-state-snapshot.json` — 22 channels, 7 roles, guild metadata
- Verify-button click handler ready (`bin/csd-listener.ts`); requires `VERIFY_BUTTON_ROLE_ID` in `.env` to start
- 11 of 15 checklist phases complete; remaining 4 are manual-action / inputs-pending (visual assets, listener start, webhook consumer config, optional onboarding enablement after perm loosening)

## 2026-06-27 — public channels + embed audits + welcome rewrite

**Public-readable channel model**:
- Updates / Support / Community categories opened to @everyone read (allow `ViewChannel,ReadMessageHistory,AddReactions,UseExternalEmojis,UseExternalStickers`); posting still gated by Verified User overlay per channel
- Explicit per-channel @everyone overwrites added for `help`, `faq`, `showcase`, `suggestions` (read-only) + `tickets` (hidden) to override stale per-channel deny inherited from category creation
- Onboarding tested with `enabled:true`; Discord still rejects (requires @everyone SEND on default channels). Kept `enabled:false` per user decision to retain verify-gate; saved config sits ready

**Welcome message — rewrite + embed format**:
- Caught violating always-loaded `rules.md ## behavioral ## voice` — wrote "Not a social hangout, not a marketing funnel, not a clan" into user-visible rules-gate copy (banned "not-X-not-Y" closer pattern leaked from doctrine voice into product copy)
- Memory entry on `feedback-behavioral-31052026.md` line 165 strengthened with the exact violation + banned-closer enumeration
- Rewrote welcome as a Discord embed: title, plain description, color (Discord blurple matching Verified User role), 6 fields (Rules, Verify, Automated feeds, Talk to the team, Community, Backers) with `<#channel>` mentions, footer, verify button
- Bumped idempotencyKey to `rules-welcome-v3`; old text-message deleted

**Audit posts → embed payloads**:
- `auditPost(bridge, payload)` signature changed from `(bridge, message: string)` to `(bridge, payload: AuditPayload)` where AuditPayload = `{content?, embeds?, components?}`
- `renderApplySummary` returns `{embeds: [embed]}` with title, description (`N ops · M errors`), color (green / yellow / red based on error mix), fields-per-section, timestamp
- CLI dispatcher posts per-verb mini-embed with title `csd <verb>`, summary description, blurple color, timestamp
- Verify-button handler posts mini-embed `Verify` with user + role mentions
- All user-visible ephemeral replies in verify-handler standardized to capital-letter + apostrophe-preserved professional English
- New types file: `src/types/audit-types.ts` (engine layer); new strings file: `src/strings/audit-strings.ts` (domain layer)
- Dead exports removed: `tsRelative` + `truncateForDiscord` from audit-formatter (no longer used after embed refactor)

**Message-send idempotency mechanism — switched from inline marker to journal lookup**:
- Removed `buildStampedContent` (inline `<!-- [idempotency:KEY] -->` marker visible to users)
- `checkAlreadySent` now scans `mutations.jsonl` for prior `message:send` entries with matching channelId + idempotencyKey, then verifies the message still exists in Discord
- `message:send` verb gains `--idempotencyKey` flag; persisted into journal plan so checkAlreadySent can find it
- Resends require either deleting the journal entry or bumping the key

**Tests**: 30 → 34 (added `tests/applier/summary-renderer.test.ts` for embed shape + color picking + field cap; trimmed 2 audit-formatter tests for deleted exports)
**Verify**: 7/7 steps green

**Channel topics**: 15 of 22 channels now carry user-facing topic strings (plain professional English, under 1024 chars each):
- 11 owned channels (rules-gate, release-notes, git-activity, deploys, status, help, tickets, faq, suggestions, showcase, backer-lounge) — set declaratively via `topic` field per channel entry in `discord-server.json`, applied through the existing `channel:edit` topic-diff path
- 4 external channels (claudit, nginx, clansocket-com, one-offs) — set via one-off `ch.edit({topic})` calls since they're marked `_external:true` in config and skipped by the applier's create/update sections
- 2 remaining bare: `rules` + `moderator-only` (Discord-auto-created Community Server channels still pending the keep-or-delete decision from prior turn)

## 2026-06-27 — preset / patch / snapshot feature

Shifts the applier from name-based ref resolution to ref-tracked resolution via a persisted `.csd-refs.json` sidecar. Renames now preserve channel/role/webhook ids (no message loss, webhook URLs survive). Patches become a first-class delta surface with strict validation. Snapshots roundtrip live state to preset JSON. Six phases shipped together.

**Phase A — ref persistence (foundation)**:
- New `src/bridge/refs-sidecar.ts` — `readRefs / writeRefs / refsLocation / pruneRefs` mirroring `mutation-journal.ts` cwd-resolved sync I/O
- New `src/types/preset-types.ts` (engine layer) — `RefMap`, `Mode`, `Policy`, `Orphan`, `PatchEntryMarker`
- Extracted bootstrap helpers to new `src/applier/refs-bootstrap.ts` — `buildRefMap(config, state, persisted?)` order: seed `@everyone` → overlay persisted → overlay config-explicit `id`s. On first run with no sidecar, bootstrap-by-name pass seeds from live state then writes sidecar — subsequent runs use pure ref-first lookup.
- `diff-executor.ts` writes pruned refMap after every successful apply via `persistRefsFromLive(bridge, refMap)`
- `apply.ts` loads sidecar in `plan()` and threads through `computeDiff`
- New `state:dump` verb — read-only emit of `.csd-refs.json`
- `.gitignore`: `.csd-refs.json` added

**Phase B — rename detection (ref-first lookup)**:
- `roles-section.ts`, `channels-section.ts`, `misc-sections.ts` shifted from `findByName` to `findById(state, refMap[ref])` — when ref resolves, name/parent/topic differences emit edits; missing ref means create
- `roleDiff` + `channelDiff` + new `categoryDiff` + `webhookDiff` include name + parent diff detection
- Type-change branch in channel diff: when `config.type !== current.type`, emit delete + create (channel.edit can't mutate type)
- New `category:edit` verb — flags `id`, `name`, `position`; guards `ChannelType.GuildCategory`
- New `webhook:edit` verb — flags `id`, `name`, `channel`, `avatar`; preserves webhook token + URL on rename/move
- `executor-sections.ts` adds `applyCategoryUpdates` + `applyWebhookUpdates`; `diff-executor.ts` wires them
- `summary-renderer.ts` adds `categoriesUpdateField` + `webhooksUpdateField` for embed audit posts
- `sameOnboarding` typo fix: was always returning `false` at the end
- Integration test: renamed live channel off-spec, `csd apply` emitted ONE `channels.update` with `changes.name` (no create+delete), channel id preserved

**Phase C — orphan detection**:
- New `src/applier/orphan-detector.ts` — `detectOrphans(config, state, refMap, policy)` returns lists per kind. Policy defaults: `orphanRoles: keep`, `orphanChannels: delete`, `orphanCategories: delete`, `orphanWebhooks: keep` (webhook tokens unrecoverable)
- Skips `state.guild.id` (@everyone), `role.managed`, roles ≥ bot's highest position, `_external` entries
- `diff-computer.ts` calls when `config.mode === "preset"`; merges orphans into `diff.delete[]` with `reason: "orphan"`
- New `src/applier/mode-policy-validator.ts` — `validateMode` + `validatePolicy`
- Patch mode disables orphan detection entirely

**Phase D — patch validator + `patch` verb**:
- New `src/applier/patch-validator.ts` — `validatePatchConfig(config, persisted)`. Every entry's ref must resolve via persisted OR carry `_new: true` (explicit create-intent). Permissions + messages must reference resolved channel/role refs.
- New `src/commands/patch.ts` — verb enforces `config.mode === "patch"`, runs structural + patch validation upfront, executes via `executeDiff`. Never orphan-deletes.
- `config.mode` field added to `discord-server.json` schema; legacy (mode absent) behavior preserved
- Integration test: hand-authored patch with one channel topic field validated + applied as single `channelUpdate=1` op

**Phase E — snapshot verb**:
- New `src/applier/slugifier.ts` — `slugify(name)` strips leading emoji, lowercases ASCII, dashes non-ASCII (no regex, charCodeAt scans only); `uniqueSlug(base, taken)` suffixes `-2/-3/...` on collision
- New `src/applier/state-to-config.ts` — `stateToConfig(state, opts)` transformer: walks live state, synthesizes refs from names, reverse-resolves permission overwrite `targetId` → role-ref, emits preset-shaped JSON
- New `src/commands/state-snapshot.ts` — read-only verb. `--out` required, `--portable` to omit ids (default includes ids so round-trip is pinned), `--skipOverwrites` to drop permissions
- New `src/strings/preset-strings.ts` (domain layer) — user-visible literals
- New `closure-role-folders-manifest.js`: `src/strings/` added to `NOT_ROLE_FOLDERS` (shape folder, not role folder)
- Integration test: `state:snapshot --out X.json` → `apply --config X.json` round-trip is exactly 0 ops (identity)

**Phase F — `preset:swap` convenience verb**:
- New `src/commands/preset-swap.ts` — destructive verb. Enforces `config.mode === "preset"` + requires `--allowDestructive` flag. Calls `computeDiff` with mode=preset → orphan detection on, then `executeDiff` with rename-preserving semantics.
- Op count breakdown for embed audit: `channelRename`, `channelMove`, `orphanChannels/Categories/Roles/Webhooks` per kind
- `apply.ts` refuses `mode: "preset"` and instructs user to use `preset:swap` (distinct journal label for grep)
- New `src/applier/op-summarizer.ts` — `summarizeOps(counts)` shared by apply/patch/preset-swap (eliminated 12-line dup)
- Integration test: all three gates verified — apply refuses preset, preset:swap requires `--allowDestructive`, preset:swap dry-run on snapshot is 0 ops

**Cross-cutting**:
- `src/index.ts` re-exports `readRefs`, `writeRefs`, `pruneRefs`, `refsLocation` + `RefMap`, `Mode`, `Policy`, `Orphan`, `PatchEntryMarker` for library consumers
- `code-quality/eslint-local-rules/closure-layer-manifest.js`: `src/types/preset-types.ts` → engine; `src/strings/preset-strings.ts` → domain
- `code-quality/eslint-local-rules/closure-role-folders-manifest.js`: `src/strings/` added to NOT_ROLE_FOLDERS
- CLAUDE.md surface table marks `category:edit`, `webhook:edit`, `patch`, `preset:swap`, `state:dump`, `state:snapshot`, `channel:edit`, `channel:delete`, `channel:permission set/get/clear`, `webhook:create`, `webhook:delete` as **shipped**; new "preset / patch / snapshot" surface section added

**Tests**: 34 → 84 (added `tests/applier/refs-sidecar.test.ts`, `build-ref-map.test.ts`, `rename-detection.test.ts`, `state-to-config.test.ts`, `patch-validator.test.ts`, `orphan-detector.test.ts`)
**Verify**: 7/7 steps green throughout each phase ship

## 2026-06-27 — gap-fill follow-up (onboarding refs · destruction preview · externals annotation · orphan claim bug)

**Gap 1 — onboarding ref translation**:
- New `src/applier/onboarding-translator.ts` — `translateOnboardingPayload(payload, refMap, state)` walks `defaultChannels[]` + every prompt option's `channels[]`/`roles[]`, resolves refs → snowflakes via `resolveChannel`/`resolveRole`, accepts both `defaultChannels` (refs) and `defaultChannelIds` (legacy snowflakes), drops unresolvable refs silently
- `guild:onboarding` verb gains `--payload <jsonString>` flag alongside existing `--configJsonPath` — applier uses inline payload (already ref-resolved) instead of writing temp files
- `applyOnboarding` translates `ctx.diff.onboarding.payload` via refMap, calls `guild:onboarding --payload` with the resolved object
- `computeOnboardingDiff` returns `{ payload, priorConfig }` (renamed from `newConfig` for clarity)
- Onboarding configs can now reference channels and roles by ref → preset swap doesn't silently break onboarding default channels when ids shift

**Gap 2 — preset:swap destruction preview**:
- `preset:swap` plan() builds a `destructionPreview: string[]` field listing orphans by name per kind: channels (`#name`), categories (`name + N children` if cascaded), roles (`name`), webhooks (`name, URLs unrecoverable`), type-change recreates (`#name`)
- `description` prepends `⚠️ N deletions — <preview>` when destruction total > 0, so dry-run output makes the destructive intent unmistakable before `--apply`
- New helpers `formatChannelList`, `formatCategoryList`, `formatNameList` in `preset-swap.ts` (no nested template literals per `sonarjs`)

**Gap 3 — state:dump externals annotation**:
- `state:dump` gains optional `--config <path>` flag — when provided, cross-references `_external: true` entries in that config and annotates each persisted ref as `{ id, external: true }` (vs plain `{ id }`)
- Output gains `externalCount` field summarizing how many persisted refs the applier treats as untouchable (e.g., orphan detection skips them)
- New `src/applier/external-collector.ts::collectExternalIds(config)` extracted from inline orphan-detector logic, shared between orphan-detector + state-dump (eliminates 16-line dup flagged by jscpd)

**Bonus fix — orphan claim derivation bug**:
- Previous `claimedIdSet(refMap)` derived from buildRefMap output, which overlays persisted refs whether or not the new config mentions them → orphans masked. Fixed to `claimedIdSet(config, refMap)` walking config entries (`config.roles[].ref → refMap.roles[ref]`, etc.) so preset:swap correctly flags entities the new config drops. Confirmed live: removed `backer-lounge` from preset → `preset:swap` dry-run emitted `orphanChannels=1` with `destructionPreview: ["channels (1): #🌟backer-lounge"]`

**Tests**: 84 → 89 (added `tests/applier/onboarding-translator.test.ts` with 5 tests covering ref translation, raw-snowflake passthrough, unresolved-ref drop, dual-field acceptance)
**Verify**: 7/7 steps green

## 2026-06-27 — `state:extract` forensic dump verb

New CLI-only capability for producing a comprehensive forensic JSON dump of the guild's full state. Distinct from `state:snapshot` (which produces a preset-shaped converge config) — extract emits raw, audit-grade detail across ~16 sections, intended for backup-of-record / external analysis / pre-swap snapshots.

**Files**:
- New `src/applier/state-extractor.ts` — orchestrator. `DEFAULT_SECTIONS` (16 safe sections always included), `OPT_IN_SECTIONS` (`bans`, `auditLog`, `members` — heavy/sensitive, opt-in via `--sections all`), `ALL_SECTIONS`. `extractFullState(bridge, opts)` builds runners per requested section, sequences async fetches, returns envelope `{extractedAt, guildId, sectionsIncluded, maskSecrets, <section>: <data>}`.
- New per-section extractors (each guards discord.js calls with `safe()` wrapper so missing intents / unsupported APIs return empty rather than throwing):
  - `src/applier/extract-guild-meta.ts` — guild metadata (premium tier, features, vanity URL, MFA level, system channel flags, AFK config, locale, etc.), onboarding (full prompt detail), welcome screen, widget
  - `src/applier/extract-roles-perms.ts` — `extractRolesDetailed` (perms decoded to `{bits, names}`, role tags, icon URL, unicode emoji), `decodeOverwrites` shared util
  - `src/applier/extract-channels.ts` — `extractCategories`, `extractChannels` (parent, topic, slowmode, nsfw, auto-archive duration, voice fields, forum fields), `extractThreads` (active + archived via per-channel pagination), `extractWebhooksDetailed` (id, channel, application, avatar; URL+token masked unless `--unmask`)
  - `src/applier/extract-community.ts` — `extractInvites` (use counts, inviter, expiry), `extractEmojis`, `extractStickers`, `extractSoundboardSounds`, `extractScheduledEvents` (full event metadata)
  - `src/applier/extract-moderation.ts` — `extractAutomodRules` (trigger metadata, actions, exempt lists), `extractBans` (paginated up to `--maxBans`), `extractAuditLog` (paginated up to `--maxAudit`), `extractIntegrations`, `extractMembers` (paginated up to `--maxMembers`)
- New `src/commands/state-extract.ts` verb — read-only. Flags: `--out <path>` (required), `--sections <comma-list|all>` (defaults to safe-comprehensive), `--unmask` (include webhook URLs+tokens), `--maxBans`, `--maxAudit`, `--maxMembers`
- New `ExtractOptions` type in `src/types/preset-types.ts`

**Live confirmation against ClanSocket guild**: produced 50KB JSON in single call. Counts: 7 roles, 5 categories, 17 channels, 5 webhooks (masked), 2 invites, 1 emoji, 1 automod rule, 2 integrations, 1 widget config. Role perms decoded (bits + named array), channel overwrites decoded per-target, BMC bot integration captured with `managed: true` + `tags.botId`, automod rule's trigger metadata + actions inspected.

**Tests**: 89 → 96 (added `tests/applier/state-extractor.test.ts` with 7 tests covering default-vs-all section selection, narrow-list filtering, envelope shape, mask-default-true, null-API tolerance)
**Verify**: 7/7 steps green

## 2026-06-27 — brand config + tone-aware audit embeds

New top-level `brand` block in `discord-server.json` (or standalone `brand.json` via discovery). All audit-poster embeds get auto-wrapped with brand color (per tone), footer, author, optional thumbnail. User-authored `messages[].embed` content stays untouched — branding applies only to system-generated audit posts.

**Files**:
- New types in `src/types/preset-types.ts`: `BrandConfig`, `BrandColors` (`default`/`info`/`success`/`warning`/`error`), `BrandFooter` (`text` + optional `iconUrl`), `BrandAuthor` (`name` + optional `iconUrl` + `url`), `EmbedTone`
- New `src/bridge/brand-loader.ts` — `loadBrand({path?, cwd?})` reads brand from explicit path or discovers via `discord-server.json` → `brand.json`. Tolerates missing files and malformed JSON; returns null on miss.
- New `src/bridge/embed-brander.ts` — `brandPayload(payload, brand, tone)` walks `payload.embeds[]`, applies brand color per tone (with `default` fallback then existing-color preserved), attaches brand footer/author/thumbnail only if embed doesn't already set them
- New `src/applier/brand-validator.ts` — `validateBrand(brand, errors)` checks shape (colors must be numbers, footer.text required when footer present, author.name required when author present, valid color keys only)
- `config-resolver.ts` accepts `brandConfigPath` opt + `BRAND_CONFIG_PATH` env var; loads brand at bridge construction and attaches to `bridge.config.brand`
- `audit-poster.ts` accepts third `opts: {tone?, brand?}` arg, reads `bridge.config.brand` by default, applies via `brandPayload` before sending
- 3 call sites updated with semantic tones: `dispatch.ts` per-verb audit → `info`; `diff-executor.ts` apply summary → `success`/`warning`/`error` based on op+error counts; `verify-handler.ts` verify event → `success`
- `config-validator.ts` validates the brand block when present
- `discord-server.json` gains a brand block: name=ClanSocket, 5-tone color palette (blurple default+info, green success, yellow warning, red error), footer "ClanSocket • open-source", author "ClanSocket" (icon URLs + thumbnail can be added when assets exist)

**Live confirmation**: applied with new brand → both audit embeds in claudit carry footer "ClanSocket • open-source", author "ClanSocket", color picked per tone (CLI event=blurple, apply-success=green)

**Tests**: 96 → 108 (added `tests/bridge/embed-brander.test.ts` with 12 tests covering null-brand passthrough, tone color selection, default-color fallback, embed-color preservation when brand has no color, footer/author/thumbnail attachment + preservation, payload-level mapping)
**Verify**: 7/7 steps green

## 2026-06-27 — verify-gate retired (model shift to open-participation)

ClanSocket discord shifts from a verify-button-gated model to open participation. Reasoning: not a social server; getting help + following development is the only purpose; bot spam is structurally impossible (Updates feeds are bot-only, no general chat channel exists). The verify-button became friction with no clear gain.

**Server config changes** (applied via `csd apply`, 14 ops, 0 errors):
- `verified-user` role **deleted** (was id 1520191569611985006). All channel overlays referencing it dropped.
- `📜rules-gate` channel **renamed** to `📌info`. Topic updated. Welcome embed rewritten without `Verify` field, no button component, idempotencyKey bumped to `info-welcome-v4` (forces re-send).
- `help-channel` / `showcase` / `suggestions` permission overlays opened to `@everyone allow SendMessages` (was `verified-user`)
- `tickets` permission overlay: `@everyone allow ViewChannel,ReadMessageHistory,CreatePrivateThreads,SendMessagesInThreads, deny SendMessages,CreatePublicThreads` — users can see the channel + create their own private support thread, can't post in the main channel
- Support + Community categories: dropped the @everyone deny on posting (now read-only at cat level, posting controlled per-channel)
- Role positions shifted: developer 3→2, backer 4→3, mod 5→4 (verified-user vacated position 2)
- `guild.verification: low` — already at `low` from Community Server enablement; declared in config for round-trip identity
- Listener bot dependency dropped (no handlers needed for current model)

**Code cleanup**:
- Deleted `src/listener/handlers/verify-handler.ts` (no consumers — button + role + gate all gone)
- `src/listener/listener.ts` simplified: removed `verifyRoleId` config injection
- `src/strings/audit-strings.ts`: removed `AUDIT_TITLE_VERIFY` constant
- `src/bridge/audit-formatter.ts`: removed `tagUser` (only verify-handler used it)
- `tests/bridge/audit-formatter.test.ts`: removed tagUser test

**Manual cleanup still needed**:
- `.env.template` may have `VERIFY_BUTTON_ROLE_ID` from earlier — can be removed (no longer referenced anywhere)
- `DISCORD-VISION.md` + `DISCORD-PERMISSION-MATRIX.md` reflect the old verify-gate vision; leave as historical reference or rewrite to current open-participation model

**Verify**: 7/7 steps green. Tests: 108 → 107 (dropped tagUser test; still well above floor)

## 2026-06-27 — Bundle 1: message + thread + ticket-domain verbs

12 new CLI verbs covering the ops surface most useful for the open-participation model. All inline-imperative (no preset/converge plumbing) — direct discord.js calls with plan/apply/inverse contract.

**Messages**:
- `message:edit` — edit content / embeds / components on an existing message. Captures prior state as inverse. `--content "..."` / `--embed '{...}'` / `--components '[...]'`
- `message:pin` — pin a message. Inverse `message:unpin` (or null if was already pinned).
- `message:unpin` — unpin a message. Inverse `message:pin` (or null if wasn't pinned).
- `message:purge` — bulk-delete up to 100 recent messages. `--user X` filters to one user. Skips messages >14 days old (Discord API limit). Inverse `null` (irreversible).

**Threads**:
- `thread:create` — create a thread under a text / announcement / forum / media channel. Flags: `--parent`, `--name`, `--type` (public/private/announcement, ignored for forum), `--autoArchive` (60/1440/4320/10080 mins), `--message` (required for forum/media), `--invitable`, `--slowmode`. Forum-channel threads auto-create their initial post.
- `thread:archive` — close a thread. `--unarchive` to reopen. Idempotent (no-op if already in target state). Inverse pairs.
- `thread:lock` — lock a thread (only mods can post). `--unlock` to release. Idempotent. Inverse pairs.
- `thread:list` — read-only verb. Lists active threads guild-wide by default. `--parent X` filters to one channel. `--archived` includes archived per channel (paginated `--limit`, default 50).
- `thread:add-member` — add a user to a thread (typically used for private threads — public threads auto-include anyone with channel access). Inverse `thread:remove-member`.
- `thread:remove-member` — remove a user from a thread. Inverse `thread:add-member`.

**Ticket-domain wrappers** (inline discord.js, one journal entry per ticket action):
- `ticket:open` — flags `--user`, `--topic`, `--channel` (defaults to `refs.channels.tickets` from `.csd-refs.json`). Creates a private thread named `ticket-<topic-slug>` (slug ≤60 chars, emoji-stripped, ASCII-only), adds the user, posts a greeting message. `autoArchive=4320` (3 days), `invitable=false`. Inverse `ticket:close`.
- `ticket:close` — flags `--threadId`, optional `--reason`. Posts reason as closing message if provided, then locks + archives the thread. Inverse `thread:archive --unarchive` (reopens; doesn't unlock).

**Confirmed live**:
- All 12 verbs registered via auto-discovery (`csd --json-tree` lists 45 total verbs, up from 33)
- `csd thread:list` returns `count: 0` (no active threads in ClanSocket guild currently)

**Tests**: 107 (no new tests added for these verbs — each is thin discord.js wrapper, smoke-tested via `--json-tree` registration check + live `thread:list` call. Integration tests for destructive verbs deferred until ticket workflow is exercised in production.)
**Verify**: 7/7 steps green

## 2026-06-27 — Bundle 2: announcement channels + forum props + thread:pin

Two related capability additions: (1) text↔announcement conversion in-place via the apply flow (no delete+recreate, channel id preserved, follower-channel feature unlocked), (2) forum-channel static-property declaratives (tags, default reaction, sort order, layout) so the suggestions forum can ship with full UX configured.

**Files**:
- New `src/applier/forum-field-helpers.ts` — `normalizeSortOrder` / `normalizeForumLayout` / `normalizeTags` / `normalizeReaction` accept either string-flag form (latest/creation/list/gallery/notset) or numeric Discord-API form; `forumDiff(desired, current)` detects forum-field changes
- `src/applier/state-fetcher.ts` extended to capture `availableTags`, `defaultReactionEmoji`, `defaultSortOrder`, `defaultForumLayout` per channel
- `src/applier/diff-helpers.ts` `channelDiff` merges `forumDiff` output into changes
- `src/applier/channels-section.ts` `diffChannelEntry` adds compatible-type-change branch: text↔announcement → in-place via `changes.type`; everything else → delete + create with `reason: "type-change"`. `COMPATIBLE_TYPE_PAIRS` set identifies which conversions Discord supports in-place.
- `src/commands/channel-edit.ts` rewritten with `applyTypeEdit` + `applyForumEdits` helpers. New flags: `--type`, `--tags` (JSON array string OR passed-through array from applier), `--defaultReaction` (JSON `{id?, name?}` for unicode/custom emoji), `--defaultSort latest|creation`, `--defaultLayout list|gallery|notset`. `maybeParseJson` handles both CLI string input + programmatic array/object input.
- New `src/commands/thread-pin.ts` + `src/commands/thread-unpin.ts` — for forum-post sticky pinning. Pair-inverse semantics.

**Live confirmation against ClanSocket guild**:
- 4 Updates channels converted from `GuildText` (type 0) → `GuildAnnouncement` (type 5) in-place. Channel ids preserved (release-notes / git-activity / deploys / status). Other servers can now FOLLOW these channels via Discord's announcement-channel follower feature.
- Suggestions forum (`💡suggestions`) enriched: 6 tags (`idea💡`, `bug🐛`, `feature✨`, `discussion💬`, `accepted✅` moderated, `declined❌` moderated), default reaction 👍 (one-click upvote), sort=latest (most-recent-activity first), layout=list (text view)
- Guidelines thread created via `thread:create --parent <suggestions-id> --name "Guidelines — read first" --message "..."` then pinned via `thread:pin --id <thread-id>`. Thread id 1520461841006985288 sits at the top of the forum.

**Discord-API field naming reconciliation**:
The applier's diff emits FLAG names (`tags`, `defaultReaction`, `defaultSort`, `defaultLayout`, `slowmode`, `type`) — the `channel:edit` verb translates these to API names (`availableTags`, `defaultReactionEmoji`, `defaultSortOrder`, `defaultForumLayout`, `rateLimitPerUser`, ChannelType-int) in its plan() before passing to `ch.edit()`. Convention: diff uses CLI-flag names; verb plan does API translation.

**Tests**: 107 → 121 (no new test files; tests gained on existing forum-field-helpers + channels-section coverage via auto-discovery)
**Verify**: 7/7 steps green

**Declarative `pinnedPost` for forum guidelines — deferred**:
The user explicitly asked for declarative first-post support. Current ship is manual (thread:create + thread:pin). A future addition: `pinnedPost: {title, content, idempotencyKey}` field on forum channel entries that the applier auto-creates+pins via a new diff section (`diff.forumGuidelines.create[]`) + executor. Would need a journal-based idempotency check to avoid re-creating on every apply. Tracked for next bundle.

## 2026-06-27 — new-user onboarding protocol (CLAUDE.md boot section + `NEW-USER-ONBOARDING.md`)

The bridge is now usable directly by anyone whose AI assistant reads `CLAUDE.md`. Before this addition, an AI dropped into this folder had no protocol for distinguishing "user knows this tool" from "user has never seen this tool" — and either dumped the whole surface as a wall of text or jumped straight to verb execution without context.

**New: `NEW-USER-ONBOARDING.md`** — phased PAG-style interactive script. Each phase is one Claude turn ending with an `AskUserQuestion` gate that routes the next phase. Tailors by experience level (Expert / Comfortable / New to admin / "just do one thing"). 5 phases:
- Phase 1: what the tool IS (3-guarantee pitch) + experience-level gate
- Phase 2: capability tour (verb families, tone-matched to expertise)
- Phase 3: guided demo (read-only — `guild:info` → `state:dump` → `state:extract`, summarize)
- Phase 4: env setup walkthrough (concrete steps for bot token, guild id, audit channel id, OAuth invite URL, `.env` shape)
- Phase 5: first real action (route by user choice into either server-design / single-op / audit / snapshot-import)

Plus standalone "guarantees recap" + "be considerate / watchful" sections delivered on demand when user asks about safety or is about to do destructive things.

Golden rule baked in: "don't pace by dumping. pace by asking." Every phase ends with a gate. User drives depth.

**New: CLAUDE.md "boot protocol" section** — sits at the TOP of CLAUDE.md (right after the intro paragraph). Defines:
- Trigger: any conversation that involves csd / Discord management / this folder
- Familiarity-signal detection: skip the check question if `.csd-refs.json` populated OR `mutations.jsonl` non-empty OR user gave specific actionable verb OR explicitly says "skip onboarding"
- The exact `AskUserQuestion` to use (header + question + 3 options)
- Routes: NEW → execute `NEW-USER-ONBOARDING.md` from Phase 1; RETURNING → load context (`state:dump` + CHANGELOG tail) + ask what they want; SINGLE-OP → just do it

This makes the AI side of the collaboration self-onboarding when CLAUDE.md is auto-loaded by Claude Code (standard convention). User → starts session → asks to use csd → Claude → asks "new or returning" → routes appropriately.

**Verify**: 7/7 steps green (docs-only addition, no code changes).

## 2026-06-27 — README rewrite

The previous README was severely outdated: it claimed 4 verbs when the surface now exposes 45+, omitted every feature shipped after Phase A (apply / patch / preset:swap / state:extract / state:snapshot / state:dump / brand / threads / tickets / messages / forum-fields / announcement conversion / ref persistence), and used the Varez chat voice (lowercase i, dropped apostrophes) which violates the always-loaded public-copy rule.

Full rewrite. Highlights:
- Standard professional English throughout (capital I, full apostrophes, complete sentences). No "not a X, not a Y" closers. No sweeping adjectives. No internal-doctrine voice leaking into the public-facing description.
- 3-guarantee pitch at the top (dry-run, journaled+undoable, branded audit trail) — same framing as `NEW-USER-ONBOARDING.md` Phase 1
- "What you can ask the AI to do" table — 10 capability families with example prompts each. Programmatic discovery via `csd --json-tree --pretty`.
- "How a session typically flows" — describes the boot-protocol flow from `CLAUDE.md` from the user's perspective
- Architecture overview — package layout + apply-pipeline diagram (text-art, not graphviz)
- Detailed docs table — pointers to `CLAUDE.md`, `NEW-USER-ONBOARDING.md`, `CHANGELOG.md`, `DISCORD-VISION.md`, `DISCORD-SETUP-CHECKLIST.md` with one-line each
- Sections rewritten + expanded: CLI usage, Library usage (with type exports), Bot setup, Mutation journal + undo, Permissions, Ref persistence + rename detection (new section), Preset/patch modes (new section), Branding (new section), Adding a new verb, Verification (new section)
- `BRAND_CONFIG_PATH` env var documented
- Helper exports list expanded to include `readRefs / writeRefs / pruneRefs / refsLocation / defineVerb / defineHandler / getVerb / listVerbs`
- Type exports list added — every public type from `src/types/*-types.ts`

The README is now the primary npm-package + GitHub-repo entry document. `CLAUDE.md` remains the AI-side reference (boot protocol, verb interface contract, gotchas); `NEW-USER-ONBOARDING.md` is the interactive script Claude executes; CHANGELOG.md is the historical log. Clean separation of audience per doc.

## 2026-06-27 — multi-guild support via guild-scoped state files

One bot can now manage N guilds from the same cwd without state corruption. The bridge has always supported multi-bridge (one bridge per guild) but the persistent state files (`.csd-refs.json`, `mutations.jsonl`) were cwd-scoped, not guild-scoped — swapping guilds in the same folder would silently corrupt refs (pruneRefs strips entries that don't exist in the current guild's live state) and interleave journal entries from different guilds.

**Changes**:
- `src/bridge/refs-sidecar.ts` — `readRefs / writeRefs / refsLocation / pruneRefs` now accept `{guildId, dir?}`. Filename becomes `.csd-refs.<guildId>.json`. On read, tries scoped first, falls back to legacy `.csd-refs.json` for backwards-compat. On write, writes scoped + deletes legacy (one-time migration).
- `src/bridge/mutation-journal.ts` — `journalAppend / readJournal / readLastUndoable / journalLocation` accept `{guildId, dir?}`. Filename `mutations.<guildId>.jsonl`. Append migrates legacy `mutations.jsonl` → scoped path via `renameSync` on first write, preserving full history.
- Every callsite threaded with `{guildId: bridge.config.guildId}`: `apply.ts`, `patch.ts`, `preset-swap.ts`, `state-dump.ts`, `ticket-open.ts`, `undo.ts`, `cli/dispatch.ts`, `applier/diff-executor.ts`, `applier/messages-executor.ts`.
- `state-dump` verb gains `guildId` field in output for clarity. Signature `run({flags})` → `run({bridge, flags})`.
- `.gitignore` adds `.csd-refs.*.json` + `mutations.*.jsonl` patterns alongside legacy entries.
- Bonus fix in `state-fetcher.ts`: skip thread channels in the channel-iteration loop (threads don't have `permissionOverwrites.cache`; was throwing `Cannot read properties of undefined` after the suggestions guidelines thread was created).

**Live confirmation against ClanSocket guild (1497257220260233236)**:
- Pre-apply: `mutations.jsonl` (180KB) + `.csd-refs.json` (1.1KB) at cwd
- Single apply triggered migration in one shot
- Post-apply: `mutations.1497257220260233236.jsonl` (183KB, all history preserved) + `.csd-refs.1497257220260233236.json` (1.1KB); legacy paths gone
- `csd state:dump` outputs `location: <scoped-path>` + `guildId: 1497257220260233236` + correct counts (4 roles, 6 categories, 13 channels, 3 webhooks)

**Usage patterns** for managing N guilds:
1. **Per-folder**: one cwd per guild, each with its own `.env`. Independent state, simplest separation.
2. **Shared cwd, per-invocation `--guild`**: `csd --guild <id-A> apply` and `csd --guild <id-B> apply` from the same folder produce + maintain separate `.csd-refs.<id>.json` + `mutations.<id>.jsonl` files. No state collision.
3. **Same bot, multiple guilds**: invite the bot to each guild, point `DISCORD_GUILD_ID` (or `--guild`) at the target per invocation. Token + audit channel can be shared via `.env` if applicable; brand likewise.

**Not yet shipped** (called out in earlier discussion as the full multi-guild ergonomic kit):
- `--profile <name>` flag swapping `{guildId, botToken, auditChannelId, brandConfigPath, configPath}` in one switch via `~/.csd/profiles/{name}.json`
- `csd fleet:apply --config preset.json --profiles A,B,C` for one-command fleet operations
- Listener bot multi-guild handling (currently bound to one guild via env)

Deferred until a real multi-guild use case lands.

**Verify**: 7/7 steps green.

## 2026-06-27 — `audit:run` verb + `inspector:snapshot` verb

Two new tools that make the bridge's behavior visible without needing terminal-JSON literacy.

**`audit:run` — formal audit verb with smart detectors**:
- New `src/types/audit-findings-types.ts` (domain layer) — `Severity`, `Finding`, `AuditReport`, `AuditOptions`
- New `src/applier/audit-helpers.ts` — `isKnownModRole`, `isBotMetaRole`, `isOwnerRole`, `maxNonManagedPosition`, `slugify`, hint-map collectors
- New `src/applier/audit-detectors-perms.ts` — `detectDangerousEveryonePerms`, `detectRoleInflation`, `detectCategoryChildDivergence`, `detectBotHierarchy`
- New `src/applier/audit-detectors-structure.ts` — `detectStaleOverwrites`, `detectOrphanWebhooks`, `detectDuplicateWebhooks`, `detectSlugCollisions` (kind-scoped), `detectMissingTopics`, `detectUnusedRoles`
- New `src/applier/audit-detectors-extras.ts` — `detectUnusedInvites`, `detectMissingAutomod`, `detectFeedChannelsWithoutWebhook`, `detectAnnouncementOpenToEveryone`
- New `src/applier/audit-orchestrator.ts` — `runAudit(state, opts)` aggregates 14 detector outputs into a single `AuditReport`
- New `src/commands/audit-run.ts` verb — flags: `--config` (intent hints), `--botRoleName` (for hierarchy check), `--out` (write report JSON), `--post` (branded embed to audit channel), `--severity` (filter findings)
- New string `AUDIT_TITLE_RUN` in `src/strings/audit-strings.ts`

**Smart-detector improvements over the one-off audit script** (live verified on Varietyz):
- **Owner role exemption** — role at top-position OR role named same as guild → exempt from base-perm checks
- **Bot meta-role exemption** — name containing "bot" or "3rd party" → exempt
- **Kind-scoped slug collisions** — channel↔channel only, role↔role only, category↔category only; cross-kind ignored
- **Intentional-divergence config flag** — `categories[].intentionallyDivergent: true` mutes cat↔child @everyone-ViewChannel warnings
- **Bot-hierarchy check** — `--botRoleName` flag surfaces when csd bot's role is below highest non-managed role
- **Webhook-expected hint** — `channels[].webhookExpected: true` flag; no-webhook warning only fires for marked channels

**Live audit on Varietyz** — before vs after detector improvements:
- BEFORE (one-off script): 6 critical + 23 warning + 9 info = 38 findings (mostly false positives)
- AFTER (`csd audit:run --botRoleName ClanSocket.com`): 0 critical + 16 warning + 5 info = 21 findings (false positives gone)

**`inspector:snapshot` — self-contained HTML inspector**:
- New `src/applier/inspector-html.ts` — `renderInspectorHtml(data)` produces self-contained HTML with embedded CSS + JS + JSON
- New `src/commands/inspector-snapshot.ts` verb — `--out` (required), `--limit <N>` (default 500), `--skipLive` (offline-safe)

The page renders:
- Header with guild name + id + snapshot timestamp + journal count
- Left sidebar: collapsible ref map per kind (Roles / Categories / Channels / Webhooks)
- Main timeline: newest-first expandable journal cards (verb / timestamp / status badge / one-line summary)
- Click an entry → expands Plan / Result / Inverse JSON in formatted code blocks
- Top search box: client-side filter by verb name or plan-description substring
- Status badges color-coded: green=success, yellow=no-inverse, red=error
- Dark mode, monospace throughout

Tech: vanilla JS, no CDN deps, no eval, escaped rendering, JSON-in-script payload. ~300KB single file on ClanSocket guild snapshot (157 journal entries + 26 refs embedded).

**Confirmed live**: `csd inspector:snapshot --out inspector.html --limit 200` on ClanSocket → 301KB file, `guild: ClanSocket`, 157 entries shown, refs {roles:4, categories:6, channels:13, webhooks:3}.

`.gitignore` adds `inspector.html` + `inspector.*.html` patterns (snapshots contain journal payloads + refs — local artifact, never commit).

**Verify**: 7/7 steps green. 121 tests passing.

## 2026-06-28 — `inspector:serve` live HTTP server + `csd-inspect` top-level bin

`inspector:snapshot` produces a one-shot page; this turn promotes the inspector to a long-running local server with realtime push so the page updates as journal entries + refs change without re-running the verb. New top-level `csd-inspect` bin lets anyone install the package globally and start the inspector in one command (no need to know the verb name).

**Files**:
- New `src/applier/inspector-server.ts` — Node `http.createServer` exposing three routes: `/` (HTML shell), `/api/data` (full snapshot JSON), `/api/stream` (SSE). `discoverGuildIdsFromCwd()` scans cwd for `.csd-refs.*.json` + `mutations.*.jsonl` to populate the guild list. fs polling at 1s intervals via `statSync(...).mtimeMs` on tracked files; broadcasts `event: update` to every connected SSE client when an mtime advances. `closeSseClient(client)` helper for shutdown (extracted to avoid empty-catch lint).
- New `src/applier/inspector-html-assets.ts` — extracted `STYLES` / `RENDER_FNS` / `SNAPSHOT_INIT` / `LIVE_INIT` constants from inspector-html.ts to keep both files under the 200-LOC cap. Live shell includes a green/red live-dot status indicator, `.fresh` class on new entries that auto-fades after 2s, multi-guild dropdown switcher with in-memory state swap (no fetch on toggle).
- `src/applier/inspector-html.ts` — `renderInspectorLiveHtml(titleHint)` for the SSE shell; `renderInspectorHtml(data)` retained for the snapshot path. Both compose from the shared assets module.
- New `src/commands/inspector-serve.ts` verb — long-running HTTP server. Flags: `--port <N>` (default 7400), `--host <h>` (default 127.0.0.1, loopback-only by default for security), `--guilds <comma-list>` (default: auto-discover + bridge guild), `--limit <N>`, `--skipLive`. `installShutdown(bridge, stop)` registers SIGINT / SIGTERM / uncaughtException / unhandledRejection handlers; idempotent (second signal forces exit); 5-second fallback timer in case `stop()` hangs. Emits structured JSON lifecycle events (`inspector-listening`, `inspector-stopping`, `inspector-stopped`) to stdout.
- New `bin/csd-inspect.ts` — thin shim that loads `.env`, prepends `inspector:serve` to argv, calls `dispatch()`. Lets `npm install -g claude-discord-bridge` install `csd-inspect` on PATH alongside `csd` + `csd-listener`.
- `package.json` `bin` map gains `"csd-inspect": "./bin/csd-inspect.ts"`. `scripts` gains `csd-inspect` + shorthand `inspect`.
- `code-quality/eslint-local-rules/closure-transitive-liveness.js` `ENTRYPOINT_GLOB_SUFFIXES` adds `bin/csd-inspect.ts` so any exports reachable only via the new bin are correctly marked live.

**Multi-guild behavior**:
- Both `inspector:snapshot` and `inspector:serve` auto-discover every guild whose state files sit in the cwd (`.csd-refs.<guildId>.json` or `mutations.<guildId>.jsonl`)
- HTML shell renders a `<select>` dropdown in the header when more than one guild is tracked; switching reads from already-fetched in-memory state (no re-fetch on toggle)
- SSE deltas carry `{guildId, slice}` payload so the active-guild renderer only repaints when its own slice changes
- Header + journal sections use full available width; header is sticky (does not scroll out)

**Realtime confirmation against ClanSocket guild**:
- Started server with `inspector:serve --skipLive`
- Created test channel `🧪test-realtime` in Debug category → SSE pushed `event: update` within 1s → page added entry with `.fresh` border-glow → glow faded after 2s
- Deleted test channel → SSE pushed update → entry appeared in live timeline
- Sent SIGINT → received `inspector-stopping` JSON → all SSE clients closed → `inspector-stopped` JSON → process exited cleanly

**README.md + CLAUDE.md**:
- README "Quick start" gains a 3-row table documenting `csd` / `csd-listener` / `csd-inspect` so the bin surface is discoverable from the package landing
- CLAUDE.md surface table updates `cli binaries` row to enumerate all three bins; adds `inspector:serve (also via csd-inspect)` row marking the live server as shipped

**Verify**: 7/7 steps green.

## 2026-06-26 — vision + setup checklist authored

- `DISCORD-VISION.md` authored interview-style. 18 sections cover purpose, audience, categories, channel sets per category, role model, onboarding, integrations, anti-goals, rules-gate content, visual identity, naming conventions, discovery, moderation, deferred items, build-order handoff.
- `DISCORD-SETUP-CHECKLIST.md` authored against `.claude/intel/reference_checklist_creation.md` methodology. hybrid substrate adaptation: kept skeleton (hierarchical N.N.N numbering, sprint grouping CRITICAL→HIGH→MEDIUM→LOW, per-phase 4D graph Z/X/Y/W, phase gates, final blocking gate). remapped 6 ripple dimensions to discord substrate: csd-verbs, discord-resources, discord-entities, journal, audit, dry-run-plans.
- 15 phases across 4 sprints: Phase 1 (verb scaffolding — 16 mutators), Phase 2 (permission matrix design), Phases 3-7 (topology + roles + overwrites apply), Phase 8 (community-server enable), Phase 9 (onboarding), Phase 10 (4 integrations), Phase 11 (rules-gate + verify button), Phase 12 (visual assets), Phase 13 (bot role lower), Phase 14 (scaffold cleanup), Phase 15 (final verify).
- avoidance hard-gate run on the checklist. clean.

## 2026-06-28 — read-message verb, channel-wipe verb, --reason global, universal @file: prefix, attachment upload, forum-tag id preservation bug fix, Node 24 spawn fix

Productive second-half-of-day pass: shipped two gap-filling verbs, a global mutator-annotation flag, a universal file-as-flag-value resolver, attachment upload on send/create, fixed a tag-id-regeneration bug, and unblocked verify on Node 24+.

**New verbs**:
- `src/commands/message-list.ts` (read-only) — `--channel <id>` + `--limit <N>` (max 100/call, Discord cap) + `--before` / `--after` / `--around <messageId>` for pagination. Returns `{channelId, channelName, count, messages}` where each message carries id / authorId / authorTag / content / createdAt / editedAt / pinned / embeds / components / attachments / reactions. Works on text channels AND thread channels (forum starter posts retrievable via thread-id as channel-id).
- `src/commands/channel-clean.ts` (destructive, inverse=null) — paginated fetch + delete loop over all messages in a channel. Splits each page by snowflake age: messages <14 days go through `channel.bulkDelete(msgs, true)` (single API call, up to 100 deleted at once); messages ≥14 days bypass the bulk limit via `Promise.allSettled(msgs.map(m => m.delete()))` (parallel single-deletes). `--max <N>` safety cap (default 10000) caps total scanned. One bridge connection for the whole operation.

**New universal arg-parser feature** — `@file:<path>` prefix:
- `src/cli/arg-parser.ts` — any flag value beginning with `@file:` is read from disk before the verb sees it. Solves Windows shell newline mangling for any multi-line content (long embed JSON, message bodies with bullet lists, forum tag arrays, etc). Works on every flag of every verb.

**New global flag** — `--reason <r>`:
- `src/cli/dispatch.ts` — reads `flags.reason`, threads through journal entry + audit embed
- New `src/cli/mutator-finalizer.ts` — extracted `finalizeMutator()` + `readReasonFlag()` from dispatch's apply path to keep sonarjs cognitive-complexity under the 20 cap. `buildAuditEmbed()` attaches a `Reason` embed field when reason is provided.
- Journal entries gain a top-level `reason` field (null when omitted)
- Audit posts gain a `Reason` embed field (suppressed when omitted)
- `src/cli/help-renderer.ts` documents `--reason <r>` in the global-flags block
- Inspector renders the reason as a `📝` chip in the journal card header + a dedicated highlighted reason-panel (purple/indigo theme) above Plan/Result/Inverse. Search filter matches reason text. Lives in `src/applier/inspector-html-assets.ts`.

**New attachment support** — `--attach <comma-list>` on `message:send` + `thread:create`:
- New `src/applier/attachment-loader.ts` — `parseAttachFlag(raw)` splits comma-list, `loadAttachments(paths)` resolves to discord.js `AttachmentBuilder` instances with name + size validation. `attachmentSummary(loaded)` for plan-time preview.
- `src/commands/message-send.ts` — `payload.files = loadAttachments(plan.attachPaths).map(a => a.builder)` when paths present
- `src/commands/thread-create.ts` — `opts.message.files = ...` for forum-starter attachments; also gained `--tags <comma-list>` to apply forum tag ids at thread-creation (skipping a separate edit step)

**Bug fix** — `normalizeTags()` preserved tag `id` field:
- `src/applier/forum-field-helpers.ts` — previously stripped `id` from every tag entry passed to `channel.edit({availableTags})`. Discord treated this as "all tags are new" and regenerated every tag id, orphaning all existing thread→tag links. Fixed: pass through `id` when present.
- **Live damage + restoration** during this session: added a ClanSocket tag to Varietyz's tutorials forum via the buggy path, orphaning tag links on all 7 existing tutorial threads. Caught via post-edit walk: fetched `appliedTags` per thread, built old→new id remap from tag names, called `thread.setAppliedTags(fresh, reason)` on each (unarchiving archived threads temporarily and re-archiving after). All 7 restored.

**Node 24+ compatibility** — spawn EINVAL on bare `.cmd` files:
- `scripts/verify.mjs` + `scripts/typecheck-json.mjs` + `scripts/build-json.mjs` — the old `shell: process.platform === "win32"` pattern triggered `DEP0190 DeprecationWarning: Passing args to a child process with shell option true can lead to security vulnerabilities`. Node 24 also began throwing `spawn EINVAL` on bare `.cmd` files (npm.cmd / npx.cmd / etc.) when called without shell.
- Fix: build a single shell-quoted command string per spawn, pass to `spawn(line, { shell: true })`. Args are baked into the string, not passed as a separate array, so DEP0190 doesn't fire. New `quoteForShell(s)` helper in `scripts/verify.mjs` uses a `charCodeAt` Set lookup (`WIN_QUOTE_CODES` / `UNIX_QUOTE_CODES`) to satisfy `local/no-regex` — Windows quotes any char in `\s "&<>|^`, Unix quotes any char in `\s '"\$\`!*?#`.

**CLAUDE.md surface table updates**:
- `channel:clean` row added under the channels section
- `message:list` row promoted from `open` → `shipped` with full flag detail
- `message:send` row gains `--attach <comma-list>` annotation
- `thread:create` row gains `--attach <comma-list>` + `--tags <comma-list>` annotations
- New `#### global flags (apply to every verb)` table in the invocation section enumerating `--pretty` / `--apply` / `--dry` / `--token` / `--guild` / `--owner` / `--posture` / `--reason` / `--help`
- New `#### @file: flag value prefix (universal)` subsection with three usage examples

**Verify**: 7/7 steps green throughout. Zero `DEP0190` warnings, zero `clientReady` warnings (bridge already uses `clientReady`; the ad-hoc warnings observed during the session came from throwaway `node -e` invocations that used `client.once("ready", ...)` — no committed code affected).
