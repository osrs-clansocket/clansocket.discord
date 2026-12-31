# clansocket.discord

A command line that manages a Discord server through a bot. It shows each change before it makes it, keeps a journal and can undo. [ClanSocket](https://clansocket.com) runs its own server with it.

| Folder | Holds |
|---|---|
| `discord` | the tool `csdiscord` in Rust. Its [README](discord/README.md) explains the setup of the bot, the commands and the settings |
| `journal` | a window that shows the tool's journal |
| `crates` | libraries it shares with the project's other programs |
| `declarations` | the naming rules the build finds the source files by |

## Download

The [releases](https://github.com/osrs-clansocket/clansocket.discord/releases) hold the tool for Linux and Windows on x86-64 and the window for Linux, with the licences of the libraries in them. The window needs GTK 4 from 4.12 on.

## Build

It needs Rust through `rustup`. The tool lands in `target/release/csdiscord`. The last command builds the window, which needs the development files of GTK 4 from 4.12 on.

```sh
cargo test --locked -p discord -p execution -p invocation -p durability -p bootstrap
cargo build --locked --release -p discord
cargo build --locked --release -p journal
```

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) says how to report a bug or propose a change, and [SECURITY.md](SECURITY.md) how to report a weakness in private. The [workspace](https://github.com/osrs-clansocket/clansocket) fetches this repository with the other parts of ClanSocket.

## Licence

| Part | Licence |
|---|---|
| `discord` | MIT, in [its folder](discord/LICENSE) |
| `crates/bootstrap`, which the build and the tests use | GPL-3.0-or-later, in [its folder](crates/bootstrap/LICENSE) |
| everything else | BSD-2-Clause, in [LICENSE](LICENSE) |
