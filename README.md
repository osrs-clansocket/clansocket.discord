# clansocket.discord

A command line that manages a Discord server through a bot. It shows each change before it makes it, keeps a journal and can undo. [ClanSocket](https://clansocket.com) runs its own server with it.

| Folder | Holds |
|---|---|
| `discord` | the tool `csdiscord` in Rust. Its [README](discord/README.md) explains the setup of the bot, the commands and the settings |
| `journal` | a window that shows the tool's journal |
| `crates` | libraries it shares with the project's other programs |
| `declarations` | the naming rules the build finds the source files by |

## Build

It needs Rust through `rustup`. The tool lands in `target/release/csdiscord`. The last command builds the window, which needs the development files of GTK 4 from 4.12 on.

```sh
cargo test --locked -p discord -p execution -p invocation -p durability
cargo build --locked --release -p discord
cargo build --locked --release -p journal
```

## Contribute

This repository is a copy, written from the project's own workspace. An accepted change is made there and arrives here with the next copy. Open an issue or a pull request here to propose one.

The repository [clansocket](https://github.com/osrs-clansocket/clansocket) fetches this one together with the other parts of ClanSocket.

## Licence

| Part | Licence |
|---|---|
| `discord` | MIT, in [its folder](discord/LICENSE) |
| `crates/bootstrap`, which the build and the tests use | GPL-3.0-or-later, in [its folder](crates/bootstrap/LICENSE) |
| everything else | BSD-2-Clause, in [LICENSE](LICENSE) |
