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

test('simulator checks release the created phone and still probe the watch if iPad fails', () => {
  const ios = workflow('ios');
  assert.ok(ios.indexOf('simctl delete "$DEVICE"') > ios.indexOf('simctl shutdown "$DEVICE"'));
  assert.ok(ios.indexOf('simctl delete "$DEVICE"') < ios.indexOf('scripts/check_simulators.py ipad'));
  assert.ok(ios.includes("!cancelled() && steps.phone.outcome == 'success'"));
  assert.ok(ios.includes("!cancelled() && steps.simulator_app.outcome == 'success'"));
  assert.ok(ios.includes("!cancelled() && steps.wrist.outcome == 'success' && steps.wrist.outputs.status == 'available'"));
  assert.doesNotMatch(ios, /continue-on-error|simctl (?:shutdown|delete) (?:all|booted)/);
});

test('simulator helper failures are reported before building or opening an iPad', () => {
  const ios = workflow('ios');
  assert.match(ios, /run: python3 -B scripts\/test_check_simulators\.py[\s\S]+xcodebuild/);
  assert.equal(ios.match(/test_check_simulators\.py/g)?.length, 1);
  assert.match(ios, /run: python3 -B scripts\/check_simulators\.py ipad/);
});
