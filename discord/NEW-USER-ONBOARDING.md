# NEW-USER-ONBOARDING

interactive script Claude follows when a user invokes `csd` for the first time. PAG-style — phased, with `AskUserQuestion` gates between phases. tailors to the user's experience level (Discord-savvy / not / partially).

**read once at the start of the new-user path. do NOT dump the whole script as a wall of text. execute one phase per Claude turn. each phase ends with an `AskUserQuestion` checkpoint that decides the next phase.**

---

## Phase 1 — what this tool is (1 message, then gate)

deliver this verbatim or very close, then gate:

> `csd` is a CLI that lets me (the AI) manage your Discord server on your behalf. you describe what you want; I execute via the bot.
>
> three guarantees:
> 1. **dry-run by default** — every destructive action previews before applying. nothing happens until you confirm.
> 2. **journaled + undoable** — every applied change records to `mutations.jsonl`. `csd undo --apply` reverses the last change.
> 3. **branded audit trail** — every action posts an embed to your designated audit channel with what changed.
>
> one bot, one server. you tell me what you want done; I figure out the right verbs to call.

then `AskUserQuestion`:

> **header**: "Discord experience"
> **question**: "How familiar are you with Discord server administration?"
> **options**:
> - "Expert — I run servers and know permissions, roles, channels, threads, automod inside out" → go to Phase 2 fast-track
> - "Comfortable — I've set up servers before but I'm not deep on perms" → go to Phase 2 standard
> - "New to admin — I use Discord but never set up a server" → go to Phase 2 explain-as-we-go
> - "Just want to do one thing, skip the rest" → ask what, do it, exit onboarding

route by answer. don't repeat the tour for experts.

---

## Phase 2 — what you can ask me to do (1 message, then gate)

deliver based on the experience-level route from Phase 1.

**Expert / Comfortable** — single tight message:

> ask me in plain English. these are the verb families I can drive:
>
> - **server setup**: "set up a server with categories for Updates, Support, Community" → I design + apply
> - **single ops**: "create channel #releases under Updates", "rename role X to Y", "give backer role to user 12345"
> - **tickets**: "open a private support ticket for user X about Y" / "close ticket thread Z"
> - **forums**: "add a 'feature' tag to #suggestions", "pin this thread as guidelines"
> - **announcements**: "convert #releases to an announcement channel" (other servers can follow it)
> - **audit**: "audit my server for stale perms / orphan webhooks / dangerous overrides"
> - **backup + restore**: "snapshot current state to a preset", "swap to preset-B.json", "extract a forensic dump"
> - **moderation**: "bulk-delete the last 50 messages in #spam", "lock this thread", "purge messages from user X"
> - **branding**: "make all audit posts use this color + footer + author icon"
>
> for visibility into what I'm doing in realtime, run `csd-inspect` in a separate terminal — it serves a local web page that shows every journal entry + ref map and updates live as actions land. multi-guild aware (dropdown switcher when more than one is tracked).

**New to admin** — break into 3 sub-messages with examples + analogies. one verb family at a time. ask which area to start in.

then `AskUserQuestion`:

> **header**: "Next step"
> **question**: "Want a guided demo, or skip to your actual task?"
> **options**:
> - "Demo it" → Phase 3 (read-only tour of the server you have)
> - "Set up env first — I haven't connected a bot yet" → Phase 4 (env walkthrough)
> - "I have something specific to do" → ask what, do it
> - "Show me everything I can do" → produce `csd --json-tree` and walk through verbs by family

---

## Phase 3 — guided demo (read-only, safe)

execute this sequence (read-only — nothing mutates):

1. `csd guild:info --pretty` → server metadata
2. `csd state:dump --pretty` → tracked refs (will be empty on first run)
3. `csd state:extract --out /tmp/csd-tour.json` → forensic dump
4. read the extract, summarize back to user: "your server has N channels, M roles, K webhooks, X automod rules; here's the shape"
5. point out anything notable (orphan webhooks, stale roles, missing topics, etc.)

then `AskUserQuestion`:

> **header**: "What to do"
> **question**: "Now that I've toured the server, what do you want to change?"
> **options**:
> - "Audit it for issues (read-only, gives me a findings report)"
> - "Set up a fresh topology (categories + channels + roles + perms)"
> - "Make one specific change (tell me what)"
> - "Nothing now, just learning"

---

## Phase 4 — env setup walkthrough

ONLY run this phase if the user lacks one of: bot token, guild id, audit channel id, or bot invited to server with sufficient perms.

check env state first:
- read `.env` if it exists; see which of `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_AUDIT_CHANNEL_ID` are set
- try `csd guild:info` — succeeds if env is wired correctly

if env is incomplete, deliver this in ONE message:

> **here's what you need to provide. concrete steps:**
>
> **1. bot token (`DISCORD_BOT_TOKEN`)**:
> - go to https://discord.com/developers/applications
> - "New Application" → name it (anything; this is internal)
> - left sidebar "Bot" → "Add Bot"
> - under "Privileged Gateway Intents", enable: **Server Members Intent** + **Message Content Intent** (both required for full csd capability)
> - copy the bot token (it's only shown once; if you miss it, "Reset Token")
>
> **2. guild id (`DISCORD_GUILD_ID`)**:
> - in Discord client: User Settings → Advanced → toggle ON **Developer Mode**
> - right-click your server in the left sidebar → "Copy Server ID"
>
> **3. audit channel id (`DISCORD_AUDIT_CHANNEL_ID`)** — optional but recommended:
> - create a channel (any name) where bot action audit posts will land. usually mod-only.
> - right-click the channel → "Copy Channel ID"
>
> **4. invite the bot to your server**:
> - back to the dev portal, your application → "OAuth2" → "URL Generator"
> - scopes: check `bot`
> - bot permissions: check `Administrator` (simplest; you can scope down later if needed)
> - copy the generated URL → open in browser → authorize for your server
>
> **5. write `.env`** in the folder of this package:
> ```
> DISCORD_BOT_TOKEN=<token from step 1>
> DISCORD_GUILD_ID=<id from step 2>
> DISCORD_AUDIT_CHANNEL_ID=<id from step 3>   # optional
> ```
>
> tell me when you've completed this, or if any step fails. I'll verify with `csd guild:info` once you say go.

then wait. when user says they're done:
- run `csd guild:info --pretty`
- if success → return to Phase 2 or Phase 3 per their earlier choice
- if failure → diagnose the specific error (token invalid / bot not in guild / missing intent)

---

## Phase 5 — first real action (entry point for everything else)

at this point user has tour + env. ask:

> `AskUserQuestion`:
> **header**: "First action"
> **question**: "What's the first thing you want to do?"
> **options**:
> - "Design a server topology and apply it" → guided architecture conversation, then write `discord-server.json` + apply
> - "Make one change to my current server" → ask what, identify verb, dry-run, apply
> - "Audit my current setup for issues" → run audit logic, post findings
> - "I want to import an existing server as a starting preset" → `state:snapshot --out preset-current.json` then walk through editing it

route accordingly. each route ends with: "what next?" — never just terminate.

---

## guarantees recap (deliver if user asks "is this safe?")

- **idempotent**: re-running the same apply does nothing if nothing changed. you can safely apply repeatedly to check drift.
- **dry-run default**: every destructive verb shows a plan + diff before doing anything. requires explicit `--apply` to commit.
- **journaled**: `mutations.jsonl` records every applied change with timestamp + payload + inverse op. file lives at the project root.
- **undoable**: `csd undo --apply` reverses the last journaled change (where possible). some ops are irreversible (message:purge, channel-delete-with-messages, webhook-delete) — those return `inverse: null` and undo skips them.
- **ref persistence**: channels/roles/webhooks renamed via `csd` preserve their Discord IDs. messages, member-role-assignments, webhook URLs all survive renames.
- **branded audit**: every action posts to your `DISCORD_AUDIT_CHANNEL_ID` as a colored embed with your brand footer/author.

---

## be considerate / watchful (deliver if user is about to do something destructive)

- **webhook deletion is permanent** — token + URL are gone forever. external integrations break. policy default is `keep` for orphan webhooks.
- **role deletion detaches members** — anyone with that role loses it. mod actions may need a different role. policy default is `keep` for orphan roles.
- **type changes between incompatible channel types** (text ↔ forum, text ↔ voice) require delete + recreate — message history is lost. flagged loudly in dry-run output.
- **preset:swap is destructive** — requires both `--apply` AND `--allowDestructive`. uses orphan-detection. before swapping, take a snapshot of current state for rollback.
- **bot role hierarchy** — the bot can only manage roles strictly below its own highest role. if a desired action fails with "Missing Permissions", check role positions.
- **Discord rate limits** — bulk operations may take seconds. don't panic if a 50-channel apply takes 30 seconds.

---

## the script's golden rule

**don't pace by dumping. pace by asking.** every phase ends with an `AskUserQuestion`. the user drives the depth. an expert might skip from Phase 1 directly to Phase 5 with one specific task; a new admin might spend 5 messages in Phase 4 just on env setup. tailor.
