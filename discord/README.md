# @clansocket/discord

A command line and a library that manage one Discord server through a bot. A person or an AI assistant states a change, and the tool makes it through `discord.js` 14.

1. **A preview first.** A verb that changes the server prints its plan. Nothing changes until `--apply`.
2. **A journal with undo.** Each applied change is written to `mutations.<guild>.jsonl` with its opposite. `csdiscord undo` shows the newest one, and `csdiscord undo --entry <ts> --apply` takes it back.
3. **An audit post.** Each applied change posts an embed to the audit channel, in the brand's colours.

One bot serves one server per bridge. Several servers share a working folder through `--guild <id>`, as every state file names its server.

What a verb declares, how a call runs and what the journal holds are `documents/contracts/discord.contract.md`. What Discord allows a bot and how a session works with a person are `documents/contexts/discord.context.md`.

## Start


Write a `.env` in the working folder:

```dotenv
DISCORD_BOT_TOKEN=<your bot token>
DISCORD_GUILD_ID=<your server id>
DISCORD_AUDIT_CHANNEL_ID=<channel id for audit posts>
```


| Command                    | Entry                                       | Does                                                                                                           |
| -------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `csdiscord <verb> [flags]` | `runtime/entrypoints/verb.entrypoint.ts`    | runs one verb. `csdiscord --json-tree --pretty` lists every verb                                               |
| `cslisten`                 | `runtime/entrypoints/button.entrypoint.ts`  | keeps a bot process open for button and modal handlers                                                         |
| `csinspect [flags]`        | `runtime/entrypoints/journal.entrypoint.ts` | serves a local page of the journal and the refs, updated as they change. It equals `csdiscord inspector:serve` |

`runtime/entrypoints/library.entrypoint.ts` reads the server, its channels and its roles through the library and prints them. It changes nothing.

## What a verb can do

| Family             | Example                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| server layout      | "Set up categories for Updates, Support and Community": the layout is written to `guild.declaration.json` and applied |
| one change         | "Create #releases under Updates", "Give the developer role to user 12345"                                             |
| tickets            | "Open a private ticket for user X", "Close ticket thread Z"                                                           |
| threads and forums | "Add a feature tag to #suggestions", "Pin this thread"                                                                |
| messages           | "Fix the typo in the welcome embed", "Delete the last 50 messages in #spam"                                           |
| webhooks           | "Create a webhook in #git-activity", "Rename this webhook and keep its address"                                       |
| audit              | "Audit the server for stale rights, orphan webhooks and drift from the configuration"                                 |
| presets            | "Snapshot the server to preset-A.json", "Swap to preset-B.json"                                                       |
| brand              | "Use this palette, footer and author on audit posts"                                                                  |

The verbs Discord allows that the tool lacks are listed in `documents/work/discord-server.ongoing.work.md`.

## Layout

| Folder              | Holds                                                                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/`             | the verb registry and types, the argument grammar, the configuration differences, the audit inspectors, the validators and the declarations of this server. No file here reaches the network, the disk or the clock |
| `runtime/commands/` | the verbs, one file per served entity. The loader imports every `.command.ts` file                                                                                                                                  |
| `runtime/`          | the bridge, the call orchestrator, the journal and refs storage, the readers, the extractors, the listener and the entry points                                                                                     |
| `presentation/`     | the help, the summaries, the output writers and the strings a person reads                                                                                                                                          |
| `tests/`            | the tests beside each container                                                                                                                                                                                     |

A configuration is applied in this order: the configuration is validated, the server's state is read, the difference is computed against the refs, and each section's verbs run plan then apply. The refs are written after success, and a summary is posted to the audit channel.

## Command line

```text
csdiscord <verb> [--flag value ...]
csdiscord <verb> --help
csdiscord --help
csdiscord --json-tree
```

A flag wins over its environment variable, and the variable wins over the default. The `.env` of the working folder is loaded.

| Flag                                         | Effect                                                             |
| -------------------------------------------- | ------------------------------------------------------------------ |
| `--pretty`                                   | indents the output                                                 |
| `--apply`                                    | applies a changing verb                                            |
| `--dry`                                      | previews under the posture `yolo`                                  |
| `--token`, `--guild`, `--owner`, `--posture` | override the environment                                           |
| `--reason <text>`                            | stores the text in the journal entry and adds it to the audit post |
| `@file:<path>` as a value                    | the value is read from the file, for text over several lines       |

| Variable                   | Flag        | Default  | Meaning                                                                                                                                                         |
| -------------------------- | ----------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DISCORD_BOT_TOKEN`        | `--token`   | required | the bot's token                                                                                                                                                 |
| `DISCORD_GUILD_ID`         | `--guild`   | required | the server's id                                                                                                                                                 |
| `DISCORD_OWNER_USER_ID`    | `--owner`   | none     | the operator's user id                                                                                                                                          |
| `DISCORD_AUDIT_CHANNEL_ID` | none        | none     | the channel of the audit posts                                                                                                                                  |
| `DESTRUCTIVE_POSTURE`      | `--posture` | `strict` | `strict` needs `--apply`, and `yolo` applies unless `--dry`                                                                                                     |
| `BRIDGE_LOG_LEVEL`         | none        | `info`   | the level of diagnostics on stderr                                                                                                                              |
| `BRAND_CONFIG_PATH`        | none        | found    | a JSON file with a `brand` block. Without it, the working folder's `guild.declaration.json`, `core/declarations/guild.declaration.json` or `brand.json` is read |

Every answer is one JSON line on stdout. Diagnostics go to stderr.

```json
{"ok":true,"data":{"dryRun":true,"plan":{}}}
{"ok":true,"data":{"dryRun":false,"plan":{},"result":{},"journaled":"<time>","audit":{"posted":true}}}
{"ok":false,"code":"E_RUNTIME","message":"..."}
```

The failure codes are `E_ARGS`, `E_CONFIG`, `E_UNKNOWN_COMMAND`, `E_VERB_SHAPE` and `E_RUNTIME`.

`message:purge` and `channel:clean` cannot be undone. Under the posture `strict` their `--apply` needs what the preview prints. `message:purge` takes `deletes` as `--deletes`, and deletes no message outside that list. `channel:clean` takes `newestId` as `--newest`, and messages posted later stay. A layout that deletes channels, roles or webhooks also takes the preview's `deletes` as `--deletes`, and so does `category:delete` with `--cascade`. A category that a preset lacks stays, with an error, while it still holds a channel.

## Library

```ts
import { createBridge, loadVerbs, getVerb } from "@clansocket/discord";

const bridge = createBridge({ botToken, guildId, auditChannelId });
await loadVerbs();
try {
    const info = await getVerb("guild:info")!.run!({ bridge, flags: {} });
} finally {
    await bridge.close();
}
```

| Field of `createBridge` | Default              | Meaning                                               |
| ----------------------- | -------------------- | ----------------------------------------------------- |
| `botToken`              | required             | the bot's token                                       |
| `guildId`               | required             | the server's id                                       |
| `ownerUserId`           | none                 | the operator's user id                                |
| `auditChannelId`        | none                 | the channel of the audit posts                        |
| `posture`               | `strict`             | `strict` or `yolo`                                    |
| `logLevel`              | `info`               | `silent`, `error`, `info` or `debug`                  |
| `brand`                 | found                | a brand object, or the file `BRAND_CONFIG_PATH` names |
| `intents`               | the bridge's default | the `discord.js` intents                              |

The bridge logs in on the first `getClient()` or `getGuild()`. A caller ends with `await bridge.close()`. The exports are `runtime/packages/library.package.ts`.

## Bot setup

1. Make an application at https://discord.com/developers/applications.
2. On the Bot tab, make a token, and switch on the Server Members and Message Content intents.
3. Under OAuth2, URL Generator, choose the scope `bot` and its rights. `Administrator` is the shortest path for setup work.
4. Open the URL and invite the bot to the server.
5. With developer mode on in the Discord client, copy the server's id.
6. Write `.env` and run `csdiscord guild:info --pretty`.

## State files

| File                      | Holds                                        |
| ------------------------- | -------------------------------------------- |
| `.csd-refs.<guild>.json`  | each configuration `ref` with its Discord id |
| `mutations.<guild>.jsonl` | the journal                                  |

A server per folder, each with its own `.env`, keeps its state apart. A shared folder with `--guild <id>` on each call keeps it apart too.

The refs make a rename an edit in place. A renamed channel, role or webhook keeps its id, its messages, its members and its address. On the first run the refs are seeded by name from the live server. A preset swap rests on them.

## Presets and patches

| Mode     | Verb                                       | Effect                                                                                                                            |
| -------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| none     | `csdiscord apply`                          | brings the server to the configuration and deletes nothing it lacks                                                               |
| `preset` | `csdiscord preset:swap --allowDestructive` | brings the server to the preset and deletes what the preset lacks, by its `policy`                                                |
| `patch`  | `csdiscord patch`                          | creates, updates, and deletes what `delete` names. Every `ref` resolves through the refs or carries `_new: true`, or nothing runs |

`csdiscord state:snapshot --out <file>` writes the live server as a preset. `csdiscord state:extract --out <file> --sections all` writes every section for inspection. A section Discord refuses is left out and named under `unread` with its reason. `audit:run` skips the checks over such a section and names it.

## Rights

A verb takes rights by name, separated by commas: `csdiscord role:create --name Mod --perms ManageMessages,KickMembers --apply`. The names are those of `PermissionsBitField.Flags` in `discord.js`. `encodePermissions`, `decodePermissions` and `listPermissionNames` convert them in the library.

`channel:create` and `category:create` take the flag `--rights`, a JSON list of overwrites: `[{"targetId":"67890","targetType":"role","allowBits":"","denyBits":"ViewChannel"}]`. `targetType` is `role` or `member`. A new channel holds the rights of its category as well, and its own overwrite counts where both name one target.

`role:create` takes `--overwrites`, a JSON list with `channelId`, `allowBits` and `denyBits`. The role is created first. Its position and its overwrites follow, one call each, and the result lists each one the server refused under `missed`.

## Brand

A `brand` block in `guild.declaration.json`, or a `brand.json`, gives the audit posts a colour per tone, a footer, an author and a thumbnail. The tones are `default`, `info`, `success`, `warning` and `error`. Embeds a person writes in `messages[].embed` keep their own form.

## Adding a verb

1. Name it a singular noun and an action, such as `channel:create`.
2. Add it with `defineVerb` to the command file of its served entity in `runtime/commands/`, or make that file. The loader finds it.
3. A changing verb returns its opposite where one exists, and `null` where none does.
4. A verb that writes rights takes names through `encodePermissions`.
5. Check its `--help`, its dry run, its `--apply` and its undo.

## Checks


## Licence

MIT
