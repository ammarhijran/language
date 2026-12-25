#!/usr/bin/env bash
# Every check before a push to main, side by side on separate ports (about 5
# minutes). Prints one line per check and exits 1 if any failed.
#   bash scripts/checks.sh            # logs in a new folder under $CHECK_LOGS or the temporary one
# Work on something else in another worktree meanwhile: these read the files
# of this one as they run. Needs `npm ci` (parity) and Playwright's Chromium.
set -u
cd "$(dirname "$0")/.." || exit 1
parent=${CHECK_LOGS:-${TMPDIR:-/tmp}}
mkdir -p "$parent" && logs=$(mktemp -d "$parent/checks.XXXXXX") || exit 1
echo "Logs in $logs"

check() { # name, command...
  local name=$1; shift
  if "$@" > "$logs/$name.log" 2>&1; then echo "ok      $name"
  else echo "FAILED  $name"; return 1; fi
}
# Failures are read from exit statuses: a full disk cannot hide one. Plain
# lists, because the bash of macOS (3.2) has no named arrays.
running=''
failed=''
start() { check "$@" & running="$running $1:$!"; }
finish() {
  local item
  for item in $running; do wait "${item##*:}" || failed="$failed ${item%:*}"; done
  running=''
}
# One browser check, a language at a time on ports of their own.
each() { # label, port setting, first port, npm script, extra settings...
  local label=$1 setting=$2 port=$3 script=$4 lang; shift 4
  for lang in tr uk ja ar; do
    start "$label-$lang" env "$setting=$port" "$@" npm run "$script" -- "$lang"
    port=$((port + 1))
  done
}

# Two waves: all of it at once would starve the browsers on four cores.
start test npm test
each smoke SMOKE_PORT 8181 smoke
each small SMOKE_PORT 8191 smoke SMOKE_WIDTH=320 SMOKE_TEXT=xl
finish
start parity npm run parity
each monkey MONKEY_PORT 8201 monkey
each words WORDS_PORT 8211 words
finish

if [ -n "$failed" ]; then
  for name in $failed; do echo; echo "== $name"; tail -n 15 "$logs/$name.log"; done
  exit 1
fi
echo "All checks passed."
