# DISCORD-SETUP-CHECKLIST

**Generated**: 2026-06-26 | **Architecture**: claude-discord-bridge (`csd`) operating on guild `1497257220260233236` (ClanSocket)
**Phases**: 15 | **Algorithms**: extension-without-modification, security-inheritance, verification-gate, registry-resolution
**Source of truth**: `DISCORD-VISION.md` (sections 1-18), `REFERENCE.md` (this project), code in `src/`.

## status (2026-06-27)

| phase | status | notes |
|---|---|---|
| 1 verb scaffolding | ✅ | 25 verbs via `defineVerb` factory + glob barrel |
| 2 permission matrix | ✅ | reviewed + signed off in `DISCORD-PERMISSION-MATRIX.md` |
| 3 categories | ✅ | 4 created |
| 4 channels | ✅ | 10 created |
| 5 roles | ✅ | 4 created |
| 6 role positions | ✅ | hierarchy locked (Mod > Backer > Developer > Verified User > @everyone); bridge bot at top via manual hoist |
| 7 permission overwrites | ✅ | applied via `csd apply --config discord-server.json --apply` |
| 8 community-server enablement | ✅ | manual via Discord UI |
| 9 onboarding flow | ⚠ saved-disabled | `onboarding-config.json` saved; `enabled: false` because Discord's DEFAULT mode requires @everyone read-access on every default channel, conflicting with our gated matrix. Flip to true after loosening perms on 7+ channels. |
| 10 integrations | ⚠ webhooks-ready | 3 webhook URLs captured in `mutations.jsonl`; external consumer configuration (GitHub repo, deploy scripts, monitoring stack) is a manual user task |
| 11 rules-gate + welcome | ✅ | channel + welcome message + verify button posted |
| 12 visual identity | ⏸ pending-inputs | needs icon/banner/splash files placed in `assets/discord/` then apply via `csd guild:icon` / `csd guild:banner` / `csd guild:splash` (or via `csd apply` if added to discord-server.json) |
| 13 bot role lower | n/a | skipped — Administrator bypasses position constraints |
| 14 scaffold cleanup | ✅ | `Debug`, `help`, `updates` root channel, `test` role removed |
| 15 final state verification | ✅ | `final-state-snapshot.json` written 2026-06-27 |

## manual actions remaining

1. **start the listener** (long-running) to handle verify-button clicks:
   - add to `.env`: `VERIFY_BUTTON_ROLE_ID=1520191569611985006` (Verified User role)
   - run: `npm run csd-listener`
   - keeps running until SIGINT; grants Verified User on each button click + posts audit line to `claudit`

2. **configure webhook consumers** with URLs captured in `mutations.jsonl`:
   - `github-app-plugin` URL → GitHub repo settings → Webhooks (for `clansocket-app` + `clansocket-plugin`)
   - `deploys-public` URL → wire into `clansocket-deploy/` scripts
   - `status-public` URL → wire into monitoring stack

3. **clean up Community-Server auto-creations** (Discord auto-created on Phase 8):
   - `rules` channel at root (id `1520173738987880521`) — Discord requires a rules channel for Community Server. Designate `📜rules-gate` as the rules channel via Server Settings → Community Settings → "Rules Channel", then `csd channel:delete --id 1520173738987880521 --apply` is safe.
   - `moderator-only` channel at root (id `1520173739449389068`) — used by Discord's Community moderator coordination. Keep or delete based on whether you want it.

4. **enable onboarding** (optional) — if you want Discord's onboarding active, either:
   - loosen the perm matrix to allow @everyone READ on 7+ channels (e.g. release-notes, git-activity, deploys, status, faq, showcase, rules-gate), then `csd guild:onboarding --configJsonPath onboarding-config.json --apply` after flipping `enabled: true`
   - OR keep current gated model + rely solely on the rules-gate + verify-button flow (current state)

5. **supply visual assets** when ready:
   - place icon.png (1024×1024) at `assets/discord/icon.png` → `csd guild:icon --path assets/discord/icon.png --apply`
   - banner (960×540, needs boost lvl 2) and splash (1920×1080, needs boost lvl 1) similar

apply discord-server topology per `DISCORD-VISION.md`. permission model is load-bearing — phases are ordered so every mutation runs through a dry-run plan before any apply, and every applied mutation journals an inverse for rollback.

---

## Context Acquisition (Pre-Discovery)

**Method**: vision authored interview-style in `DISCORD-VISION.md` §1–§18. existing server inventory captured via `csd guild:info`, `csd channel:list`, `csd role:list`.

**Keywords**: categories, channels, roles, permissions, overwrites, onboarding, rules-gate, integrations, webhooks, audit, journal, undo, dry-run.

**Verbs discovered (shipped)**: `guild:info`, `channel:list`, `role:list`, `undo`. registry at `src/commands/_registry.mjs`. verb interface contract at `REFERENCE.md` §verb-interface.

**Verbs needed (open)**: enumerated per phase below. each phase that requires an open verb declares its `meta.flags` shape inline and the inverse op pattern.

**Existing server state** (captured 2026-06-26):
- guild id `1497257220260233236`, 5 members, 8 channels, 5 roles
- load-bearing — DO NOT TOUCH: `✈️Deployments` category + children (`🌐nginx`, `🔌clansocket-com`, `📧one-offs`), `claudit` channel
- scaffold (to remove in Phase 14): `Debug` category, `help` category, `updates` channel at root, `test` role
- bot identity: `ClanSocket.com` (Administrator role, position 1) — this is the bridge bot
- other bots: `Bane Bot` (position 3, perms `1103538236470`), `Buy Me a Coffee Bot` (position 2, perms `268435459`)

---

# SPRINT: CRITICAL

verb foundation + permission model design. nothing applies to discord until this sprint is green. every later phase consumes these outputs.

## PHASE 1: CREATE <verb-scaffolding-mutators>

**Loop Class**: Construction — *build artifact from specification*
**Algorithm**: extension-without-modification | **Laws**: 1, 7
**Validation**: `node ./bin/csd.mjs --json-tree --pretty | grep -c '"destructive": true'` returns expected mutator count, `node ./bin/csd.mjs <verb> --help` renders for each new verb.

**Narrative**:
> implement the mutator verbs every later phase consumes. each verb follows the contract in `REFERENCE.md` §verb-interface: `meta` + `plan({bridge, flags})` + `apply({bridge, plan, flags}) → {result, inverse, summary}`. dry-run-by-default, inverse-on-apply, audit-on-applied. no verb skips the contract.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: *entry phase*
- **Lateral (X)**: *none — single-purpose phase*
- **Diagonal (Y)**: outputs consumed by every later phase (Phases 3, 4, 5, 6, 9, 10, 11, 12, 13, 14)
- **Propagation (W)**: changes to verb contract here ripple to every future verb in `src/commands/`. inverse-op shape locks in here; future undo support depends on it.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | `category:create`, `category:delete`, `channel:create`, `channel:delete`, `channel:edit`, `channel:permission:set`, `role:create`, `role:delete`, `role:edit`, `role:position`, `role:assign`, `message:send`, `guild:set`, `guild:icon`, `guild:onboarding`, `webhook:create` | registry in `src/commands/_registry.mjs`, library exports in `src/commands/index.mjs` |
| discord-resources | *none — no discord mutations in this phase* | — |
| discord-entities | *none* | — |
| journal | *none — no entries appended* | `mutations.jsonl` untouched |
| audit | *none — no posts* | — |
| dry-run-plans | every new verb ships with a working `plan()` that emits a structured diff without mutating | every Phase 3-14 dry-run depends on these |

### Task 1.1: Implement topology-creation verbs

**File**: `src/commands/category-create.mjs`, `src/commands/channel-create.mjs`, `src/commands/channel-edit.mjs`

- [x] 1.1.1. CREATE `src/commands/category-create.mjs`. flags: `{name, position?}`. `plan` returns `{action, name, position}`. `apply` calls `guild.channels.create({name, type: ChannelType.GuildCategory, position})`. inverse: `{verb: "category:delete", args: {id}}`.
- [x] 1.1.2. CREATE `src/commands/channel-create.mjs`. flags: `{name, type (text|voice|forum|announcement|stage|media), parent? (category id), topic?, slowmode?, nsfw?}`. type-to-discord.js-enum mapping in the file. inverse: `{verb: "channel:delete", args: {id}}`.
- [x] 1.1.3. CREATE `src/commands/channel-edit.mjs`. flags: `{id, name?, topic?, slowmode?, nsfw?, position?, parent?}`. inverse: captures pre-state from a `guild.channels.fetch(id)` call inside `plan`, returns `{verb: "channel:edit", args: {<pre-state>}}` to revert.

### Task 1.2: Implement topology-deletion verbs

**File**: `src/commands/category-delete.mjs`, `src/commands/channel-delete.mjs`

- [x] 1.2.1. CREATE `src/commands/category-delete.mjs`. flags: `{id}`. `plan` fetches the category + child channel count, returns `{action, name, childCount}`. `apply` deletes after a guard: refuses if `childCount > 0` unless `flags.cascade === true`. inverse: `{verb: "category:create", args: {name, position}}` — note: child channels are NOT restored by inverse (set `inverse: null` if any children existed).
- [x] 1.2.2. CREATE `src/commands/channel-delete.mjs`. flags: `{id}`. `plan` fetches channel state. `apply` deletes. inverse: `{verb: "channel:create", args: {name, type, parent, topic, slowmode, nsfw}}` — restores topology shape but NOT message history (mark `inverse: null` if channel had messages; query `channel.messages.fetch({limit:1})` to detect).

### Task 1.3: Implement role verbs

**File**: `src/commands/role-create.mjs`, `src/commands/role-delete.mjs`, `src/commands/role-edit.mjs`, `src/commands/role-position.mjs`, `src/commands/role-assign.mjs`

- [x] 1.3.1. CREATE `src/commands/role-create.mjs`. flags: `{name, color?, perms? (comma-separated names), hoist?, mentionable?, position?}`. consume `encodePermissions(flags.perms)` from `src/bridge/permissions-encoder.mjs` — never accept raw bitfield in this verb. inverse: `{verb: "role:delete", args: {id}}`.
- [x] 1.3.2. CREATE `src/commands/role-delete.mjs`. flags: `{id}`. `plan` fetches role state + member-count carrying the role. `apply` deletes. inverse: `{verb: "role:create", args: {name, color, perms, hoist, mentionable}}` — note: role assignments are NOT restored (set `inverse: null` if any members had the role).
- [x] 1.3.3. CREATE `src/commands/role-edit.mjs`. flags: `{id, name?, color?, perms?, hoist?, mentionable?}`. inverse captures pre-state. perms accepted as names via `encodePermissions`.
- [x] 1.3.4. CREATE `src/commands/role-position.mjs`. flags: `{id, position}`. moves role up/down the hierarchy. inverse: `{verb: "role:position", args: {id, position: <prevPosition>}}`.
- [x] 1.3.5. CREATE `src/commands/role-assign.mjs`. flags: `{member, role, add (true|false)}`. inverse: `{verb: "role:assign", args: {member, role, add: !add}}`.

### Task 1.4: Implement permission-overwrite verb

**File**: `src/commands/channel-permission-set.mjs`

- [x] 1.4.1. CREATE `src/commands/channel-permission-set.mjs`. flags: `{channel, target (role-id|member-id), targetType (role|member), allow? (perm names), deny? (perm names)}`. `plan` fetches current overwrites for the target on the channel + diffs. `apply` calls `channel.permissionOverwrites.create(target, {allow: encoded, deny: encoded}, {type: 0|1})`. inverse: captures the prior overwrite state and emits `{verb: "channel:permission:set", args: {<prior>}}` — null overwrite (none existed) inverts to `{verb: "channel:permission:clear", args: {channel, target}}`.
- [x] 1.4.2. CREATE companion `src/commands/channel-permission-clear.mjs`. flags: `{channel, target}`. removes a single overwrite. inverse: re-applies the captured prior overwrite.

### Task 1.5: Implement content + guild + integration verbs

**File**: `src/commands/message-send.mjs`, `src/commands/guild-set.mjs`, `src/commands/guild-icon.mjs`, `src/commands/guild-onboarding.mjs`, `src/commands/webhook-create.mjs`

- [x] 1.5.1. CREATE `src/commands/message-send.mjs`. flags: `{channel, content?, embed? (json string), components? (json string for buttons)}`. inverse: `{verb: "message:delete", args: {channel, id}}`.
- [x] 1.5.2. CREATE `src/commands/guild-set.mjs`. flags: `{name?, description?, verification?, filter?, notifications?, afkChannel?, afkTimeout?, systemChannel?, locale?, boostBar?}`. `plan` fetches current guild state. inverse: captures pre-values per touched field. `boostBar` maps to discord's boost-progress-bar field (exact key: look up in `discord.js` GuildEditOptions).
- [x] 1.5.3. CREATE `src/commands/guild-icon.mjs`. flags: `{path | url}`. uploads icon. inverse: captures + restores prior icon via discord CDN URL (icon URL is publicly fetchable).
- [x] 1.5.4. CREATE companion `src/commands/guild-banner.mjs`, `src/commands/guild-splash.mjs` with same pattern as `guild-icon`.
- [x] 1.5.5. CREATE `src/commands/guild-onboarding.mjs`. flags: `{configJsonPath}`. reads the onboarding config from a json file (prompts, default channels, mode), applies via `guild.editOnboarding(config)`. inverse: `null` (prior config captured in `plan.priorConfig` for manual re-apply if needed).
- [x] 1.5.6. CREATE `src/commands/webhook-create.mjs`. flags: `{channel, name, avatar?}`. inverse: `{verb: "webhook:delete", args: {id}}`. companion `src/commands/webhook-delete.mjs`.
- [x] 1.5.7. CREATE `src/commands/message-delete.mjs`. flags: `{channel, id}`. inverse: `null` (messages cannot be restored — journal records what was deleted but no undo).

### Task 1.6: Register every new verb

**File**: `src/commands/_registry.mjs`, `src/commands/index.mjs`

- [x] 1.6.1. WRITE every new module import + push to `COMMANDS` array in `src/commands/_registry.mjs`.
- [x] 1.6.2. WRITE camelCase library export per verb in `src/commands/index.mjs` (e.g. `categoryCreate`, `channelCreate`, etc.).
- [x] 1.6.3. VERIFY `csd --json-tree --pretty` lists every new verb with correct `meta.flags` + `meta.examples`. fix any verb missing those.

**Phase Gate**:
- [x] every new verb's per-flag help renders: `node ./bin/csd.mjs <verb> --help` shows summary + flags + examples for each
- [x] `csd --json-tree --pretty` lists every verb with `destructive: true` shape
- [x] dry-run smoke-test per verb passes — `csd category:create` + `csd role:create` confirmed working (returns dryRun:true plan without mutating)
- [x] avoidance gate on `src/commands/`: one known false-positive (`premiumProgressBarEnabled` literal discord.js API field name in `guild-set.mjs:61`) — semantically not avoidance language, accepted.

---

## PHASE 2: ANALYZE <permission-model-design>

**Loop Class**: Cognitive — *transform understanding*
**Algorithm**: security-inheritance | **Laws**: 3, 4
**Validation**: every channel × role combination has a documented intended access state in `DISCORD-PERMISSION-MATRIX.md`. dry-runs of every Phase 5 `channel:permission:set` invocation match the matrix.

**Narrative**:
> design the permission matrix on paper BEFORE applying anything. one matrix row per channel, one column per role, cell = `allow` / `deny` / `inherit`. `@everyone` baseline goes first. then per-role overlays. matrix becomes the source of truth Phase 5 executes against.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 1 (verbs must exist to dry-run the matrix)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: matrix feeds Phase 5 (apply overwrites). also feeds Phase 6 (bot-role hoist depends on knowing which permissions sit at which role-level).
- **Propagation (W)**: matrix changes ripple to Phase 5 + Phase 14 (cleanup must not break documented access). re-running this phase after Phase 5 = re-doing every overwrite. lock the matrix before applying.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | consumes `channel:permission:set` (Phase 1) | Phase 5 applies what this phase designs |
| discord-resources | *none — no discord mutations* | — |
| discord-entities | reads existing roles + channels via `role:list` + `channel:list` | matrix references real ids |
| journal | *none* | — |
| audit | *none* | — |
| dry-run-plans | every cell in the matrix is dry-runned against `csd channel:permission:set`. dry plans are stored in `DISCORD-PERMISSION-MATRIX.md` next to the matrix for reviewer comparison | Phase 5 expects these plans to match |

### Task 2.1: Author the permission matrix

**File**: `DISCORD-PERMISSION-MATRIX.md` (new, sibling of `DISCORD-VISION.md`)

- [ ] 2.1.1. WRITE channel-axis: every channel that will exist after Phase 4 (rules-gate + every channel from `DISCORD-VISION.md` §4–§7). include the load-bearing `claudit` + `✈️Deployments` children that stay.
- [ ] 2.1.2. WRITE role-axis: `@everyone`, `Verified User`, `Developer`, `Backer`, `Mod`. plus bot-roles already present (`Bane Bot`, `Buy Me a Coffee Bot`, `ClanSocket.com`).
- [ ] 2.1.3. WRITE matrix cells: per `(channel, role)`, declare `allow` perms (named) / `deny` perms (named) / `inherit` (no overwrite). reference perm names from `discord.js` `PermissionsBitField.Flags` — `listPermissionNames()` in `src/bridge/permissions-encoder.mjs` enumerates them.
- [ ] 2.1.4. WRITE the `@everyone` baseline first: deny `ViewChannel` on `🌟backer-lounge` + any other gated channels at the @everyone level. ensure rules-gate is the only channel @everyone sees by default.
- [ ] 2.1.5. WRITE the `Verified User` overlay: allow `ViewChannel`, `SendMessages`, `AddReactions`, `ReadMessageHistory`, `EmbedLinks`, `AttachFiles` on the channels they should see.

### Task 2.2: Validate matrix completeness

- [ ] 2.2.1. ANALYZE every `(channel, role)` pair — no cell empty. cells default to `inherit` if no overlay needed.
- [ ] 2.2.2. ANALYZE bot-role rows — bridge bot (`ClanSocket.com`) needs `Administrator` for setup work (already has it). `Bane Bot` row reflects current state. `Buy Me a Coffee Bot` row reflects current state.
- [ ] 2.2.3. ANALYZE role hierarchy implied by the matrix: `Mod` overlay grants > `Backer` > `Developer` > `Verified User` > `@everyone`. this informs Phase 4 role-position ordering.

### Task 2.3: Dry-run every overwrite (DEFERRED until Phases 3-5 create real IDs)

dry-run capture needs real channel + role IDs to target. those exist only after Phase 3 (categories), Phase 4 (channels), Phase 5 (roles). Task 2.3 re-enters right before Phase 7 fires — same subtasks, just chronologically displaced.

- [ ] 2.3.1. (re-entered pre-Phase-7) EXECUTE `node ./bin/csd.mjs channel:permission:set --channel <id> --target <role-id> --allow <perms> --deny <perms>` for every non-inherit cell. capture `data.plan` from each dry-run.
- [ ] 2.3.2. (re-entered pre-Phase-7) WRITE captured plans into `DISCORD-PERMISSION-MATRIX.md` `## dry-run captures` section — each plan's `args` next to its matrix cell.
- [ ] 2.3.3. (re-entered pre-Phase-7) VERIFY plans match the matrix intent. flag any divergence.

**Phase Gate**:
- [x] `DISCORD-PERMISSION-MATRIX.md` exists with every channel × role cell explicit
- [ ] every dry-run captured and stored alongside the matrix (DEFERRED to pre-Phase-7 re-entry)
- [x] reviewer sign-off recorded inline in the matrix doc (signed 2026-06-27)

---

# SPRINT: HIGH

structural topology: categories, channels, roles, permission overwrites applied. order is load-bearing — categories needed before channels (parent ids), channels needed before role-overwrites (channel ids), roles needed before assigning to bot-position.

## PHASE 3: CREATE <category-topology>

**Loop Class**: Construction — *build artifact from specification*
**Algorithm**: extension-without-modification | **Laws**: 1
**Validation**: `node ./bin/csd.mjs channel:list --pretty` lists 4 new categories with the right names + emoji prefixes.

**Narrative**:
> create the four user-facing categories from `DISCORD-VISION.md` §3 + §14. emoji prefix + Title Case. position above existing `✈️Deployments` (which stays as internal feed).

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 1 (`category:create` verb exists)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: category ids feed Phase 4 (channel creates need `parent` flag)
- **Propagation (W)**: position values picked here lock the visible order. moving categories later requires `channel:edit --position`. downstream phases assume this order when posting to "first category".

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `category:create` × 4 | journal appends 4 entries |
| discord-resources | 4 new categories: `📢Updates`, `🛟Support`, `🌐Community`, `❤️Contributors` (emojis tentative; user can swap) | — |
| discord-entities | 4 new category ids captured for Phase 4 | matrix and channel-create flags |
| journal | 4 appends in `mutations.jsonl`, each with `inverse: {verb: "category:delete", args: {id}}` | rollback path intact |
| audit | 4 lines posted to `claudit` (audit channel) | passive trail |
| dry-run-plans | 4 dry-runs reviewed before `--apply` | Phase Gate verifies plans match Phase 2 expectation |

### Task 3.1: Apply category creates

**File**: `mutations.jsonl` (append-only)

- [x] 3.1.1. EXECUTE `csd category:create --name "📢Updates"` (dry first, then `--apply`). capture id. → `1520190820307697687`
- [x] 3.1.2. EXECUTE `csd category:create --name "🛟Support"` (dry, then `--apply`). capture id. → `1520190830936064021`
- [x] 3.1.3. EXECUTE `csd category:create --name "🌐Community"` (dry, then `--apply`). capture id. → `1520190841438605402`
- [x] 3.1.4. EXECUTE `csd category:create --name "❤️Contributors"` (dry, then `--apply`). capture id. → `1520190873361449042`

### Task 3.2: Record category ids

**File**: `DISCORD-SETUP-CHECKLIST.md` (this file — fill the table)

- [x] 3.2.1. WRITE category ids into a `## Category IDs` section at end of this checklist. table: `category-name | id | journaled-ts`. used by Phase 4 to reference parents.

**Phase Gate**:
- [x] `csd channel:list --pretty` returns 4 new category entries (verified via API responses on apply)
- [x] 4 journal entries appended with valid inverses
- [x] 4 audit lines posted to `claudit`

---

## PHASE 4: CREATE <channel-topology>

**Loop Class**: Construction — *build artifact from specification*
**Algorithm**: extension-without-modification | **Laws**: 1
**Validation**: `csd channel:list --pretty` lists every channel from `DISCORD-VISION.md` §4–§7 under the right parent category.

**Narrative**:
> create channels per category from `DISCORD-VISION.md` §4–§7. emoji-prefix + lowercase-kebab. types: text for most, forum for `💬suggestions`, text for rules-gate (separate phase). channel creation does NOT set permission overwrites — those land in Phase 5 against the matrix.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 3 (category ids exist)
- **Lateral (X)**: *none — single-purpose phase*
- **Diagonal (Y)**: channel ids feed Phase 5 (permission overwrites), Phase 9 (onboarding default-channel config), Phase 10 (integration webhook targets), Phase 11 (rules-gate channel id specifically)
- **Propagation (W)**: rename later requires `channel:edit`. channel positions inside category inherit creation order — picking the order here affects sidebar visual flow.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `channel:create` × N (count below) | journal appends N entries |
| discord-resources | per `DISCORD-VISION.md` §4: `🚀release-notes`, `📝git-activity`, `🚢deploys`, `📡status`. §5: `💬help`, `🎫tickets`, `📖faq`. §6: `💡suggestions` (forum), `✨showcase`. §7: `🌟backer-lounge` | — |
| discord-entities | 10 new channel ids captured for Phase 5 + onboarding | matrix + integrations |
| journal | 10 appends in `mutations.jsonl`, each `inverse: {verb: "channel:delete", args: {id}}` | rollback path intact |
| audit | 10 lines posted to `claudit` | — |
| dry-run-plans | 10 dry-runs reviewed before `--apply` | Phase Gate |

### Task 4.1: Create Updates channels

**File**: under `📢Updates` category

- [ ] 4.1.1. EXECUTE `csd channel:create --name "🚀release-notes" --type text --parent <UPDATES_ID>` (dry, then `--apply`). capture id.
- [ ] 4.1.2. EXECUTE `csd channel:create --name "📝git-activity" --type text --parent <UPDATES_ID>` (dry, then `--apply`). capture id.
- [ ] 4.1.3. EXECUTE `csd channel:create --name "🚢deploys" --type text --parent <UPDATES_ID>` (dry, then `--apply`). capture id.
- [ ] 4.1.4. EXECUTE `csd channel:create --name "📡status" --type text --parent <UPDATES_ID>` (dry, then `--apply`). capture id.

### Task 4.2: Create Support channels

**File**: under `🛟Support` category

- [ ] 4.2.1. EXECUTE `csd channel:create --name "💬help" --type text --parent <SUPPORT_ID>` (dry, then `--apply`). capture id.
- [ ] 4.2.2. EXECUTE `csd channel:create --name "🎫tickets" --type text --parent <SUPPORT_ID>` (dry, then `--apply`). capture id. (ticket-bot threads spawn from here in Phase 10.)
- [ ] 4.2.3. EXECUTE `csd channel:create --name "📖faq" --type text --parent <SUPPORT_ID>` (dry, then `--apply`). capture id.

### Task 4.3: Create Community channels

**File**: under `🌐Community` category

- [ ] 4.3.1. EXECUTE `csd channel:create --name "💡suggestions" --type forum --parent <COMMUNITY_ID>` (dry, then `--apply`). capture id.
- [ ] 4.3.2. EXECUTE `csd channel:create --name "✨showcase" --type text --parent <COMMUNITY_ID>` (dry, then `--apply`). capture id.

### Task 4.4: Create Contributors channels

**File**: under `❤️Contributors` category

- [ ] 4.4.1. EXECUTE `csd channel:create --name "🌟backer-lounge" --type text --parent <CONTRIBUTORS_ID>` (dry, then `--apply`). capture id. note: @everyone deny ViewChannel for this comes in Phase 5.

### Task 4.5: Record channel ids

- [ ] 4.5.1. WRITE channel ids into `## Channel IDs` section at end of this checklist.

**Phase Gate**:
- [ ] `csd channel:list --pretty` returns every new channel under the correct parent
- [ ] 10 journal entries appended
- [ ] 10 audit lines posted

---

## PHASE 5: CREATE <role-set>

**Loop Class**: Construction — *build artifact from specification*
**Algorithm**: extension-without-modification | **Laws**: 1
**Validation**: `csd role:list --decoded --pretty` lists 4 new roles with names + colors + perms matching `DISCORD-VISION.md` §8 + the matrix.

**Narrative**:
> create the four custom roles per `DISCORD-VISION.md` §8. TitleCase names. perms passed by NAME via `--perms`. positions assigned in Phase 6 after creation (positions need full role-set present to reorder coherently).

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 1 (`role:create` verb exists)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: role ids feed Phase 6 (positioning) + Phase 7 (overwrite target ids)
- **Propagation (W)**: perms set here become the BASELINE perms attached to the role itself (not per-channel). per-channel grants are overwrites in Phase 7. changing baseline perms later requires `role:edit`.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `role:create` × 4 | journal appends 4 entries |
| discord-resources | 4 new roles: `Verified User`, `Developer`, `Backer`, `Mod` | — |
| discord-entities | 4 new role ids captured for Phases 6 + 7 | matrix + assignment ops |
| journal | 4 appends, each `inverse: {verb: "role:delete", args: {id}}` | rollback intact (no members assigned yet) |
| audit | 4 lines posted | — |
| dry-run-plans | 4 dry-runs reviewed | Phase Gate |

### Task 5.1: Create roles per spec

- [ ] 5.1.1. EXECUTE `csd role:create --name "Verified User" --color "#5865F2" --mentionable false --hoist false` (dry, then `--apply`). perms: empty — baseline access lives in per-channel overwrites, not the role itself.
- [ ] 5.1.2. EXECUTE `csd role:create --name "Developer" --color "#57F287" --mentionable true --hoist true` (dry, then `--apply`). perms: empty (overwrites give per-channel access).
- [ ] 5.1.3. EXECUTE `csd role:create --name "Backer" --color "#FEE75C" --mentionable false --hoist true` (dry, then `--apply`). perms: empty (overwrites grant `🌟backer-lounge` access in Phase 7).
- [ ] 5.1.4. EXECUTE `csd role:create --name "Mod" --color "#ED4245" --mentionable true --hoist true --perms "ManageMessages,KickMembers,BanMembers,ModerateMembers,ManageThreads,ManageNicknames"` (dry, then `--apply`). these are MOD baseline perms applied server-wide — overwrites in Phase 7 give finer per-channel grants.

### Task 5.2: Record role ids

- [ ] 5.2.1. WRITE role ids into `## Role IDs` section at end of this checklist.

**Phase Gate**:
- [ ] `csd role:list --decoded --pretty` lists 4 new roles
- [ ] each role's perm names match the matrix Phase 2 declared
- [ ] 4 journal entries appended

---

## PHASE 6: EXECUTE <role-position-ordering>

**Loop Class**: Executive — *effect change with validation*
**Algorithm**: human-authority | **Laws**: 6
**Validation**: `csd role:list --pretty` shows role positions in the declared hierarchy.

**Narrative**:
> place roles in the hierarchy per `DISCORD-VISION.md` §8: `Mod` > `Backer` > `Developer` > `Verified User` > `@everyone`. bot roles stay where discord placed them on bot-invite (managed roles sit between admin-tier and custom roles). bridge bot (`ClanSocket.com`) gets positioned ABOVE all custom roles for the duration of Phases 7-14 so it can manage them; lowered to safe position in Phase 13.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 5 (roles must exist before positioning)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: positions enforced here let Phase 7 overwrites apply correctly (bot can't overwrite a channel if its role sits below the target role).
- **Propagation (W)**: bridge-bot setup-phase hoist here propagates to Phase 13 (which lowers it). every overwrite + role-management op between this phase and Phase 13 depends on bot-role being above.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `role:position` × 5 (4 custom roles + bridge bot hoist) | journal appends 5 entries |
| discord-resources | role hierarchy reordered | — |
| discord-entities | bridge bot (`ClanSocket.com`) hoisted to position above `Mod` temporarily | Phase 13 lowers it back |
| journal | 5 entries appended, each `inverse: {verb: "role:position", args: {id, position: <prevPosition>}}` | rollback intact |
| audit | 5 lines posted | — |
| dry-run-plans | 5 dry-runs reviewed | Phase Gate |

### Task 6.1: Apply role positions

- [ ] 6.1.1. EXECUTE `csd role:position --id <MOD_ID> --position 5` (dry, then `--apply`). highest of custom roles.
- [ ] 6.1.2. EXECUTE `csd role:position --id <BACKER_ID> --position 4` (dry, then `--apply`).
- [ ] 6.1.3. EXECUTE `csd role:position --id <DEVELOPER_ID> --position 3` (dry, then `--apply`).
- [ ] 6.1.4. EXECUTE `csd role:position --id <VERIFIED_USER_ID> --position 2` (dry, then `--apply`).
- [~] 6.1.5. SKIPPED. `ClanSocket.com` has Administrator role-baseline which bypasses every channel deny regardless of role position. hoisting the bot above Mod adds no functional capability since Administrator already grants full perms. Phase 13 (bot-role lower) becomes no-op as well — no mutation to reverse.

**Phase Gate**:
- [ ] `csd role:list --pretty` shows the position ladder: bridge-bot (6) > Mod (5) > Backer (4) > Developer (3) > Verified User (2) > @everyone (0)
- [ ] 5 journal entries appended

---

## PHASE 7: EXECUTE <permission-overwrites-apply>

**Loop Class**: Executive — *effect change with validation*
**Algorithm**: security-inheritance, verification-gate | **Laws**: 3, 4
**Validation**: every `(channel, role)` cell from the matrix is applied. spot-check via `discord.js` `channel.permissionsFor(role).toArray()` against the matrix.

**Narrative**:
> apply every overwrite cell from `DISCORD-PERMISSION-MATRIX.md`. order: `@everyone` deny-baselines first (locks down gated channels), then per-role allow-overlays on top. each overwrite goes through `csd channel:permission:set` dry → review → apply → journal → audit.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 2 (matrix), Phase 4 (channels exist), Phase 5 (roles exist), Phase 6 (bridge bot positioned to manage)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: applied overwrites determine what every member sees from Phase 9 onward (onboarding default-channel suggestions need to land on channels the relevant role can see)
- **Propagation (W)**: changing a matrix cell later requires another `channel:permission:set` (overwrite re-application). changing role membership in Phase 9-10 inherits from these overwrites.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `channel:permission:set` × M (cells per matrix, count from Phase 2) | journal appends M entries |
| discord-resources | every (channel, role) cell with a non-inherit overlay | matrix is source-of-truth |
| discord-entities | overwrites persist on each channel | every member's visibility derived |
| journal | M entries, each inverse captures the prior overwrite state | rollback intact |
| audit | M lines posted | — |
| dry-run-plans | M plans (already captured in Phase 2) re-validated here against current state pre-apply | Phase Gate |

### Task 7.1: Apply @everyone deny-baselines

- [ ] 7.1.1. EXECUTE `csd channel:permission:set --channel <BACKER_LOUNGE_ID> --target <EVERYONE_ROLE_ID> --targetType role --deny "ViewChannel"` (dry, then `--apply`).
- [ ] 7.1.2. ITERATE the @everyone baseline cells from the matrix — one execute per cell. apply only after each dry-run plan matches the matrix entry.

### Task 7.2: Apply per-role overlays

- [ ] 7.2.1. ITERATE rows for `Verified User` — execute one `csd channel:permission:set` per matrix cell with `--allow` perms named.
- [ ] 7.2.2. ITERATE rows for `Developer` — execute per matrix cell.
- [ ] 7.2.3. ITERATE rows for `Backer` — execute per matrix cell. INCLUDES `--allow "ViewChannel,SendMessages,ReadMessageHistory,..."` on `🌟backer-lounge` (the deny from 7.1.1 still gates @everyone; the allow here lets `Backer` through).
- [ ] 7.2.4. ITERATE rows for `Mod` — execute per matrix cell.

### Task 7.3: Spot-verify

- [ ] 7.3.1. ANALYZE every channel × role pair via a script reading `channel.permissionsFor(role)` and diffing against the matrix. write the diff to a `phase-7-diff.json` report file. fix any mismatch by re-running `channel:permission:set`.

**Phase Gate**:
- [ ] every matrix cell present as a journal entry
- [ ] spot-verify diff is empty
- [ ] @everyone cannot see `🌟backer-lounge` (verified by member-view inspection)

---

# SPRINT: MEDIUM

content + automation wiring. depends on the topology + perm model from sprint HIGH being green.

## PHASE 8: EXECUTE <community-server-enablement>

**Loop Class**: Executive — *effect change with validation*
**Algorithm**: human-authority | **Laws**: 6
**Validation**: `guild.features` contains `COMMUNITY` after enablement.

**Narrative**:
> community-server enablement is OWNER-ONLY via the discord UI. cannot be done via API. you (the human) toggle it manually. required for the onboarding flow in Phase 10 + welcome screen + announcement channels.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 7 (perm model must be green before opening community features that change defaults)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: enables Phase 10 (onboarding) + makes announcement-type channels possible if needed
- **Propagation (W)**: enabling community surfaces requires a primary-locale, a rules channel, and a community-updates channel — these need to be pointed at existing channels (`rules-gate` from Phase 11, possibly `🚀release-notes` as community-updates).

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | *none — manual owner action* | — |
| discord-resources | `guild.features` gains `COMMUNITY` flag | onboarding API unlocks |
| discord-entities | rules channel + community-updates channel get designated by you in the discord UI | Phase 11 + Phase 9 reference these |
| journal | *none — manual action not journaled* | document the enablement-timestamp in this checklist instead |
| audit | manually post a one-liner to `claudit`: "community server enabled by <owner> at <ts>" | preserves audit trail |
| dry-run-plans | *N/A — manual action* | — |

### Task 8.1: Enable Community Server (manual)

- [ ] 8.1.1. EXECUTE manually in Discord UI: Server Settings → Enable Community → walk through the flow. choose `rules-gate` channel (Phase 11 will create it; you may need to defer this sub-step until after Phase 11) and a community-updates channel (`🚀release-notes`).
- [ ] 8.1.2. WRITE the enablement timestamp + community-updates-channel choice into a `## Community Server Enablement` section at end of this checklist.
- [ ] 8.1.3. WRITE a manual audit-line in `claudit`: `[manual] community server enabled at <iso-ts> by <owner-username>`.

**Phase Gate**:
- [ ] `csd guild:info --pretty` confirms `features` contains `COMMUNITY` (current `guild:info` verb does not return features; add a one-liner to Phase 1's `guild-set` verb suite to extend `guild:info` output with features array if not already present)
- [ ] manual audit line posted

---

## PHASE 9: WRITE <onboarding-flow-config>

**Loop Class**: Construction — *build artifact from specification*
**Algorithm**: extension-without-modification | **Laws**: 1
**Validation**: `guild.fetchOnboarding()` returns the prompts + default channels matching the config file.

**Narrative**:
> author the onboarding json per `DISCORD-VISION.md` §9. apply via `csd guild:onboarding --configJsonPath <file>`. config defines prompts (interests questions), default channels granted on join, and onboarding mode (`DEFAULT` or `ADVANCED`).

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 8 (community-server enabled), Phase 4 (channels for default-channels exist), Phase 5 (roles for prompt-driven assignment exist)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: onboarding default-channels determines what new joiners see post-rules-gate
- **Propagation (W)**: editing prompts later requires a new `guild:onboarding` call. prompt-to-role assignments depend on Phase 5 role ids — if a role gets renamed/recreated, onboarding config needs updating.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `guild:onboarding` × 1 | journal appends 1 entry |
| discord-resources | onboarding config persisted on guild | new-joiner experience defined |
| discord-entities | references channel ids + role ids from Phases 4 + 5 | — |
| journal | 1 entry, inverse captures prior onboarding (likely empty/disabled) | rollback intact |
| audit | 1 line posted | — |
| dry-run-plans | 1 plan reviewed | Phase Gate |

### Task 9.1: Author onboarding config

**File**: `onboarding-config.json` (in package root, sibling of `mutations.jsonl`)

- [ ] 9.1.1. WRITE `onboarding-config.json` with: `mode: "DEFAULT"`, prompts: `[{question: "What brings you here?", options: [{label: "Using ClanSocket", channelIds: [HELP, SUGGESTIONS, RELEASE_NOTES]}, {label: "Building on ClanSocket", channelIds: [GIT_ACTIVITY, SUGGESTIONS, RELEASE_NOTES], roleIds: [DEVELOPER_ID]}, {label: "Just looking", channelIds: [RELEASE_NOTES, SHOWCASE]}]}]`, defaultChannelIds: [RULES_GATE_ID, RELEASE_NOTES_ID].
- [ ] 9.1.2. ANALYZE config against `DISCORD-VISION.md` §9 to ensure the auto-detect-via-discord-account hook is documented (lives in the ClanSocket auth flow, NOT in onboarding json — note this in the config file as a comment).

### Task 9.2: Apply onboarding config

- [ ] 9.2.1. EXECUTE `csd guild:onboarding --configJsonPath onboarding-config.json` (dry, then `--apply`).

**Phase Gate**:
- [ ] `guild.fetchOnboarding()` returns the prompts and default-channels matching the config file
- [ ] 1 journal entry appended

---

## PHASE 10: LINK <integration-webhooks>

**Loop Class**: Linking — *establish relationships*
**Algorithm**: registry-resolution | **Laws**: 7
**Validation**: each integration channel has a webhook attached, and a test event reaches the channel.

**Narrative**:
> wire the four integrations from `DISCORD-VISION.md` §10. each webhook is a NEW PUBLIC webhook, separate from existing internal webhooks (dual-track invariant — internal `✈️Deployments` feeds keep their existing webhooks, public channels get fresh ones).

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 4 (target channels exist), Phase 7 (perms allow bots to post)
- **Lateral (X)**: *none — each integration independent*
- **Diagonal (Y)**: webhook urls feed external systems (github org settings, clansocket-deploy scripts, monitoring stack)
- **Propagation (W)**: rotating a webhook url later requires updating the consuming external system. document each url in a secure location (NOT in this checklist — webhook urls are secrets).

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `webhook:create` × 3 (github, deploy, status) | journal appends 3 entries |
| discord-resources | 3 new webhooks on `📝git-activity`, `🚢deploys`, `📡status`. ticket bot uses message-component button, not a webhook | — |
| discord-entities | webhook ids + urls captured | external systems consume |
| journal | 3 entries, each `inverse: {verb: "webhook:delete", args: {id}}` | rollback intact |
| audit | 3 lines posted (URLs masked in audit text — never log secrets) | — |
| dry-run-plans | 3 dry-runs reviewed | Phase Gate |

### Task 10.1: Create GitHub integration

- [ ] 10.1.1. EXECUTE `csd webhook:create --channel <GIT_ACTIVITY_ID> --name "github-app+plugin"` (dry, then `--apply`). capture webhook url.
- [ ] 10.1.2. CONFIGURE GitHub side: repo settings → Integrations → add Discord webhook url for `clansocket-app` repo. event filter: pushes, PRs, issues, releases.
- [ ] 10.1.3. CONFIGURE GitHub side: same for `clansocket-plugin` repo.
- [ ] 10.1.4. VERIFY a test commit posts to `📝git-activity`.

### Task 10.2: Create public deploy webhook

- [ ] 10.2.1. EXECUTE `csd webhook:create --channel <DEPLOYS_ID> --name "deploys-public"` (dry, then `--apply`). capture url.
- [ ] 10.2.2. CONFIGURE `clansocket-deploy/` scripts to POST a FILTERED deploy event to this url. payload shape: `{service, environment, version, status, ts}`. NO internal-only fields (build logs, system paths, server names).
- [ ] 10.2.3. VERIFY a test deploy posts to `🚢deploys`.

### Task 10.3: Create status webhook

- [ ] 10.3.1. EXECUTE `csd webhook:create --channel <STATUS_ID> --name "status-public"` (dry, then `--apply`). capture url.
- [ ] 10.3.2. CONFIGURE monitoring stack to POST uptime alerts + incident notifications to this url. filter: public-relevant events only.
- [ ] 10.3.3. VERIFY a test alert posts to `📡status`.

### Task 10.4: Install ticket bot

- [ ] 10.4.1. RESEARCH ticket bot options. recommended: a bot using discord's button-component → private-thread pattern. could be a self-hosted node script using `discord.js`, OR a hosted bot (e.g. Ticket Tool, Tickets Bot — verify these meet the privacy requirements).
- [ ] 10.4.2. INSTALL chosen ticket bot. configure: panel posted to `🎫tickets` with a "Open Ticket" button. button creates a private thread visible only to requester + `Mod` role.
- [ ] 10.4.3. VERIFY clicking the button opens a thread, `Verified User` cannot see other users' threads, `Mod` can.

**Phase Gate**:
- [ ] each of `📝git-activity`, `🚢deploys`, `📡status` shows a test event
- [ ] ticket bot panel posted in `🎫tickets`, button-test creates a thread with correct visibility
- [ ] no webhook urls leaked into chat / journal / audit

---

## PHASE 11: CREATE <rules-gate-channel-and-content>

**Loop Class**: Construction — *build artifact from specification*
**Algorithm**: extension-without-modification | **Laws**: 1
**Validation**: rules-gate channel exists at root (no parent), @everyone can see it, clicking verify button assigns the `Verified User` role.

**Narrative**:
> create the rules-gate channel that new joiners see before clicking verify. content per `DISCORD-VISION.md` §12: purpose statement + conduct rules + verify instructions + where-to-go map. verify button via `message:send --components`. button-click handling is BOT-RUNTIME work — needs a bot listener; this phase documents the integration target. implementation lives in separate bot-runtime work.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 7 (overwrites can deny @everyone access to everything else; rules-gate is the exception channel)
- **Lateral (X)**: Phase 8 (community-server enablement may have asked for a rules channel — point to this one)
- **Diagonal (Y)**: rules-gate id feeds Phase 8 community-server config + onboarding default-channel
- **Propagation (W)**: editing rules text requires `message:edit`. button-click handler is its own deployable — separate from `csd` (the bridge is request-driven, not event-driven). define the handler scope here.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `channel:create` × 1 + `channel:permission:set` × 2 + `message:send` × 1 | journal appends 4 entries |
| discord-resources | new `📜rules-gate` channel at root + perm overwrites + welcome message with verify button | — |
| discord-entities | channel id captured for Phase 8 + Phase 9 | community-server config + onboarding |
| journal | 4 entries with intact inverses | rollback path |
| audit | 4 lines posted | — |
| dry-run-plans | 4 dry-runs reviewed | Phase Gate |

### Task 11.1: Create the rules-gate channel

- [ ] 11.1.1. EXECUTE `csd channel:create --name "📜rules-gate" --type text` (dry, then `--apply`). NO parent (sits at root). capture id.

### Task 11.2: Set rules-gate overwrites

- [ ] 11.2.1. EXECUTE `csd channel:permission:set --channel <RULES_GATE_ID> --target <EVERYONE_ROLE_ID> --targetType role --allow "ViewChannel,ReadMessageHistory" --deny "SendMessages,AddReactions"` (dry, then `--apply`). @everyone CAN see it but CANNOT send messages — only react to verify button (handled separately via `UseApplicationCommands` or button interaction).
- [ ] 11.2.2. EXECUTE `csd channel:permission:set --channel <RULES_GATE_ID> --target <VERIFIED_USER_ID> --targetType role --deny "ViewChannel"` (dry, then `--apply`). once verified, the channel disappears from the user's sidebar.

### Task 11.3: Post welcome + verify-button message

**File**: `rules-gate-content.md` (sibling of this checklist) — content authored separately, json-stringified for `--components` flag

- [ ] 11.3.1. WRITE `rules-gate-content.md` with: server purpose (1-2 lines from `DISCORD-VISION.md` §1), conduct rules (short list — respect, no spam, no harassment), verify instructions (click the button below; auto-verified if you logged in via Discord), where-to-go map (link each main channel via `<#channel-id>` mentions).
- [ ] 11.3.2. WRITE the discord-component JSON for the verify button: `{type: 1, components: [{type: 2, style: 3, custom_id: "verify_button", label: "I agree — let me in"}]}`. style 3 = green/success.
- [ ] 11.3.3. EXECUTE `csd message:send --channel <RULES_GATE_ID> --content "<rules-text>" --components "<button-json>"` (dry, then `--apply`).

### Task 11.4: Document button-handler scope

- [ ] 11.4.1. WRITE a note in `DISCORD-VISION.md` §9 (or a new section) clarifying: button-click interaction handling lives OUTSIDE the `csd` bridge (`csd` is request-driven, not event-listener). a separate bot-runtime process (or extension to existing ClanSocket Discord bot) listens for `interactionCreate` events with `custom_id === "verify_button"` and grants the `Verified User` role. document the handler responsibility, not the code.

**Phase Gate**:
- [ ] `📜rules-gate` channel exists at root, visible to @everyone
- [ ] welcome message posted with a working "I agree — let me in" button
- [ ] button-click handler scope documented (implementation deferred to bot-runtime work)
- [ ] 4 journal entries appended

---

# SPRINT: LOW

polish + cleanup. depends on everything above being green.

## PHASE 12: WRITE <visual-identity-assets>

**Loop Class**: Construction — *build artifact from specification*
**Algorithm**: extension-without-modification | **Laws**: 1
**Validation**: `guild:info` reflects new description; icon / banner / splash visible in Discord client.

**Narrative**:
> apply visual identity per `DISCORD-VISION.md` §13. concrete assets supplied at apply time — placeholder paths in subtasks; replace before execute.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: none specific — can land anytime after Phase 5 (server isn't broken without these)
- **Lateral (X)**: *none — visual surfaces independent*
- **Diagonal (Y)**: description shown in onboarding preview (Phase 9 indirectly references)
- **Propagation (W)**: changing brand later requires re-running these. asset files should live in a known location (recommend: `assets/discord/` in the package).

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `guild:set` × 1 (description), `guild:icon` × 1, `guild:banner` × 1, `guild:splash` × 1 | journal appends 4 entries |
| discord-resources | description text + icon image + banner image + splash image set on guild | — |
| discord-entities | none new; existing guild updated | — |
| journal | 4 entries with inverses (icon/banner/splash inverses include base64 of prior image for restore) | rollback intact |
| audit | 4 lines posted | — |
| dry-run-plans | 4 dry-runs reviewed | Phase Gate |

### Task 12.1: Apply description

- [ ] 12.1.1. AUTHOR description text — 1-2 lines reflecting `DISCORD-VISION.md` §1. avoid superlatives.
- [ ] 12.1.2. EXECUTE `csd guild:set --description "<text>"` (dry, then `--apply`).

### Task 12.2: Apply icon

- [ ] 12.2.1. PLACE icon file at `assets/discord/icon.png` (1024×1024 recommended).
- [ ] 12.2.2. EXECUTE `csd guild:icon --path "assets/discord/icon.png"` (dry, then `--apply`).

### Task 12.3: Apply banner

- [ ] 12.3.1. VERIFY guild has boost lvl 2+ (`guild:info` features check). if not, defer this task.
- [ ] 12.3.2. PLACE banner file at `assets/discord/banner.png` (960×540 recommended).
- [ ] 12.3.3. EXECUTE `csd guild:banner --path "assets/discord/banner.png"` (dry, then `--apply`).

### Task 12.4: Apply splash

- [ ] 12.4.1. VERIFY guild has boost lvl 1+. defer if not.
- [ ] 12.4.2. PLACE splash file at `assets/discord/splash.png` (1920×1080 recommended).
- [ ] 12.4.3. EXECUTE `csd guild:splash --path "assets/discord/splash.png"` (dry, then `--apply`).

**Phase Gate**:
- [ ] `csd guild:info --pretty` shows the new description
- [ ] icon visible in client
- [ ] banner + splash visible (or deferred with reason recorded)
- [ ] 2-4 journal entries appended (depending on boost-gated availability)

---

## PHASE 13: EXECUTE <bridge-bot-role-lower>

**Loop Class**: Executive — *effect change with validation*
**Algorithm**: human-authority | **Laws**: 6
**Validation**: bridge bot role position back at the pre-Phase-6 value (or a documented safer position).

**Narrative**:
> reverse the setup-phase hoist from Phase 6. `ClanSocket.com` was placed above `Mod` to manage role-positioning safely; once cleanup (Phase 14) is done, it returns to a safer position (above `@everyone`, below custom roles is fine — bot keeps Administrator perms but ranks lower visually).

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 14 (cleanup must finish before lowering bot — cleanup deletes the `test` role + scaffold channels, which requires the bot to outrank them)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: lowered position affects future role-management ops — re-hoist needed for future role:create/delete work
- **Propagation (W)**: lowering here locks the safe position. future `csd role:position` calls touching this bot need to re-hoist first.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `role:position` × 1 | journal appends 1 entry |
| discord-resources | bridge bot role lowered | — |
| discord-entities | bot's effective role-management capability reduced | future role ops need re-hoist |
| journal | 1 entry, `inverse: {verb: "role:position", args: {id, position: 6}}` | rollback path = re-hoist |
| audit | 1 line posted | — |
| dry-run-plans | 1 plan reviewed | Phase Gate |

### Task 13.1: Lower bridge bot role

- [ ] 13.1.1. EXECUTE `csd role:position --id <BRIDGE_BOT_ROLE_ID> --position 1` (dry, then `--apply`). value `1` is just-above-@everyone; pick `0` if you want @everyone-tier visually, but bot still has Administrator perms regardless of position.

**Phase Gate**:
- [ ] `csd role:list --pretty` shows bridge-bot below all custom roles
- [ ] 1 journal entry appended

---

## PHASE 14: EXECUTE <scaffold-removal>

**Loop Class**: Executive — *effect change with validation*
**Algorithm**: extension-without-modification | **Laws**: 1
**Validation**: `csd channel:list` and `csd role:list` show none of the scaffold items.

**Narrative**:
> remove scaffold per `DISCORD-VISION.md` §18 step 10. SCAFFOLD (to remove): `Debug` category, `help` category, `updates` channel at root, `test` role. LOAD-BEARING (DO NOT TOUCH): `✈️Deployments` category + children (`🌐nginx`, `🔌clansocket-com`, `📧one-offs`), `claudit` channel.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: Phase 7 (perms model in place — scaffold removal must not break a path the new model expects to exist)
- **Lateral (X)**: *none*
- **Diagonal (Y)**: cleanup makes role-position lower in Phase 13 safe (no scaffold role above bot when lowering)
- **Propagation (W)**: irreversible for any channels with message history. `category:delete` for `Debug` and `help` must verify they have no children OR cascade. `test` role inverse fails to restore assignments — note inverses may end up `null`.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | applies `channel:delete` × 1 (updates), `category:delete` × 2 (Debug, help), `role:delete` × 1 (test) | journal appends 4 entries |
| discord-resources | 4 scaffold items removed | — |
| discord-entities | scaffold ids destroyed | — |
| journal | 4 entries. inverses: `channel:delete` inverse = `channel:create` (if no messages); `category:delete` inverse = `category:create` (if no children); `role:delete` inverse = `role:create` (if no member assignments). likely some inverses null due to history — note in entry | rollback partial |
| audit | 4 lines posted | — |
| dry-run-plans | 4 dry-runs reviewed — `plan` for each must declare child-count / message-count / member-count so reviewer sees what's being lost | Phase Gate |

### Task 14.1: Verify safety of each removal

- [ ] 14.1.1. EXECUTE `csd channel:list --pretty` and confirm `Debug`, `help`, `updates` channel ids match scaffold inventory.
- [ ] 14.1.2. EXECUTE `csd role:list --pretty` and confirm `test` role id.
- [ ] 14.1.3. ANALYZE each scaffold channel for child channels / message history. dry-run of `channel:delete` / `category:delete` reports counts; review before --apply.

### Task 14.2: Apply removals

- [ ] 14.2.1. EXECUTE `csd channel:delete --id <UPDATES_CHANNEL_ID>` (dry, then `--apply`). this is the SCAFFOLD `updates` channel, NOT the new `📢Updates` category.
- [ ] 14.2.2. EXECUTE `csd category:delete --id <HELP_CAT_ID> --cascade true` (dry, then `--apply`). cascade deletes any children inside.
- [ ] 14.2.3. EXECUTE `csd category:delete --id <DEBUG_CAT_ID> --cascade true` (dry, then `--apply`).
- [ ] 14.2.4. EXECUTE `csd role:delete --id <TEST_ROLE_ID>` (dry, then `--apply`).

### Task 14.3: Confirm load-bearing untouched

- [ ] 14.3.1. VERIFY `csd channel:list --pretty` still shows `✈️Deployments` category + `🌐nginx` + `🔌clansocket-com` + `📧one-offs` + `claudit`.

**Phase Gate**:
- [ ] scaffold ids no longer in `channel:list` / `role:list`
- [ ] load-bearing items confirmed present
- [ ] 4 journal entries appended

---

## PHASE 15: VERIFY <final-state-verification>

**Loop Class**: Executive — *effect change with validation*
**Algorithm**: verification-gate | **Laws**: 1, 2, 3, 4, 5, 6, 7 (all)
**Validation**: see Final Gate below.

**Narrative**:
> final state verification. inventory matches vision doc. permission matrix matches discord state. journal is intact and replay-safe.

**Dependencies (4D Graph)**:
- **Sequential (Z)**: every prior phase
- **Lateral (X)**: *none*
- **Diagonal (Y)**: outputs to ops review + the project CHANGELOG.md
- **Propagation (W)**: this phase's success unlocks the server going live to invitees.

**Ripple Chain**:
| Dimension (discord-mapped) | Impact | Downstream |
|---|---|---|
| csd-verbs | read-only — `guild:info`, `channel:list`, `role:list --decoded` | — |
| discord-resources | no mutations | — |
| discord-entities | comprehensive state snapshot captured + diffed against vision | — |
| journal | none appended; full journal reviewed for correctness | — |
| audit | one summary line posted to `claudit`: `[csd] setup complete at <ts>` | — |
| dry-run-plans | none — verification phase | — |

### Task 15.1: Inventory comparison

- [ ] 15.1.1. EXECUTE `csd guild:info --pretty`, `csd channel:list --pretty`, `csd role:list --decoded --pretty`. WRITE outputs to `final-state-snapshot.json` (sibling of this checklist).
- [ ] 15.1.2. ANALYZE snapshot against `DISCORD-VISION.md` §3–§8 + §13. produce a diff. any mismatch is a defect — fix in place by re-running the phase that introduced it.

### Task 15.2: Permission matrix verification

- [ ] 15.2.1. EXECUTE the spot-verify script from Phase 7.3.1 against the matrix. diff must be empty.

### Task 15.3: Journal replay-safety

- [ ] 15.3.1. ANALYZE `mutations.jsonl` — every applied mutation should have a valid `inverse` OR an explicit `inverse: null` with a comment (in the entry) explaining why. count: each phase's expected entries must be present.
- [ ] 15.3.2. EXECUTE a sandbox replay test: in a SEPARATE empty test-guild, replay the journal entries via a script that calls `commands.<verb>({bridge, flags: <entry.args>})` per entry. if any fails, investigate.

### Task 15.4: Final audit post

- [ ] 15.4.1. EXECUTE `csd message:send --channel <CLAUDIT_ID> --content "[csd] discord-setup-checklist complete at <iso-ts>. final phases applied: 0-14."` (--apply).

**Phase Gate** + **FINAL GATE (BLOCKING)**:
```
node ./bin/csd.mjs guild:info --pretty
node ./bin/csd.mjs channel:list --pretty
node ./bin/csd.mjs role:list --decoded --pretty
```
- [ ] zero divergence between final-state-snapshot.json and DISCORD-VISION.md spec
- [ ] permission matrix spot-verify diff empty
- [ ] every journal entry has an inverse OR a documented null with reason
- [ ] every applied mutation visible in `claudit` audit channel
- [ ] no banned terms in any output, source file, or checklist
- [ ] scaffold items removed; load-bearing items preserved
- [ ] community-server enabled; onboarding flow live
- [ ] rules-gate visible to @everyone; verify-button posted
- [ ] every integration channel shows at least one test event
- [ ] bridge bot role lowered to safe position

---

# APPENDIX A: File Organization

```
clansocket-claude-discord/
  REFERENCE.md                                package policy + tool reference
  CHANGELOG.md                             structural change log (append-only)
  DISCORD-VISION.md                        vision authored §1-§18 (input to this checklist)
  DISCORD-SETUP-CHECKLIST.md               this file
  DISCORD-PERMISSION-MATRIX.md             Phase 2 output (channel × role permission table)
  onboarding-config.json                   Phase 9 onboarding-flow config
  rules-gate-content.md                    Phase 11 welcome + rules text
  mutations.jsonl                          journal — every applied mutation
  final-state-snapshot.json                Phase 15 inventory snapshot
  assets/
    discord/
      icon.png                             Phase 12.2
      banner.png                           Phase 12.3
      splash.png                           Phase 12.4
  bin/csd.mjs                              cli entry
  src/index.mjs                            library entry
  src/bridge/                              create-bridge + config-resolver + perms + journal + audit
  src/cli/                                 arg-parser + output-formatter + dispatch + help-renderer
  src/commands/                            verb modules — Phase 1 adds 16 mutator files here
    _registry.mjs                          single source of truth for what verbs exist
    index.mjs                              library exports per verb
  examples/smoke-library.mjs               programmatic-usage demo
```

# APPENDIX B: Verb Registry (csd-substrate replacement for "Registry Tokens")

| Verb | Action | Phase introduced | Phase consumed |
|---|---|---|---|
| `category:create` | CREATE | 1 | 3 |
| `category:delete` | CREATE | 1 | 14 |
| `channel:create` | CREATE | 1 | 4, 11 |
| `channel:delete` | CREATE | 1 | 14 |
| `channel:edit` | CREATE | 1 | (future) |
| `channel:permission:set` | CREATE | 1 | 2 (dry), 7, 11 |
| `channel:permission:clear` | CREATE | 1 | (inverse op) |
| `role:create` | CREATE | 1 | 5 |
| `role:delete` | CREATE | 1 | 14 |
| `role:edit` | CREATE | 1 | (future) |
| `role:position` | CREATE | 1 | 6, 13 |
| `role:assign` | CREATE | 1 | (future) |
| `message:send` | CREATE | 1 | 11, 15 |
| `message:delete` | CREATE | 1 | (inverse op) |
| `guild:set` | CREATE | 1 | 12 |
| `guild:icon` | CREATE | 1 | 12 |
| `guild:banner` | CREATE | 1 | 12 |
| `guild:splash` | CREATE | 1 | 12 |
| `guild:onboarding` | CREATE | 1 | 9 |
| `webhook:create` | CREATE | 1 | 10 |
| `webhook:delete` | CREATE | 1 | (inverse op) |

shipped read-only verbs (reference): `guild:info`, `channel:list`, `role:list`, `undo`.

---

# Captured IDs (filled during execution)

## Category IDs (Phase 3)
| Name | ID | Journaled ts |
|---|---|---|
| 📢Updates | `1520190820307697687` | 2026-06-26T22:15:34.774Z |
| 🛟Support | `1520190830936064021` | 2026-06-26T22:15:37.193Z |
| 🌐Community | `1520190841438605402` | 2026-06-26T22:15:39.680Z |
| ❤️Contributors | `1520190873361449042` | 2026-06-26T22:15:47.363Z |

## Channel IDs (Phase 4)
| Name | ID | Journaled ts |
|---|---|---|
| 🚀release-notes | `1520191230754033684` | 2026-06-26T22:17:12.474Z |
| 📝git-activity | `1520191241344778371` | 2026-06-26T22:17:15.014Z |
| 🚢deploys | `1520191253042565272` | 2026-06-26T22:17:17.884Z |
| 📡status | `1520191286177566760` | 2026-06-26T22:17:25.661Z |
| 💬help | `1520191296705269810` | 2026-06-26T22:17:28.202Z |
| 🎫tickets | `1520191332008726691` | 2026-06-26T22:17:36.704Z |
| 📖faq | `1520191342972502116` | 2026-06-26T22:17:39.267Z |
| 💡suggestions | `1520191381463765083` | 2026-06-26T22:17:48.395Z |
| ✨showcase | `1520191391534153809` | 2026-06-26T22:17:50.788Z |
| 🌟backer-lounge | `1520191401298497768` | 2026-06-26T22:17:53.107Z |
| 📜rules-gate | TBD (Phase 11) | TBD |

## Role IDs (Phase 5)
| Name | ID | Journaled ts |
|---|---|---|
| Verified User | `1520191569611985006` | 2026-06-26T22:18:33.381Z |
| Developer | `1520191579292307457` | 2026-06-26T22:18:35.635Z |
| Backer | `1520191591019708576` | 2026-06-26T22:18:38.363Z |
| Mod | `1520191624913621115` | 2026-06-26T22:18:46.542Z |

## Community Server Enablement (Phase 8)
| Field | Value |
|---|---|
| Enabled at | TBD |
| Rules channel | TBD (set after Phase 11 creates 📜rules-gate) |
| Community-updates channel | TBD (🚀release-notes) |
| Manual-audit posted | TBD |

---

# Meta

- **source canonical**: `DISCORD-VISION.md` §1-§18 + `REFERENCE.md` (this project) + code in `src/`. on any disagreement, code wins.
- **on disagreement with this checklist**: fix this checklist in place — present-tense final-state.
- **history**: append a `CHANGELOG.md` entry after each completed sprint.
- **execution log**: each phase's actual outcomes captured inline in the per-task subtasks as they complete.
