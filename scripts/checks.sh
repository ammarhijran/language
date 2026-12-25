#!/usr/bin/env bash
# Every check before a push to main, side by side on separate ports (about 5
# minutes). Prints one line per check and exits 1 if any failed.
#   bash scripts/checks.sh            # logs in $CHECK_LOGS, or a new temporary folder
# Work on something else in another worktree meanwhile: these read the files
# of this one as they run. Needs `npm ci` (parity) and Playwright's Chromium.
set -u
cd "$(dirname "$0")/.." || exit 1
logs=${CHECK_LOGS:-$(mktemp -d)}
mkdir -p "$logs"
rm -f "$logs"/*.log "$logs/failed"
echo "Logs in $logs"

check() { # name, command...
  local name=$1; shift
  if "$@" > "$logs/$name.log" 2>&1; then echo "ok      $name"
  else echo "FAILED  $name"; echo "$name" >> "$logs/failed"; fi
}
# One browser check, a language at a time on ports of their own.
each() { # label, port setting, first port, npm script, extra settings...
  local label=$1 setting=$2 port=$3 script=$4 lang; shift 4
  for lang in tr uk ja ar; do
    check "$label-$lang" env "$setting=$port" "$@" npm run "$script" -- "$lang" &
    port=$((port + 1))
  done
}

# Two waves: all of it at once would starve the browsers on four cores.
check test npm test &
each smoke SMOKE_PORT 8181 smoke
each small SMOKE_PORT 8191 smoke SMOKE_WIDTH=320 SMOKE_TEXT=xl
wait
check parity npm run parity &
each monkey MONKEY_PORT 8201 monkey
each words WORDS_PORT 8211 words
wait

if [ -e "$logs/failed" ]; then
  while read -r name; do echo; echo "== $name"; tail -n 15 "$logs/$name.log"; done < "$logs/failed"
  exit 1
fi
echo "All checks passed."
