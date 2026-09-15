# DISCORD-PERMISSION-MATRIX

source of truth for Phase 7 (`csd channel:permission:set` per cell). every non-`INHERIT` cell becomes one applied overwrite.

derived from `DISCORD-VISION.md` §3 (categories), §4-§7 (channels per category), §8 (role hierarchy). matrix uses additive role-stacking: a member with Mod has Verified User + Mod overwrites both active. Verified User is the baseline post-rules-gate access role.

---

## profile shorthand

each profile collapses a perm-name set into a label, so the matrix stays readable. when applied, each profile expands to the listed `allow` perms (no `deny` unless noted).

| profile | allow perm names | use case |
|---|---|---|
| `HIDDEN` | (deny) `ViewChannel` | channel hidden from this role |
| `READ` | `ViewChannel, ReadMessageHistory, AddReactions, UseExternalEmojis, UseExternalStickers` | sees + reacts but cannot post |
| `POST` | `READ` + `SendMessages, EmbedLinks, AttachFiles, UseApplicationCommands` | full standard posting |
| `FORUM` | `READ` + `CreatePublicThreads, SendMessagesInThreads, EmbedLinks, AttachFiles` | forum-channel posting (creates threads) |
| `MOD` | `POST` + `ManageMessages, ManageThreads, ManageWebhooks` | mod-tier channel ops |
| `RULES_GATE` | (allow) `ViewChannel, ReadMessageHistory` + (deny) `SendMessages, AddReactions, CreatePublicThreads, SendMessagesInThreads` | rules-gate channel for unverified |
| `INHERIT` | (no overwrite) | role gets whatever the channel/category baseline provides |

---

## main matrix — channels × human roles

bot rows in separate section below.

| Channel | @everyone | Verified User | Developer | Backer | Mod |
|---|---|---|---|---|---|
| `📜rules-gate` (root) | `RULES_GATE` | `HIDDEN` | `INHERIT` | `INHERIT` | `INHERIT` |
| `📢Updates` (category) | `HIDDEN` | `READ` | `INHERIT` | `INHERIT` | `MOD` |
| `🚀release-notes` | `INHERIT` (synced) | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` |
| `📝git-activity` | `INHERIT` (synced) | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` |
| `🚢deploys` | `INHERIT` (synced) | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` |
| `📡status` | `INHERIT` (synced) | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` |
| `🛟Support` (category) | `HIDDEN` | `READ` | `INHERIT` | `INHERIT` | `MOD` |
| `💬help` | `INHERIT` (synced) | `POST` | `INHERIT` | `INHERIT` | `INHERIT` |
| `🎫tickets` | `INHERIT` (synced) | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` |
| `📖faq` | `INHERIT` (synced) | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `POST` |
| `🌐Community` (category) | `HIDDEN` | `READ` | `INHERIT` | `INHERIT` | `MOD` |
| `💡suggestions` (forum) | `INHERIT` (synced) | `FORUM` | `INHERIT` | `INHERIT` | `INHERIT` |
| `✨showcase` | `INHERIT` (synced) | `POST` | `INHERIT` | `INHERIT` | `INHERIT` |
| `❤️Contributors` (category) | `HIDDEN` | `HIDDEN` | `HIDDEN` | `READ` | `READ` |
| `🌟backer-lounge` | `INHERIT` (synced) | `INHERIT` (synced) | `INHERIT` (synced) | `POST` | `MOD` |
| `✈️Deployments` (category) [load-bearing] | `HIDDEN` | `HIDDEN` | `HIDDEN` | `HIDDEN` | `HIDDEN` |
| `🌐nginx` | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` | `INHERIT` |
| `🔌clansocket-com` | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` | `INHERIT` |
| `📧one-offs` | `INHERIT` (synced) | `INHERIT` | `INHERIT` | `INHERIT` | `INHERIT` |
| `claudit` [load-bearing] | `HIDDEN` | `HIDDEN` | `HIDDEN` | `HIDDEN` | `READ` |

load-bearing channels per `DISCORD-VISION.md` §18 — @everyone HIDDEN applied defensively (REVIEWED + APPROVED). Mod READ on `claudit` for transparency (REVIEWED + APPROVED).

---

## cell rationale

### `📜rules-gate`
- `@everyone: RULES_GATE` — visible + readable so unverified members can see rules; deny send/react so they can't spam. button-click verification handled via interaction (button doesn't need SendMessages perm).
- `Verified User: HIDDEN` — once verified, the channel disappears from sidebar (no longer needs to see it).

### `📢Updates` category + children
- `@everyone: HIDDEN` (cat) — unverified members can't see any update feeds.
- `Verified User: READ` (cat) — verified members see all feeds, can react.
- children = synced — inherit category overwrites. no further per-channel changes.
- `Mod: MOD` (cat) — mods can manage messages (delete spam, pin important posts).

### `🛟Support` category + children
- `@everyone: HIDDEN` (cat) — support is verified-only.
- `Verified User: READ` (cat) — sees everything by default.
- `💬help: POST` — can ask questions.
- `🎫tickets: INHERIT (READ from cat)` — can see + click the open-ticket button (interaction doesn't need SendMessages). thread-creation handled by ticket bot, not user message.
- `📖faq: READ-only from cat sync` — only Mods can `POST` here.
- `Mod: MOD` (cat) + `POST` on `📖faq` — mods curate FAQ + moderate help.

### `🌐Community` category + children
- `@everyone: HIDDEN` (cat) — community gated to verified.
- `Verified User: READ` (cat) + `FORUM` on `💡suggestions` + `POST` on `✨showcase`.
- `Mod: MOD` (cat) — moderate threads + posts.

### `❤️Contributors` category + `🌟backer-lounge`
- `@everyone, Verified User, Developer: HIDDEN` (cat) — backer-only territory.
- `Backer: READ` (cat) + `POST` on `🌟backer-lounge` — backers see + post.
- `Mod: READ` (cat) + `MOD` on `🌟backer-lounge` — mods moderate but no exclusive Mod-only sub-channel.

### `✈️Deployments` category + children [load-bearing]
- ALL human roles `HIDDEN` (cat). category is internal ops-feed for owner only.
- children synced. existing bot webhooks posting here keep working (bots use their managed-role baseline perms, not @everyone).
- ⚠ REVIEW: confirm current state. if @everyone currently has implicit access (no explicit deny), applying `HIDDEN` is a new defensive overwrite.

### `claudit` [load-bearing]
- ALL human roles except `Mod` → `HIDDEN`. audit channel shows every `csd` mutation; sensitive to non-mod eyes.
- `Mod: READ` — transparency for mod team about bot actions.
- ⚠ REVIEW: confirm intent — should Mod see audit posts, or owner-only?

---

## bot rows

bots have role-baseline perms attached to their managed role. per-channel overwrites are NEEDED only when a channel denies @everyone something the bot must do.

| Bot (managed role) | role-baseline | per-channel overwrites needed |
|---|---|---|
| `ClanSocket.com` (bridge bot) | Administrator | none — Administrator overrides every deny. operates anywhere. |
| `Bane Bot` | bitfield `1103538236470` (significant set) | unknown scope — needs audit. flag below. |
| `Buy Me a Coffee Bot` | bitfield `268435459` (small set: SendMessages, ViewChannel, ReadMessageHistory + management bits) | needs ViewChannel + SendMessages on `🌟backer-lounge` to announce new backers there. |

bot overwrites to apply: **none**. existing bots stay scoped to their existing duties (`✈️Deployments` category). no per-channel overwrites needed on new channels. (REVIEWED + APPROVED.)

---

## bridge-bot Administrator note

`ClanSocket.com` has Administrator role-baseline → bypasses every channel deny. this is intentional for the duration of setup (every `csd` verb runs as this bot). Phase 13 lowers the bot's role POSITION but does NOT remove Administrator — position controls only what roles the bot can manage, not channel access. if Administrator is too broad post-setup, a Phase 13+1 (not yet planned) could scope down the bot's perms to a curated set.

---

## scope summary

per-cell overwrite count (Phase 7 will apply this many `channel:permission:set` calls):

| Cell type | count |
|---|---|
| `RULES_GATE` (special) | 1 |
| `HIDDEN` (category-level @everyone denies) | 4 |
| `HIDDEN` (load-bearing — REVIEW) | 2 |
| `HIDDEN` (Verified User category-denies for Contributors) | 3 |
| `HIDDEN` (Mod on claudit denies) | 4 |
| `READ` (Verified User cat baselines) | 3 |
| `READ` (Backer + Mod on Contributors cat) | 2 |
| `READ` (Mod on claudit) | 1 |
| `POST` (Verified User specifics: help + showcase) | 2 |
| `POST` (Backer on backer-lounge) | 1 |
| `POST` (Mod on faq) | 1 |
| `FORUM` (Verified User on suggestions) | 1 |
| `MOD` (Mod cat baselines for Updates, Support, Community) | 3 |
| `MOD` (Mod on backer-lounge) | 1 |
| `POST` (Verified User on rules-gate? no — RULES_GATE covers it) | 0 |
| Bot overwrites (Buy Me a Coffee Bot → backer-lounge) | 1 |
| **TOTAL non-INHERIT overwrites** | **~30 ± a few based on review items** |

---

## review items (RESOLVED)

1. **load-bearing @everyone HIDDEN on `✈️Deployments` + `claudit`**: ✅ APPROVED. apply defensive denies.
2. **`Mod` access to `claudit`**: ✅ APPROVED `Mod: READ`.
3. **existing bots scope**: ✅ APPROVED neither needs new overwrites. (`Bane Bot` + `Buy Me a Coffee Bot` stay scoped to existing duties.)
4. **Developer role overlays**: ✅ APPROVED `INHERIT` everywhere (developer is a self-identification role, no extra channel perms).
5. **Backer auto-grant on join**: handled procedurally outside the matrix (BMC integration → bot grants Backer role on support event; out of csd scope).
6. **emoji choices**: ✅ APPROVED placeholders as drafted.

---

## dry-run captures (Phase 2.3.1 will append here)

after Phase 7's per-cell dry-runs execute, each plan's JSON captures here next to its matrix cell for reviewer diff. format:

```
### dry-run for: ❤️Contributors / @everyone / HIDDEN
csd channel:permission:set --channel <CONTRIBUTORS_ID> --target <EVERYONE_ROLE_ID> --targetType role --deny ViewChannel
→ plan: { action, channelName, targetId, denyNames: ["ViewChannel"], priorAllow: null, priorDeny: null }
```

---

## reviewed

**by**: owner (via AskUserQuestion sign-off)
**at**: 2026-06-27
**status**: APPROVED — items 1-6 resolved above. matrix locks the spec for Phase 7.
