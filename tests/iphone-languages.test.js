// The iPhone app tells iOS which languages it speaks. The App Store lists exactly those, the phone's own
// parts of the app (its lists, its keyboard, its permission boxes) follow them, and the two sentences under
// "Verbuzo would like to use the microphone" are read in them. Until 1.0.0 it declared English alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { meta } from '../js/languages/meta.js';

const APP = new URL('../ios/App/', import.meta.url);
const read = (path) => readFileSync(new URL(path, APP), 'utf8');
const strings = (code) => Object.fromEntries([...read(`App/${code}.lproj/InfoPlist.strings`).matchAll(/^"(\w+)" = "(.*)";$/gm)].map((m) => [m[1], m[2]]));
const KEYS = ['NSMicrophoneUsageDescription', 'NSSpeechRecognitionUsageDescription'];

test('the iPhone app declares every language of the interface, with both permission sentences', () => {
  const project = read('App.xcodeproj/project.pbxproj');
  const regions = project.match(/knownRegions = \(([^)]*)\)/)[1].split(',').map((r) => r.trim()).filter((r) => r && r !== 'Base');
  assert.deepEqual(regions.sort(), Object.keys(meta).sort());
  assert.match(project, /InfoPlist\.strings in Resources \*\/,/, 'the sentences are built into the app');
  const seen = new Set();
  for (const code of Object.keys(meta)) {
    assert.ok(project.includes(`path = ${code}.lproj/InfoPlist.strings;`), `${code} belongs to the project`);
    const sentences = strings(code);
    assert.deepEqual(Object.keys(sentences), KEYS, code);
    assert.match(sentences[KEYS[1]], /Apple/, `${code} says where the sound may go`);
    for (const key of KEYS) seen.add(sentences[key]);
  }
  assert.equal(seen.size, 2 * Object.keys(meta).length, 'none is a copy of another');
});

test('the English sentences are the ones in Info.plist, which iOS shows in every other language', () => {
  const plist = read('App/Info.plist');
  for (const key of KEYS) {
    assert.equal(strings('en')[key], plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))[1]);
  }
});
