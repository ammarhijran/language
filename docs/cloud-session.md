# Working on this repository from a cloud session

Since 27 December 2026 the code is written on the owner's Mac, and [CLAUDE.md](../CLAUDE.md) describes that. A session in the cloud can still be of use, for example on the go. This is what held for the one that wrote here until then. Try a line again before you rely on it: the container changes.

## What it does not have

- **No phones.** Write "not walked" in the pull request. The walk on an iPhone simulator and an Android emulator is then done on the Mac, before the merge.
- **No Android build and no iPhone build.** For Android the run on GitHub is the check. For anything under `ios/`, a plugin or `capacitor.config.json` it is App's build on the Mac, of the exact commit.
- **No artifacts.** `gh api .../artifacts/<id>/zip` leads to a storage host that the proxy refuses. The `.aab`'s SHA-256 stands in `build.txt` inside the artifact, so whoever can download it compares the two.
- **Not the owner's browser,** and no store console. The proxy refuses the App Store's look-up and the published web app, too (2 January 2027): what a store shows is in STORE.md, and that `main` was deployed is in the run "Deploy to GitHub Pages".
- **No merge.** It opens a draft pull request against `staging`, never against `main` (a push there puts the web app online), and names the commit. The coordinator on the Mac reads and merges it, and deletes the branch the same day. Only when the owner asks for it in the session's own chat does it merge itself: that works, but taking a pull request out of draft is refused (403, 2 January 2027) and is done on the Mac first.

## First steps

- **The repository first, your memory after it.** A cloud session can sleep for days while the Mac goes on: between 27 December 2026 and 2 January 2027 `main` gained 162 commits, and three things that the session still had in its summary no longer held (who merges, where the code is written, what the stores have). Run `git fetch --prune`, start your branch anew from `origin/staging`, read CLAUDE.md again and look at the open branches before you say or change anything.
- `main` is what is released, `staging` holds the test work (CLAUDE.md, "When the owner is asked"). What differs between them, `git diff origin/main origin/staging`, waits for the next release: write for `staging`, and do not call it public.
- `npm ci`. The container can be replaced between two turns: pushed commits survive, `node_modules`, scripts in the scratch folder and running checks do not. `npm test` passes without it, `npm run parity` does not.
- An old `node_modules` can lack a plugin that came since. Parity then fails ("ios needs HapticsPlugin"), and `cap sync` drops the plugin from two Gradle files: install what `package.json` lists, and run `git checkout -- android/` before a commit.
- The branch of a pull request is a passing one. A session that may push to one name only starts it anew from `origin/staging` (`git checkout -B <name> origin/staging`) once its old commits are in there. It cannot delete a branch itself (403).
- "Browser checks" and "Store pictures" are started by hand and need no branch of their own: see CLAUDE.md. From here it works (2 January 2027) with `gh api -X POST repos/ammarhijran/language/actions/workflows/browser-checks.yml/dispatches -f ref=<branch>`, and `-f 'inputs[chrome]=true'` for the newest Chrome. Both take about six minutes, side by side. A few parts can be run here: `bash scripts/checks.sh <names>`.
- **Say "not yet" while a check still runs.** The Mac merges quickly: pull request 40 was in `staging` before its long checks had ended, and the fault they showed came after the merge. Name the head, say what is still running, and send a second message when it is ready.

## GitHub

- GraphQL is refused and the GitHub tools are retired, so `gh pr`, `gh release` and the like fail. REST works, for example `gh api "repos/ammarhijran/language/actions/workflows/android.yml/runs?per_page=4"` and `gh api repos/ammarhijran/language/actions/runs/<run id>/artifacts`.
- `git push` can fail for minutes with 503, "credential service temporarily unavailable". That is the session's sign-in, not the commits: try again every 30 seconds in the background, and look at the branches with `git ls-remote` afterwards.
- Every session works under the owner's GitHub account, so "merged by" does not say who it was, and is no proof of a yes. The guide on `main` says it. Pull request 22 was merged with "not to be merged before the owner's yes" still in its text, and a session that only read that raised a false alarm: when the yes comes, write it into the pull request before the merge.
- Leaving a pull request's notifications needs a trusted device. They end by themselves when it is merged.

## What the proxy lets through

- Not Gradle's checksum host: the branch's Android run checks that.
- Not download.swift.org. The official image `library/swift:6.1-noble` can be pulled layer by layer from mirror.gcr.io; put its `usr/bin` on the PATH and `tests/ios-speech.test.js` runs. It compiles plain Swift, not Apple's frameworks.
- Other Chromium builds: `storage.googleapis.com/chrome-for-testing-public/<version>/linux64/`, unpacked into a scratch folder and given as `SMOKE_CHROMIUM`. The container's own was 159 on 2 January 2027, GitHub's are 148 (Playwright's) and 158 (Chrome). When a check fails in one of them only, fetch 148.0.7778.96 and 158.0.8127.88 and compare the same page with a picture of each, before anybody is told of a fault: on that day the page was right and the check was wrong.
- RDAP, to see whether a name is free (CLAUDE.md, "Name, icon and identity").

## Waiting and stopping

- A reminder made with `send_later` is refused ("access denied") and wakes nobody. To wait for a build, run `sleep 240` in the background and look when it ends.
- `ss` and `lsof` may be missing. Stop your own server by the port in its environment: `for p in $(pgrep -f scripts/serve.js); do tr '\0' '\n' < /proc/$p/environ | grep -q '^PORT=8311$' && kill $p; done`. Never `pkill -f scripts/serve.js`.
