// CI runs these checks without npm install. Inspect the checked-in workflow
// boundaries without invoking a signing tool or contacting a release service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function workflow(name) {
  return readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
}

const main = "github.ref == 'refs/heads/main'";
const release = main + " && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')";

test('builds have read-only defaults, pinned actions and no persistent checkout credentials', () => {
  for (const name of ['ci', 'android', 'ios', 'ios-testflight', 'pages']) {
    const source = workflow(name);
    assert.match(source, /^permissions:\n  contents: read\n\n/m, name);
    for (const line of source.split('\n').filter(line => /\buses: /.test(line))) {
      assert.match(line, /uses: actions\/[\w-]+@[a-f0-9]{40}(?:\s|$)/, name);
    }
    assert.match(source, /actions\/checkout@[^\n]+\n +with:\n +persist-credentials: false/, name);
  }
});

test('Play signing is restricted to main and the release writer consumes only the verified test APK', () => {
  const [build, publish] = workflow('android').split('\n  publish-test-apk:\n');
  assert.doesNotMatch(build, /contents: write/);
  const steps = build.split('\n      - ');
  assert.ok(steps.find(step => step.includes('HAS_UPLOAD_KEY:')).includes('if: ' + release + '\n'));
  const sign = steps.find(step => step.includes('KEYSTORE_B64:'));
  assert.ok(sign.includes("if: " + main + " && steps.changed.outputs.app == 'true'\n"));
  assert.match(sign, /trap 'rm -f "\$LISAN_KEYSTORE_PATH"' EXIT[\s\S]+unset KEYSTORE_B64[\s\S]+bundleRelease/);
  assert.ok(publish.includes('if: ' + release + '\n'));
  assert.match(publish, /needs: build[\s\S]+contents: write[\s\S]+download-artifact@[\s\S]+sha256sum[\s\S]+gh release create/);
  assert.doesNotMatch(publish, /checkout@|secrets\.|npm |gradlew/);
});

test('TestFlight requires main, manual dispatch and an explicit internal build number', () => {
  const source = workflow('ios-testflight');
  assert.ok(source.includes("if: " + main + " && github.event_name == 'workflow_dispatch'\n"));
  assert.match(source, /BUILD_NUMBER: \$\{\{ inputs\.build_number \}\}/);
  assert.match(source, /KEY_PATH=[^\n]+\n +trap [^\n]+ EXIT[\s\S]+unset KEY_P8[\s\S]+xcodebuild archive/);
  assert.match(source, /CFBundleVersion .* = "\$BUILD_NUMBER"[\s\S]+codesign --verify[\s\S]+xcodebuild -exportArchive/);
  assert.ok(source.includes('<key>testFlightInternalTestingOnly</key><true/>'));
  assert.ok(source.includes('<key>manageAppVersionAndBuildNumber</key><false/>'));
});

test('Pages deploys from main without executing project code in the deployment job', () => {
  const [build, deploy] = workflow('pages').split('\n  deploy:\n');
  assert.doesNotMatch(build, /: write/);
  assert.ok(deploy.includes('if: ' + main + '\n'));
  assert.match(deploy, /needs: build[\s\S]+pages: write[\s\S]+id-token: write[\s\S]+deploy-pages@/);
  assert.doesNotMatch(deploy, /checkout@|\brun:/);
});

test('a failed iPhone check keeps cleanup, the unsigned app and independent device checks', () => {
  const ios = workflow('ios');
  const steps = ios.split('\n      - ').slice(1);
  function step(token) {
    const matches = steps.filter(s => s.includes(token));
    assert.equal(matches.length, 1, token);
    return matches[0];
  }
  function after(token, prerequisite, extra = '') {
    const guard = "if: ${{ !cancelled() && steps." + prerequisite + ".outcome == 'success'" + extra + ' }}';
    assert.equal(step(token).split('\n').find(line => line.trim().startsWith('if:'))?.trim(), guard, token);
  }
  const build = step('xcodebuild');
  assert.match(build, /id: simulator_build\n/);
  assert.match(build, /CODE_SIGNING_ALLOWED=NO/);
  assert.doesNotMatch(ios, /continue-on-error|simctl (?:shutdown|delete) (?:all|booted)|\|\| true|secrets\./);
  // The initial phone steps retain the default success() condition.
  for (const token of ['simctl create', 'simctl install', 'scripts/check_simulators.py iphone']) {
    assert.ok(steps.indexOf(step(token)) > steps.indexOf(build), token);
    assert.doesNotMatch(step(token), /^ +if:/m);
  }
  after('simctl delete "$DEVICE"', 'phone');
  assert.ok(ios.indexOf('simctl delete "$DEVICE"') > ios.indexOf('simctl shutdown "$DEVICE"'));
  assert.ok(ios.indexOf('simctl delete "$DEVICE"') < ios.indexOf('scripts/check_simulators.py ipad'));
  after('zip -qr', 'simulator_build');
  assert.match(step('zip -qr'), /id: simulator_app\n/);
  after('actions/upload-artifact@', 'simulator_app');
  after('scripts/check_simulators.py ipad', 'simulator_build');
  after('scripts/check_simulators.py probe-watch', 'simulator_build');
  after('scripts/check_simulators.py watch', 'wrist', " && steps.wrist.outputs.status == 'available'");
});

test('simulator checks allow two bounded launches plus device setup and cleanup', () => {
  const steps = workflow('ios').split('\n      - ');
  for (const [device, minutes] of [['iphone', 12], ['ipad', 28], ['watch', 22]]) {
    const step = steps.find(s => s.includes('scripts/check_simulators.py ' + device));
    assert.ok(step?.includes('timeout-minutes: ' + minutes + '\n'), device);
  }
});

test('simulator helper failures are reported before building or opening an iPad', () => {
  const ios = workflow('ios');
  assert.match(ios, /run: python3 -B scripts\/test_check_simulators\.py[\s\S]+xcodebuild/);
  assert.equal(ios.match(/test_check_simulators\.py/g)?.length, 1);
  assert.match(ios, /run: python3 -B scripts\/check_simulators\.py ipad/);
});
