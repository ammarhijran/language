#!/usr/bin/env bash
# Run the pre-push checks on separate ports. Each result is reported.
# Any failure makes the script exit 1 after the remaining checks finish.
#   bash scripts/checks.sh            # private logs under $CHECK_LOGS or the temporary directory
#   bash scripts/checks.sh smoke-tr words   # only these: a check's whole name, or the part before its dash
# The workflow "Browser checks" runs all of them on GitHub, side by side, in about five minutes.
# Work on something else in another worktree meanwhile: these read the files
# of this one as they run. Needs `npm ci` (parity) and Playwright's Chromium.
set -u
cd "$(dirname "$0")/.." || exit 1
# A shared parent may contain unrelated logs or another run. Never truncate either.
umask 077
parent=${CHECK_LOGS:-${TMPDIR:-/tmp}}
mkdir -p -- "$parent" || exit 1
logs=$(mktemp -d "$parent/verbuzo-checks.XXXXXXXX") || exit 1
echo "Logs in $logs"
export CHECK_LOG_DIR=$logs # what a check wants to keep besides its log: the phone imitation puts two pictures there that differ

check() { # name, command...
  local name=$1; shift
  if "$@" > "$logs/$name.log" 2>&1; then echo "ok      $name"
  else echo "FAILED  $name"; return 1; fi
}
want=("$@")
ran=0
wanted() { # name
  local w
  (( ${#want[@]} )) || return 0
  for w in "${want[@]}"; do
    [[ $1 == "$w" || $1 == "$w"-* ]] && return 0
  done
  return 1
}
pids=()
names=()
failed=()
start_check() {
  wanted "$1" || return 0
  ran=$((ran + 1))
  check "$@" &
  pids+=("$!")
  names+=("$1")
}
finish_wave() {
  local i
  for i in "${!pids[@]}"; do
    wait "${pids[$i]}" || failed+=("${names[$i]}")
  done
  pids=()
  names=()
}
# One browser check, a language at a time on ports of their own.
each() { # label, port setting, first port, npm script, extra settings...
  local label=$1 setting=$2 port=$3 script=$4 lang; shift 4
  for lang in tr uk ja ar en; do
    if (( ${#pids[@]} >= 4 )); then finish_wave; fi
    start_check "$label-$lang" env "$setting=$port" "$@" npm run "$script" -- "$lang"
    port=$((port + 1))
  done
}

# At nine jobs per wave a small-screen check timed out on the four-core
# builder. Keep at most four browser jobs active at a time.
# Finish parity's bundle generation before any other browser reads the app.
start_check test npm test
start_check parity npm run parity
finish_wave
each smoke SMOKE_PORT 8181 smoke
start_check pairs env SMOKE_PORT=8186 node scripts/language-pairs.cjs
finish_wave
each small SMOKE_PORT 8191 smoke SMOKE_WIDTH=320 SMOKE_TEXT=xl
finish_wave
each monkey MONKEY_PORT 8201 monkey
finish_wave
each words WORDS_PORT 8211 words
finish_wave
# The same check as a speaker of each other language reads the screens (course:learner's language).
port=8221
for pair in en:uk uk:ja tr:ar ar:tr; do
  start_check "words-$pair" env "WORDS_PORT=$port" npm run words -- "$pair"
  port=$((port + 1))
done
finish_wave
# Every line runs the way its language is written: each course read in Arabic, the Arabic course read in the others.
port=8231
for pairs in "tr:ar uk:ar" "ja:ar en:ar" "ar:en ar:tr" "ar:uk ar:ja"; do
  # shellcheck disable=SC2086  # two pairs for each run
  start_check "direction-${pairs// /-}" env "SMOKE_PORT=$port" npm run direction -- $pairs
  port=$((port + 1))
done
finish_wave

if (( ! ran )); then echo "No check is called ${want[*]}."; exit 1; fi
if (( ${#failed[@]} )); then
  for name in "${failed[@]}"; do echo; echo "== $name"; tail -n 15 "$logs/$name.log"; done
  exit 1
fi
if (( ${#want[@]} )); then echo "All $ran passed."; else echo "All checks passed."; fi
