#!/usr/bin/env bash
set -euo pipefail

program=dist/csdiscord
if [ ! -x "$program" ]; then
	exit 2
fi
exec "$program" "$@"
