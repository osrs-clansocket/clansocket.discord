#!/usr/bin/env bash
set -euo pipefail

program=dist/csdiscord
if [ ! -x "$program" ]; then
	echo "csdiscord: $program: no placed program. Build csdiscord and place it there" >&2
	exit 2
fi
export DISCORD_JOURNAL_FOLDER="${DISCORD_JOURNAL_FOLDER:-../../.harness/discord}"
exec "$program" "$@"
