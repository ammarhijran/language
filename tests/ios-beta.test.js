// scripts/ios-beta.sh needs a Mac. These runs stand in for Apple's tools, so the script's own
// decisions can be checked anywhere: which build may go to the App Store, and what it refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = new URL('../scripts/ios-beta.sh', import.meta.url);
const TEAM = 'ABCDE12345';

function mac(t, { build = 7 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ios-beta-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(dir, 'repo');
  const bin = join(dir, 'bin');
  const home = join(dir, 'home');
  for (const d of [join(repo, 'scripts'), bin, home]) mkdirSync(d, { recursive: true });
  cpSync(SCRIPT, join(repo, 'scripts/ios-beta.sh'));
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'script');

  const tool = (name, body) => { writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  tool('xcodebuild', 'if [[ $1 == -exportArchive ]]; then echo export >> "$HOME/exports"; exit "${EXPORT_STATUS:-0}"; fi');
  tool('plutil', `case "$2" in
  CFBundleIdentifier) echo com.ammarmahdi.lisan ;;
  CFBundleShortVersionString) echo 1.0.0 ;;
  CFBundleVersion) echo ${build} ;;
esac`);
  tool('codesign', `[[ $1 == -dv ]] && echo "TeamIdentifier=${TEAM}" >&2; exit 0`);

  // What "archive" leaves behind: a checked archive and the commit it came from.
  const folder = join(home, `Library/Developer/iOSBetas/com.ammarmahdi.lisan/1.0.0/${build}`);
  const app = join(folder, 'App.xcarchive/Products/Applications/App.app');
  mkdirSync(join(app, 'public/js'), { recursive: true });
  writeFileSync(join(app, 'PrivacyInfo.xcprivacy'), 'x');
  writeFileSync(join(app, 'Assets.car'), 'x');
  writeFileSync(join(app, 'public/index.html'), '<script type="module" src="js/app.js"></script>');
  writeFileSync(join(app, 'public/js/app.js'), 'x');
  writeFileSync(join(folder, 'commit.txt'), git('rev-parse', 'HEAD') + '\n');

  const run = (args, env = {}) => {
    const r = spawnSync('bash', ['scripts/ios-beta.sh', ...args], {
      cwd: repo, encoding: 'utf8', env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, APPLE_TEAM_ID: TEAM, ...env },
    });
    return { status: r.status, out: r.stdout + r.stderr };
  };
  return {
    run, folder, git, repo,
    options: () => readFileSync(join(folder, 'ExportOptions.plist'), 'utf8'),
    exports: () => (existsSync(join(home, 'exports')) ? readFileSync(join(home, 'exports'), 'utf8').trim().split('\n').length : 0),
  };
}

test('upload stays internal, upload-store leaves the internal-only key out', (t) => {
  const internal = mac(t);
  const a = internal.run(['upload', '7']);
  assert.equal(a.status, 0, a.out);
  assert.match(internal.options(), /<key>testFlightInternalTestingOnly<\/key><true\/>/);

  const store = mac(t);
  const b = store.run(['upload-store', '7']);
  assert.equal(b.status, 0, b.out);
  assert.doesNotMatch(store.options(), /testFlightInternalTestingOnly/);
  // Nothing else differs between the two.
  const squeeze = (s) => s.replace('<key>testFlightInternalTestingOnly</key><true/>', '').replace(/\s+/g, '');
  assert.equal(squeeze(store.options()), squeeze(internal.options()));
  assert.match(store.options(), /<key>method<\/key><string>app-store-connect<\/string>/);
  assert.match(b.out, /Nothing is submitted/);
});

test('one build number is uploaded once, whichever way', (t) => {
  const m = mac(t);
  assert.equal(m.run(['upload', '7']).status, 0);
  const again = m.run(['upload-store', '7']);
  assert.notEqual(again.status, 0);
  assert.match(again.out, /already uploaded/);
  assert.equal(m.exports(), 1);
});

test('upload-store keeps every check of upload', (t) => {
  const m = mac(t);
  assert.match(m.run(['upload-store']).out, /Supply a build number/);
  assert.match(m.run(['upload-store', '1']).out, /Build 1 went to TestFlight/);
  assert.match(m.run(['upload-store', '7'], { APPLE_TEAM_ID: '' }).out, /Set APPLE_TEAM_ID/);
  assert.match(m.run(['upload-store', '7'], { APPLE_TEAM_ID: 'ZZZZZ99999' }).out, /different team/);
  assert.match(m.run(['upload-store', '8']).out, /Archive this exact commit/);
  rmSync(join(m.folder, 'App.xcarchive/Products/Applications/App.app/public/js/app.js'));
  assert.match(m.run(['upload-store', '7']).out, /Missing web app JavaScript entry point/);
  assert.equal(m.exports(), 0, 'nothing reached Apple');
});

test('a failed upload can be tried again, a different commit cannot use the archive', (t) => {
  const m = mac(t);
  assert.notEqual(m.run(['upload-store', '7'], { EXPORT_STATUS: '70' }).status, 0);
  assert.equal(existsSync(join(m.folder, 'uploaded')), false);
  assert.equal(existsSync(join(m.folder, 'upload.lock')), false);
  assert.equal(m.run(['upload-store', '7']).status, 0);

  const other = mac(t);
  other.git('commit', '-q', '--allow-empty', '-m', 'later');
  assert.match(other.run(['upload-store', '7']).out, /Archive this exact commit/);
});
