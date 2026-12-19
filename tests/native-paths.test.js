// Native project files that Capacitor generates must not carry a path from the
// machine that ran `cap sync` (a scratch worktree once committed
// ../../../../home/user/language/node_modules into capacitor.settings.gradle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const FILES = ['android/capacitor.settings.gradle', 'android/app/capacitor.build.gradle', 'ios/App/Podfile'];

test('generated native files use paths relative to the repository', () => {
  for (const file of FILES) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /\/(home|Users|tmp|root)\//, `${file} holds a machine-specific path`);
    assert.doesNotMatch(text, /(\.\.\/){4,}/, `${file} climbs out of the repository`);
  }
});
