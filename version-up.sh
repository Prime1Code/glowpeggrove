#!/usr/bin/env bash
# Version überall +1 (src/version.ts, Desktop-App, README-Eintrag), Editor-Exporte vorher importieren; baut, committet
# und pusht nicht (tools/version-up.mjs). Aufruf: ./version-up.sh [relics.json skills.json mastery.json trails.json] ["was die Version bringt"]
cd "$(dirname "$0")" || exit 1
exec node tools/version-up.mjs "$@"
