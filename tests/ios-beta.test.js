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
// Not the app's real version: the script has to take the number from package.json.
const VERSION = '2.3.4';

function mac(t, { build = 7 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ios-beta-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(dir, 'repo');
  const bin = join(dir, 'bin');
  const home = join(dir, 'home');
  for (const d of [join(repo, 'scripts'), bin, home]) mkdirSync(d, { recursive: true });
  cpSync(SCRIPT, join(repo, 'scripts/ios-beta.sh'));
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ version: VERSION }));
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'script');

  const tool = (name, body) => { writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  // Building makes an app with the version it was given, as the real tool does with MARKETING_VERSION.
  tool('xcodebuild', `if [[ $1 == -exportArchive ]]; then echo export >> "$HOME/exports"; exit "\${EXPORT_STATUS:-0}"; fi
[[ $1 == -version ]] && exit 0
version=project
while (( $# )); do
  case "$1" in
    -archivePath) app="$2/Products/Applications/App.app"; shift ;;
    -derivedDataPath) app="$2/Build/Products/Debug-iphonesimulator/App.app"; shift ;;
    MARKETING_VERSION=*) version=\${1#*=} ;;
    CURRENT_PROJECT_VERSION=*) build=\${1#*=} ;;
  esac
  shift
done
mkdir -p "$app/public/js"
echo x | tee "$app/PrivacyInfo.xcprivacy" "$app/Assets.car" "$app/capacitor.config.json" "$app/public/js/app.js" > /dev/null
echo '<script type="module" src="js/app.js"></script>' > "$app/public/index.html"
echo "$version" > "$app/version"
echo "\${build:-1}" > "$app/build"`);
  tool('pod', 'exit 0');
  // "npm ci" brings the Capacitor command, which copies the web files into the project.
  tool('npm', `[[ $1 == ci ]] || exit 0
mkdir -p node_modules/.bin
cat > node_modules/.bin/cap <<'CAP'
#!/bin/bash
mkdir -p ios/App/App/public/js
echo x | tee ios/App/App/capacitor.config.json ios/App/App/public/js/app.js > /dev/null
echo '<script type="module" src="js/app.js"></script>' > ios/App/App/public/index.html
CAP
chmod +x node_modules/.bin/cap`);
  tool('plutil', `case "$2" in
  CFBundleIdentifier) echo com.ammarmahdi.lisan ;;
  CFBundleShortVersionString) cat "\${4%/Info.plist}/version" ;;
  CFBundleVersion) cat "\${4%/Info.plist}/build" ;;
esac`);
  tool('codesign', `[[ $1 == -dv ]] && echo "TeamIdentifier=${TEAM}" >&2; exit 0`);

  // What "archive" leaves behind: a checked archive and the commit it came from.
  const builds = join(home, 'Library/Developer/iOSBetas/com.ammarmahdi.lisan');
  const folder = join(builds, VERSION, String(build));
  const app = join(folder, 'App.xcarchive/Products/Applications/App.app');
  mkdirSync(join(app, 'public/js'), { recursive: true });
  writeFileSync(join(app, 'PrivacyInfo.xcprivacy'), 'x');
  writeFileSync(join(app, 'Assets.car'), 'x');
  writeFileSync(join(app, 'public/index.html'), '<script type="module" src="js/app.js"></script>');
  writeFileSync(join(app, 'public/js/app.js'), 'x');
  writeFileSync(join(app, 'version'), VERSION);
  writeFileSync(join(app, 'build'), String(build));
  writeFileSync(join(folder, 'commit.txt'), git('rev-parse', 'HEAD') + '\n');

  const run = (args, env = {}) => {
    const r = spawnSync('bash', ['scripts/ios-beta.sh', ...args], {
      cwd: repo, encoding: 'utf8', env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, APPLE_TEAM_ID: TEAM, ...env },
    });
    return { status: r.status, out: r.stdout + r.stderr };
  };
  return {
    run, folder, builds, git, repo,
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

test('every build carries the version in package.json', (t) => {
  const m = mac(t);
  const archive = m.run(['archive', '8']);
  assert.equal(archive.status, 0, archive.out);
  assert.match(archive.out, /com\.ammarmahdi\.lisan 2\.3\.4 at/);
  assert.equal(readFileSync(join(m.builds, VERSION, '8/App.xcarchive/Products/Applications/App.app/version'), 'utf8').trim(), VERSION);
  assert.equal(m.run(['upload-store', '8']).status, 0);

  const simulator = m.run(['simulator']);
  assert.equal(simulator.status, 0, simulator.out);
  assert.equal(readFileSync(join(m.builds, 'Simulator/Build/Products/Debug-iphonesimulator/App.app/version'), 'utf8').trim(), VERSION);
});

test('an archive takes the committed version, and only a proper one', (t) => {
  const m = mac(t);
  const pkg = join(m.repo, 'package.json');
  writeFileSync(pkg, JSON.stringify({ version: '9.9.9' }));
  assert.match(m.run(['archive', '8']).out, /lisan 2\.3\.4 at/, 'an edit that is not committed does not count');

  for (const [version, build] of [['2.4', '9'], ['2.4.0-beta.1', '10'], [undefined, '11']]) {
    writeFileSync(pkg, JSON.stringify({ version }));
    m.git('commit', '-qam', 'version');
    const bad = m.run(['archive', build]);
    assert.notEqual(bad.status, 0);
    assert.match(bad.out, /package\.json needs a version like 1\.2\.3/);
  }
});

test('the app has one version number', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const { version } = JSON.parse(read('package.json'));
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const lock = JSON.parse(read('package-lock.json'));
  assert.deepEqual([lock.version, lock.packages[''].version], [version, version], 'package-lock.json');
  // Xcode uses its own number when somebody builds there by hand.
  const project = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1]);
  assert.ok(project.length >= 2, 'Debug and Release');
  for (const v of project) assert.equal(v, version, 'set every MARKETING_VERSION in ios/App/App.xcodeproj/project.pbxproj to the version in package.json');
  assert.match(read('ios/App/App/Info.plist'), /<key>CFBundleShortVersionString<\/key>\s*<string>\$\(MARKETING_VERSION\)<\/string>/);
  assert.match(read('android/app/build.gradle'), /versionName appVersionName/);
  assert.match(read('android/app/build.gradle'), /appVersionName = packageJson\.version/);
  assert.doesNotMatch(read('scripts/ios-beta.sh'), /^\s*version=["']?\d/m, 'the script must not hold a version of its own');
});
