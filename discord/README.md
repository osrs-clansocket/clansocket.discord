# The Discord tool of ClanSocket

A command line that manages one Discord server through a bot. A person or an AI assistant states a change, and the tool makes it.

1. **A preview first.** A command that changes the server prints its plan. Nothing changes until `--apply`.
2. **A journal with undo.** Each applied change is written down with its inverse. `csdiscord undo` shows the newest one, and `csdiscord undo --entry <entry> --apply` takes it back.
3. **An audit post.** Each applied change is told in the audit channel, in the brand's colours.

`csdiscord <command> --help` states what a command takes and what it changes.

## Start

The tool is one program in Rust. `cargo build --release -p discord` writes it to `target/release/csdiscord` of the Cargo workspace one folder up. Run it from this folder, where it finds its settings and keeps its state.

Write a `.env` in the working folder:

```dotenv
DISCORD_BOT_TOKEN=<your bot token>
DISCORD_GUILD_ID=<your server id>
DISCORD_AUDIT_CHANNEL_ID=<channel id for audit posts>
```

Check the connection with `csdiscord guild:show --pretty`. It prints the server's data when the bot can read it.

The program `journal` opens the journal and the kept ids in a window: `journal --program <path of csdiscord>`. It needs GTK 4 from 4.12 on. `csdiscord inspector:snapshot` writes them to one file instead.

## What a command can do

| Family | Example |
|---|---|
| server layout | "Set up categories for Updates, Support and Community": the layout is written to `guild.declaration.json` and applied |
| one change | "Create #releases under Updates", "Give the developer role to user 12345" |
| tickets | "Open a private ticket for user X", "Close ticket thread Z" |
| threads and forums | "Add a feature tag to #suggestions", "Pin this thread" |
| messages | "Fix the typo in the welcome embed", "Delete the last 50 messages in #spam" |
| webhooks | "Create a webhook in #git-activity", "Rename this webhook and keep its address" |
| audit | "Audit the server for stale rights, orphan webhooks and drift from the configuration" |
| presets | "Snapshot the server to preset-A.json", "Swap to preset-B.json" |
| brand | "Use this palette, footer and author on audit posts" |

## Command line

```text
csdiscord <command> [--flag value ...]
csdiscord <command> --help
csdiscord --help
csdiscord --json-tree
```

| Flag | Effect |
|---|---|
| `--apply` | makes the change |
| `--dry` | shows the change alone, under the posture `yolo` as well |
| `--guild <id>` | names the server in place of `DISCORD_GUILD_ID` |
| `--reason <text>` | stores the text in the journal, in Discord's audit log and in the audit post |
| `--pretty` | prints the answer on several lines |
| `@file:<path>` as a value | the value is read from the file |

| Setting | Default | Meaning |
|---|---|---|
| `DISCORD_BOT_TOKEN` | required | the bot's token. It has no flag, as a command line can be read by other programs |
| `DISCORD_GUILD_ID` | `--guild` | the server's id |
| `DISCORD_AUDIT_CHANNEL_ID` | none | the channel of the audit posts |
| `DESTRUCTIVE_POSTURE` | `strict` | `strict` needs `--apply`, and `yolo` applies unless `--dry` |
| `DISCORD_JOURNAL_FOLDER` | `journal` | the folder of the journals. Another folder starts with an empty journal, and `undo` then knows none of the earlier changes |
| `BRAND_CONFIG_PATH` | found | a JSON file with a `brand` block. Without it, the working folder's `guild.declaration.json`, `core/declarations/guild.declaration.json` or `brand.json` is read |

An answer is one JSON row on the standard output. A refusal is one on the error output.

```json
{"ok":true,"data":{"dryRun":true,"plan":{}}}
{"ok":true,"data":{"dryRun":false,"plan":{},"result":{"entry":0,"ids":[],"open":[],"audit":{"posted":true}}}}
{"ok":false,"code":"E_RUNTIME","message":"..."}
```

The codes are `E_ARGS`, `E_CONFIG`, `E_RUNTIME` and `E_PART`. A refusal ends with exit 2. `E_PART` ends with exit 3: a part of the work is done and a part is open. `csdiscord resume --entry <entry> --apply` finishes the open calls of a change. A creation whose answer was lost is found again by the mark the tool left in Discord's audit log, which needs the right View Audit Log. Without the mark, a thing of the same name stays open and untouched. An undo that can never end, such as one of a channel somebody deleted by hand, hides the older changes from `undo`. `csdiscord abandon --entry <entry> --apply` gives it up.

A deletion that cannot be undone needs what its preview prints. `message:purge` takes `--oldest` and `--newest`. A command that lists `deletes` takes that list as `--deletes`.

## Bot setup

1. Make an application at https://discord.com/developers/applications.
2. On the Bot tab, make a token, and switch on the Server Members and Message Content intents.
3. Under OAuth2, URL Generator, choose the scope `bot` and its rights. `Administrator` is the shortest path for setup work.
4. Open the URL and invite the bot to the server.
5. With developer mode on in the Discord client, copy the server's id.
6. Write `.env`, build the tool, then run `csdiscord guild:show --pretty`.

## State files

| File | Holds |
|---|---|
| `.csd-refs.<server>.json` | each `ref` of the server file with its Discord id |
| `journal/<server>/` | the journal and the record of each change's calls |
| `mutations.<server>.jsonl` | the journal of the former tool, which `undo` and the page still read |

Several servers can share a working folder, as every state file names its server.

The kept ids make a rename an edit in place. A renamed channel, role or webhook keeps its id, its messages, its members and its address. On the first run the things of the server are found by their names. A preset swap rests on the kept ids.

## Presets and patches

| Mode | Command | Effect |
|---|---|---|
| none | `csdiscord apply` | brings the server to the file and deletes nothing it lacks |
| `preset` | `csdiscord preset:swap --allowDestructive` | brings the server to the preset and deletes what the preset lacks, by its `policy` |
| `patch` | `csdiscord patch` | creates, updates, and deletes what `delete` names. Every `ref` is known already or carries `_new: true`, or nothing runs |

Each of the three takes `--config <path>`.

`csdiscord state:snapshot --out <file>` writes the live server as a preset. `csdiscord state:extract --out <file> --sections all` writes every section for inspection. A section Discord refuses is named under `unread` with its reason. `audit:run` names each check that did not run. `audit:run --post` shows the notice for the audit channel, and `--apply` sends it.

## Rights

A command takes rights by name, separated by commas: `csdiscord role:create --name Mod --perms ManageMessages,KickMembers --apply`. `csdiscord role:create --help` lists the names.

`channel:create` and `category:create` take the flag `--rights`, a JSON list: `[{"targetId":"67890","targetType":"role","allowBits":"","denyBits":"ViewChannel"}]`. `targetType` is `role` or `member`. A new channel holds the rights of its category as well, and its own entry counts where both name one target.

`role:create` takes `--overwrites`, a JSON list with `channelId`, `allowBits` and `denyBits`. The role is created first. Its position and its rights in channels follow, one call each.

## Brand

A `brand` block in `guild.declaration.json`, or a `brand.json`, gives the audit posts a colour per tone, a footer, an author and a thumbnail. The tones are `default`, `info`, `success`, `warning` and `error`. Embeds a person writes in `messages[].embed` keep their own form.

## Licence

MIT
