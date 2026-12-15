#!/usr/bin/env bash
# Neuer Build der Desktop-App: Version +1, bauen, Commit "Build N: ...", Push auf master (tools/new-build.mjs).
# Aufruf: ./build-desktop.sh ["was der Build bringt"]
cd "$(dirname "$0")" || exit 1
exec node tools/new-build.mjs desktop "$@"
