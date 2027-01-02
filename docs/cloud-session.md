# Working on this repository from a cloud session

Since 27 December 2026 the code is written on the owner's Mac, and [CLAUDE.md](../CLAUDE.md) describes that. A session in the cloud can still be of use, for example on the go. This is what held for the one that wrote here until then. Try a line again before you rely on it: the container changes.

## What it does not have

- **No phones.** Write "not walked" in the pull request. The walk on an iPhone simulator and an Android emulator is then done on the Mac, before the merge.
- **No Android build and no iPhone build.** For Android the run on GitHub is the check. For anything under `ios/`, a plugin or `capacitor.config.json` it is App's build on the Mac, of the exact commit.
- **No artifacts.** `gh api .../artifacts/<id>/zip` leads to a storage host that the proxy refuses. The `.aab`'s SHA-256 stands in `build.txt` inside the artifact, so whoever can download it compares the two.
- **Not the owner's browser,** and no store console.

## First steps

- `npm ci`. The container can be replaced between two turns: pushed commits survive, `node_modules`, scripts in the scratch folder and running checks do not. `npm test` passes without it, `npm run parity` does not.
- An old `node_modules` can lack a plugin that came since. Parity then fails ("ios needs HapticsPlugin"), and `cap sync` drops the plugin from two Gradle files: install what `package.json` lists, and run `git checkout -- android/` before a commit.
- A fresh branch for each change. A reused name once made the session's stop hook compare with the old branch, which cost a run of the checks and of Android.

## GitHub

- GraphQL is refused and the GitHub tools are retired, so `gh pr`, `gh release` and the like fail. REST works, for example `gh api "repos/ammarhijran/language/actions/workflows/android.yml/runs?per_page=4"` and `gh api repos/ammarhijran/language/actions/runs/<run id>/artifacts`.
- `git push` can fail for minutes with 503, "credential service temporarily unavailable". That is the session's sign-in, not the commits: try again every 30 seconds in the background, and look at the branches with `git ls-remote` afterwards.
- Leaving a pull request's notifications needs a trusted device. They end by themselves when it is merged.

## What the proxy lets through

- Not Gradle's checksum host: the branch's Android run checks that.
- Not download.swift.org. The official image `library/swift:6.1-noble` can be pulled layer by layer from mirror.gcr.io; put its `usr/bin` on the PATH and `tests/ios-speech.test.js` runs. It compiles plain Swift, not Apple's frameworks.
- Newer Chromium builds: `storage.googleapis.com/chrome-for-testing-public/<version>/linux64/`, unpacked into a scratch folder and given as `SMOKE_CHROMIUM`.
- RDAP, to see whether a name is free (CLAUDE.md, "Name, icon and identity").

## Waiting and stopping

- A reminder made with `send_later` is refused ("access denied") and wakes nobody. To wait for a build, run `sleep 240` in the background and look when it ends.
- `ss` and `lsof` may be missing. Stop your own server by the port in its environment: `for p in $(pgrep -f scripts/serve.js); do tr '\0' '\n' < /proc/$p/environ | grep -q '^PORT=8311$' && kill $p; done`. Never `pkill -f scripts/serve.js`.
