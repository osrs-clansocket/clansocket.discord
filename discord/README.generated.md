<!-- govlab.docs: generated from _manifest.json — edit the manifest, run "npm run docs:generate"; do not edit this generated file. -->

# claude-discord-bridge

<!-- concern:overview -->

## Purpose

Two surfaces over one source of truth. The CLI is `csd <verb> [--flags]`, with `csd-listener` for the interaction-handler runtime and `csd-inspect` for the live inspector; the library is `createBridge` plus one exported function per verb from `src/index.ts`. Every verb is one file under `src/commands/`, registered in the registry there — the only authoritative list of what exists — and a mutator exports `plan()` and `apply()` while a read-only verb exports `run()`. The dispatcher under `src/cli/` decides read versus mutate and dry versus apply, appends each applied mutation to the guild-scoped journal with its inverse, and posts the audit embed. `apply`, `patch` and `preset:swap` converge a guild on a declarative `discord-server.json`; `state:snapshot` and `state:extract` read the live guild back out. The tree carries its own `CLAUDE.md`, onboarding and permission-matrix documents, and its own lint stack under `code-quality/`.
<!-- /concern:overview -->

<!-- concern:use -->

## When to use

- Managing the ClanSocket Discord guild — channels, roles, threads, webhooks, tickets — from a script or from an assistant, with a plan shown before anything changes.
- Converging a guild on a declared configuration and reading its state back as JSON.
- Undoing the most recent applied mutation from its journaled inverse.

## When NOT to use

- The Discord bot that serves clan members at runtime — that is the app's own Discord runtime; this bridge administers the guild, it does not answer members.
- Interaction handling beyond the listener runtime; that is bot-runtime work outside this CLI's scope.
- Anything with `DESTRUCTIVE_POSTURE=yolo` on the production guild without a stated reason; the posture is a local convenience.

<!-- /concern:use -->

<!-- concern:charts -->

## Architecture charts

Auto-generated structure, logical-flow, and dependency diagrams derived from the source AST live in [_generated.module-info/mermaid-charts.generated.md](./_generated.module-info/mermaid-charts.generated.md).
<!-- /concern:charts -->

<!-- concern:install -->

## Install

A member of the workspace root's `workspaces` list. `discord.js` and `dotenv` are declared here and not yet hoisted; the tree installs with `npm install` in this directory. Node 20 or later.

## Quick start

```sh EXAMPLE: Verify the bot can see the guild
cd clansocket.project/clansocket-claude-discord
cp .env.template .env   # DISCORD_BOT_TOKEN, DISCORD_GUILD_ID, optional audit channel
npm run csd -- guild:info --pretty
```

```sh EXAMPLE: Plan a mutation, then apply it and undo it
npm run csd -- channel:create --name general --type text          # dry run: prints the plan
npm run csd -- channel:create --name general --type text --apply  # journals + audits
npm run csd -- undo --apply
```

<!-- /concern:install -->

<!-- concern:api -->

## API

- `interface AuditPayload`
- `function auditPost(bridge: any, payload: AuditPayload, opts?: AuditPostOptions): Promise<{ posted: boolean; reason?: never; } | { posted: boolean; reason: any; }>`
- `function createBridge(input?: Record<string, any>): { … }`
- `function decodePermissions(bitfield: any): ("CreateInstantInvite" | "KickMembers" | "BanMembers" | "Administrator" | "ManageChannels" | "ManageGuild" | "AddReactions" | "ViewAuditLog" | "PrioritySpeaker" | ... 43 more ... | "BypassSlowmode")[]`
- `function defineHandler(mod: HandlerModule): HandlerModule`
- `function defineVerb(mod: VerbModule): VerbModule`
- `function encodePermissions(input: any): bigint`
- `function getHandler(customId: string): HandlerModule | undefined`
- `function getHandlerRegistry(): Map<string, HandlerModule>`
- `function getVerb(name: string): VerbModule | undefined`
- `function getVerbRegistry(): Map<string, VerbModule>`
- `interface HandlerContext`
- `interface HandlerMeta`
- `interface HandlerModule`
- `interface HandlerResult`
- `function journalAppend(entry: Record<string, any>, opts?: JournalOptions): Record<string, any>`
- `function journalLocation(opts?: JournalOptions): string`
- `function listHandlers(): HandlerModule[]`
- `function listPermissionNames(): string[]`
- `function listVerbs(): VerbModule[]`
- `function loadVerbs(): Promise<void>`
- `type Mode = "preset" | "patch" | "legacy"`
- `interface Orphan`
- `interface PatchEntryMarker`
- `interface Policy`
- `function pruneRefs(refMap: RefMap, live: LiveState): RefMap`
- `function readJournal(opts?: JournalOptions): any[]`
- `function readLastUndoable(opts?: JournalOptions): any | null`
- `function readRefs(opts?: RefsOptions): RefMap | null`
- `interface RefMap`
- `function refsLocation(opts?: RefsOptions): string`
- `function resolveConfig(input?: Record<string, any>): Readonly<{ … }>`
- `const VALID_POSTURES: string[]`
- `interface VerbApplyContext`
- `interface VerbApplyResult`
- `interface VerbContext`
- `interface VerbFlag`
- `interface VerbMeta`
- `interface VerbModule`
- `function writeRefs(refMap: RefMap, opts?: RefsOptions): void`

<!-- /concern:api -->

<!-- concern:config -->

## Configuration

`.env` at the module root: `DISCORD_BOT_TOKEN` and `DISCORD_GUILD_ID` required; `DISCORD_AUDIT_CHANNEL_ID`, `DISCORD_OWNER_USER_ID`, `DESTRUCTIVE_POSTURE` (`strict` | `yolo`) and `BRIDGE_LOG_LEVEL` optional; any flag overrides its variable. `discord-server.json` is the declarative guild configuration and carries the `brand` block the audit embeds use. State files `.csd-refs.<guildId>.json` and `mutations.<guildId>.jsonl` are guild-scoped.
<!-- /concern:config -->

<!-- concern:deps -->

## Dependencies

- `discord.js`
- `dotenv`

<!-- /concern:deps -->

<!-- concern:ai-context -->

## AI context

- Mutators dry-run by default; nothing changes on Discord without `--apply`, and `--dry` forces a plan even under the `yolo` posture.
- The journal stores the inverse and `undo` dispatches it through the registry; a verb whose mutation is irreversible sets `inverse: null` and undo skips it.
- Permissions are named, never bitfields, at every verb boundary; `encodePermissions` does the conversion.
- The bot manages only roles strictly below its own highest role; hoist its role before topology work.
- The registry under `src/commands/` is the list of truth for what verbs exist; the surface catalogue in the tree's `CLAUDE.md` marks shipped versus open but the registry decides.

<!-- /concern:ai-context -->

<!-- concern:domains -->

## Domains

The software domains this package serves — declared in `_manifest.json` `domains`, from the controlled two-tier `@govlab/docs` software-domain vocabulary (`meta → sub`):

- **ai** — agents-orchestration
- **communication** — chat
- **security** — audit-logging

<!-- /concern:domains -->

<!-- concern:quality-governance -->

## Quality governance

The quality concepts governing this package — declared in `_manifest.json` `governedBy`, or, for a lint package, derived from the canonical concepts its own rules enforce — resolved from the `@govlab/quality-relations` canonical catalog. Each maps to the custom lint rules that enforce it:

- **duplicate-code** — _complexity_
- **separation-of-concerns** — _complexity_
- **type-safety** — _correctness_

<!-- /concern:quality-governance -->

<!-- concern:disposal -->

## Disposal

- Delete the bot's token in the Discord developer portal, then remove the `workspaces` entry, the manifest and the tree together.
- The journal files are the only record of applied mutations; extract what a later reader needs before deleting them.

<!-- /concern:disposal -->

<!-- concern:metrics -->

---

stable · 40 exports · 2 deps · 0 principles · 3 concepts
<!-- /concern:metrics -->

<!-- govlab.docs:footer changed="2026-12-21T20:17:21.781Z" -->

_Last generated: December, 21 2026 - 20:18 | Last changed: December, 21 2026 - 20:17_
