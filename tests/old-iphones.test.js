// The oldest iPhones the app accepts: iOS 15.0, and 15.8 as the last one of the 6s, the 7 and the first SE.
// - What iOS 15.0 lacks and the app needs stands in index.html, before the modules.
// - color-mix() came with 16.2: the build writes every mix out in numbers for the browsers before it
//   (scripts/plain-colours.js), and here each one is worked out both ways, in the light and the dark theme and with
//   chosen colours.
// - Nothing newer comes in unnoticed: a function or a rule those iPhones do not know has to ask first or have a second way.
// The app in the Safari engine of that time: scripts/old-safari.cjs, with the browser checks on GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { CANNOT_MIX, withPlainColours } from '../scripts/plain-colours.js';
import { PRESETS, channelVars, mix, themeVars } from '../js/themes.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const names = readdirSync(new URL('../css/', import.meta.url)).filter((f) => f.endsWith('.css'));
const SHEETS = Object.fromEntries(names.map((f) => [f, read(`css/${f}`)]));
const BUILT = withPlainColours(SHEETS);
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// ---------- Colours ----------

/** The twins of a built stylesheet: [the rule before it, the twin], as text without line breaks. */
const twins = (css) => bare(css).split('\n').flatMap((line, i, all) => {
  if (!line.startsWith(CANNOT_MIX)) return [];
  const before = all.slice(0, i).join('\n');
  let at = before.length - 1, depth = 0;
  for (; at >= 0; at--) { if (before[at] === '}') depth++; if (before[at] === '{' && --depth === 0) break; }
  const head = Math.max(before.lastIndexOf('}', at), before.lastIndexOf(';', at), before.lastIndexOf('{', at - 1)) + 1;
  return [[before.slice(head).replace(/\s+/g, ' ').trim(), line.slice(CANNOT_MIX.length + 3, -2)]];
});
const declarations = (rule) => [...rule.slice(rule.indexOf('{') + 1).matchAll(/(?:^|[;{])\s*([\w-]+)\s*:\s*((?:[^;{}()]|\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\))+)/g)].map((m) => [m[1], m[2].trim()]);

const hex = (c) => { const h = c.length === 4 ? [...c.slice(1)].map((x) => x + x).join('') : c.slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const args = (text) => { const out = ['']; let depth = 0; for (const c of text) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c; } return out.map((s) => s.trim()); };

/** What a colour comes to as a browser with color-mix() works it out: [red, green, blue, alpha]. */
function mixed(value, tokens) {
  if (value === 'transparent') return [0, 0, 0, 0];
  if (value.startsWith('#')) return [...hex(value), 1];
  const [, name, other] = value.match(/^var\((--[\w-]+)(?:, (.+))?\)$/) || [];
  if (name) return mixed(tokens[name] ?? other, tokens);
  const [a, b] = args(value.slice('color-mix(in srgb,'.length, -1)).map((t) => { const [, c, p] = t.match(/^(.*?)(?: ([\d.]+)%)?$/); return [mixed(c, tokens), p === undefined ? null : p / 100]; });
  const p = a[1] ?? 1 - b[1], q = b[1] ?? 1 - p, whole = p + q, [x, y] = [p / whole, q / whole], alpha = a[0][3] * x + b[0][3] * y;
  return [0, 1, 2].map((i) => (alpha ? (a[0][i] * a[0][3] * x + b[0][i] * b[0][3] * y) / alpha : 0)).concat(alpha * Math.min(1, whole));
}
/** The same for a colour written out in numbers, as one without it does. */
function counted(value, tokens) {
  const fill = (t) => { let was; do { was = t; t = t.replace(/var\((--[\w-]+)(?:, ((?:[^()]|\([^()]*\))+))?\)/g, (_, n, other) => { const v = tokens[n] ?? other; assert.ok(v !== undefined, `${n} is set nowhere`); return `(${v})`; }); } while (t !== was); return t; };
  const sum = fill(value.slice(value.indexOf('(') + 1, -1)).replaceAll('calc', '');
  assert.match(sum, /^[\d.\s,+*()-]+$/, `not only numbers: ${sum}`);
  const out = args(sum).map((n) => vm.runInNewContext(n));
  return out.length === 3 ? [...out, 1] : out;
}

const ROOT = (file) => declarations(bare(SHEETS[file]).match(/:root \{([\s\S]*?)\n\}/)[0]);
const NUMBERS = (file) => Object.fromEntries(declarations(twins(BUILT[file]).find(([, twin]) => twin.startsWith(':root'))[1]));
const LIGHT = Object.fromEntries(ROOT('styles.css')), DARK = { ...LIGHT, ...Object.fromEntries(ROOT('dark.css')) };
const own = (settings, mode) => { const vars = themeVars(settings, mode); return { ...vars, ...channelVars(vars) }; };
const THEMES = [
  ['light', LIGHT, NUMBERS('styles.css')],
  ['dark', DARK, { ...NUMBERS('styles.css'), ...NUMBERS('dark.css') }],
  ...PRESETS.flatMap((p) => ['light', 'dark'].map((mode) => [p, mode])).concat([[{ accent: 'custom', accentHue: 20, background: 'paper' }, 'light'], [{ accent: 'custom', accentHue: 200, background: 'plain' }, 'dark']])
    .map(([s, mode]) => [`${s.id || 'own'}, ${mode}`, { ...(mode === 'dark' ? DARK : LIGHT), ...own(s, mode) }, { ...NUMBERS('styles.css'), ...(mode === 'dark' ? NUMBERS('dark.css') : {}), ...own(s, mode) }]),
];
// Colours that a part of the page sets for itself. Each mix that uses them is worked out with every one of them.
const LOCAL = ['--spk', '--hl', '--c'];
const settings = (name) => Object.values(SHEETS).flatMap((css) => [...bare(css).matchAll(new RegExp(`${name}:\\s*([^;}]+)`, 'g'))].map((m) => m[1].trim()));

/** Every call of a function in a text, with its brackets. */
const calls = (text, start) => [...text.matchAll(start)].map(({ index }) => {
  let end = text.indexOf('(', index), depth = 0;
  do { if (text[end] === '(') depth++; if (text[end] === ')') depth--; end++; } while (depth);
  return text.slice(index, end);
});

test('every mixed colour is written out for browsers that cannot mix, and comes to the same colour in every theme', () => {
  let looked = 0;
  for (const file of names) {
    for (const [rule, twin] of twins(BUILT[file])) {
      // The n-th mix of the rule is the n-th colour in numbers of its twin. rgb(0 0 0 / 12%), without commas, was there before.
      const mixes = calls(rule, /color-mix\(/g), numbers = calls(twin, /\brgba?\((?=calc|var|\d+, )/g);
      assert.equal(numbers.length, mixes.length, `${file}: ${rule.slice(0, 80)}`);
      for (const [theme, tokens, channels] of THEMES) {
        mixes.forEach((m, i) => {
          const name = LOCAL.find((n) => m.includes(`var(${n}`));
          for (const set of name ? settings(name) : ['']) {
            // --hl takes the colour of --spk where there is one; here the default behind the comma.
            const colour = set.replace(/^var\(--spk, (.+)\)$/, '$1'), [, other] = colour.match(/^var\((--[\w-]+)\)$/) || [];
            const local = name ? Object.fromEntries(['r', 'g', 'b'].map((c, k) => [`${name}-${c}`, other ? `var(${other}-${c})` : String(hex(colour)[k])])) : {};
            const is = counted(numbers[i], { ...channels, ...local }), was = mixed(m, name ? { ...tokens, [name]: colour } : tokens);
            const say = `${file}, ${theme}${name ? `, ${name} ${colour}` : ''}: ${m} is ${was.map((x) => x.toFixed(2))}, in numbers ${is.map((x) => x.toFixed(2))}`;
            if (was[3]) for (const k of [0, 1, 2]) assert.ok(Math.abs(is[k] - was[k]) < 0.6, say);
            assert.ok(Math.abs(is[3] - was[3]) < 0.002, say);
            looked++;
          }
        });
      }
    }
  }
  const mixes = Object.values(SHEETS).reduce((n, css) => n + bare(css).split('color-mix(').length - 1, 0);
  assert.ok(mixes > 100 && looked >= mixes * THEMES.length, `${looked} worked out: ${mixes} mixes in ${THEMES.length} themes`);
});

test('the build adds those lines and changes nothing else, and no mix is left without one', () => {
  for (const file of names) {
    const lines = BUILT[file].split('\n'), added = lines.filter((l) => l.startsWith(CANNOT_MIX));
    assert.equal(lines.filter((l) => !l.startsWith(CANNOT_MIX)).join('\n'), SHEETS[file], file);
    for (const l of added) assert.ok(!l.slice(CANNOT_MIX.length).includes('color-mix('), l.slice(0, 160));
    const rules = bare(SHEETS[file]).split('}').filter((r) => /color-mix\(/.test(r)).length;
    assert.ok(added.length >= Math.min(rules, 1), `${file}: ${rules} rules with a mix, ${added.length} lines added`);
  }
  // What a shorthand takes back is said again: the thickness of a line under a word.
  const twin = withPlainColours({ x: '.a { text-decoration: underline color-mix(in srgb, #000 50%, transparent); text-decoration-thickness: 2px; color: #111; }' }).x.split('\n')[1];
  assert.equal(twin, `${CANNOT_MIX} { .a { text-decoration: underline rgba(0, 0, 0, .5); text-decoration-thickness: 2px; } }`);
  assert.throws(() => withPlainColours({ x: '.a { color: color-mix(in oklab, #000 50%, #fff); }' }), /in srgb/, 'what cannot be written out stops the build');
});

test('a chosen colour or background gives its red, green and blue, where they are needed', async () => {
  assert.deepEqual(channelVars({ '--bg': '#0f1419' }), { '--bg-r': '15', '--bg-g': '20', '--bg-b': '25' });
  assert.equal(mix('#ffffff', 0.5, '#000000'), '#808080');
  const root = { dataset: {}, set: {}, style: { setProperty: (k, v) => { root.set[k] = v; }, removeProperty: (k) => { delete root.set[k]; } } };
  const was = [globalThis.document, globalThis.CSS];
  globalThis.document = { documentElement: root, getElementById: () => null, querySelector: () => null };
  try {
    const { applyTheme } = await import('../js/themes.js');
    globalThis.CSS = { supports: () => true };
    applyTheme({ theme: 'dark', accent: 'teal', background: 'cool' });
    assert.ok(root.set['--action'] && !Object.keys(root.set).some((k) => /-[rgb]$/.test(k)), 'a browser that mixes gets what it always got');
    globalThis.CSS = { supports: () => false };
    applyTheme({ theme: 'dark', accent: 'teal', background: 'cool' });
    assert.deepEqual([root.set['--action'], root.set['--action-r'], root.set['--action-g'], root.set['--action-b'], root.set['--surface-2-r']], ['#54d0bd', '84', '208', '189', '38']);
    applyTheme({ theme: 'dark' });
    assert.deepEqual(root.set, {}, 'the standard look sets nothing');
  } finally { [globalThis.document, globalThis.CSS] = was; }
});

// ---------- Functions ----------

test('iOS 15.0 to 15.3 get Object.hasOwn() and at() before the app starts', () => {
  const html = read('index.html');
  const script = html.match(/<script id="older-iphones">([\s\S]*?)<\/script>/)[1];
  assert.ok(html.indexOf('id="older-iphones"') < html.indexOf('type="module"'), 'before the first module');
  const phone = vm.createContext({});
  vm.runInContext('delete Object.hasOwn; delete Array.prototype.at; delete String.prototype.at;', phone);
  assert.equal(vm.runInContext('typeof Object.hasOwn + typeof [].at + typeof "".at', phone), 'undefinedundefinedundefined');
  vm.runInContext(script, phone);
  assert.deepEqual(JSON.parse(vm.runInContext(`JSON.stringify([
    Object.hasOwn({ a: 1 }, 'a'), Object.hasOwn({}, 'toString'), Object.hasOwn(Object.create({ a: 1 }), 'a'), Object.hasOwn(Object.create(null), 'a'), Object.hasOwn('ab', 0),
    [1, 2, 3].at(-1), [1, 2, 3].at(0), [1, 2, 3].at(1.7), [1, 2, 3].at(), [1, 2, 3].at(3) === undefined, [1, 2, 3].at(-4) === undefined, 'evet'.at(-1), 'evet'.at(0), ''.at(0) === undefined,
    Object.keys([1]).length, Object.keys(Object).length,
  ])`, phone)), [true, false, false, false, true, 3, 1, 2, 1, true, true, 't', 'e', true, 1, 0]);
  const newer = vm.createContext({});
  const own = vm.runInContext('[Object.hasOwn, Array.prototype.at, String.prototype.at]', newer);
  vm.runInContext(script, newer);
  assert.ok(vm.runInContext('[Object.hasOwn, Array.prototype.at, String.prototype.at]', newer).every((f, i) => f === own[i]), 'a newer phone keeps its own');
});

test('nothing newer than iOS 15.0 is used without asking first', () => {
  // Safari on the iPhone, from which version. What index.html brings along (hasOwn, at) is not in the list.
  const NEWER = {
    'structuredClone 15.4': /\bstructuredClone\(/, 'findLast 15.4': /\.findLast(Index)?\(/, 'randomUUID 15.4': /\.randomUUID\(/, 'locks 15.4': /navigator\.locks\b/, 'BroadcastChannel 15.4': /\bBroadcastChannel\b/,
    'a dialog element 15.4': /\.showModal\(|<dialog\b/, 'inert 15.5': /\.inert\s*=/, 'toSorted and its like 16.0': /\.to(Sorted|Reversed|Spliced)\(/, 'AbortSignal.timeout 16.0': /AbortSignal\.(timeout|any)\(/,
    'showPicker 16.0': /\.showPicker\(/, 'lookbehind 16.4': /\(\?<[=!]/, 'a static block 16.4': /\bstatic\s*\{/, 'fromAsync 16.4': /Array\.fromAsync/, 'OffscreenCanvas 16.4': /\bOffscreenCanvas\b/, 'isWellFormed 16.4': /\.(is|to)WellFormed\(/,
    'import attributes 17.2': /['"]\s+with\s*\{\s*type/, 'popover 17.0': /\.(show|hide|toggle)Popover\(|\bpopover=/, 'URL.canParse 17.0': /URL\.(canParse|parse)\(/, 'Set methods 17.0': /\.(isSubsetOf|isSupersetOf|isDisjointFrom|symmetricDifference)\(/,
    'groupBy 17.4': /\b(Object|Map)\.groupBy\(/, 'withResolvers 17.4': /Promise\.(withResolvers|try)\b/, 'view transitions 18.0': /startViewTransition/, 'RegExp.escape 18.2': /RegExp\.escape\(/, 'iterator helpers 18.4': /\.(values|keys|entries)\(\)\.(map|filter|take|some|every|find|forEach|flatMap|toArray)\(/,
    // Used, and each asks first: a phone without it does without it.
    'CompressionStream 16.4': [/\bCompressionStream\b/, { 'js/sync.js': 'canCompress()' }], 'wake lock 16.4': [/\bwakeLock\b/, { 'js/native.js': 'nav?.wakeLock' }], 'userActivation 16.4': [/\buserActivation\b/, { 'js/native.js': 'userActivation?.' }],
    'requestIdleCallback, no iPhone': [/\brequestIdleCallback\b/, { 'js/app.js': 'window.requestIdleCallback ||', 'js/boot.js': 'window.requestIdleCallback ?' }],
  };
  const files = ['index.html', 'support.html', 'privacy.html', 'sw.js', ...readdirSync(new URL('../js/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`)];
  assert.ok(files.length > 60, `only ${files.length} files`);
  for (const file of files) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(^|\s)\/\/[^\n]*/g, '$1');
    for (const [what, entry] of Object.entries(NEWER)) {
      const [pattern, asks] = Array.isArray(entry) ? entry : [entry, {}];
      if (!pattern.test(code)) continue;
      assert.ok(asks[file], `${file} uses ${what}`);
      assert.ok(code.includes(asks[file]), `${file} no longer asks for ${what} with “${asks[file]}”`);
    }
  }
});

test('newer rules in the stylesheets have a second way for iOS 15', () => {
  for (const [file, css] of Object.entries(SHEETS)) {
    const text = bare(css);
    // Heights that follow the browser's bars, and boxes that ask how wide they are, came later than the app's first iPhones.
    for (const [rule] of text.matchAll(/[^{}]*\{[^{}]*\d[dsl]v[hw][^{}]*\}/g)) {
      for (const [, prop] of rule.matchAll(/([\w-]+):[^;]*\d[dsl]v[hw]/g)) assert.match(rule.slice(0, rule.search(/\d[dsl]v[hw]/)), new RegExp(`${prop}:[^;]*\\dvh[^;]*;`), `${file}: ${prop} with dvh and no line with vh before it`);
    }
    assert.equal(/@container\b/.test(text), /@supports not \(container-type: inline-size\)/.test(text), `${file}: @container and its second way`);
    // The blur under the bars: Safari on the iPhone knows this name without -webkit- from iOS 18 on.
    for (const { 1: value, index } of text.matchAll(/(?<!-webkit-)backdrop-filter:\s*([^;}]+)/g)) {
      assert.ok(text.slice(0, index).trimEnd().endsWith(`-webkit-backdrop-filter: ${value.trim()};`), `${file}: backdrop-filter: ${value.trim()} without the same line with -webkit- before it`);
    }
    // One name that a browser does not know drops the whole list of selectors.
    for (const [, head] of text.matchAll(/([^{};]*\[tabindex="-1"\][^{};]*)\{/g)) assert.ok(!head.includes(','), `${file}: “${head.trim()}” is dropped as a whole before iOS 15.4`);
    for (const [what, pattern] of Object.entries({ 'nested rules (16.5)': /[{;}]\s*&/, '@layer (15.4)': /@layer\b/, 'oklch (15.4)': /\bokl(ch|ab)\(/, 'light-dark() (17.5)': /\blight-dark\(/, 'relative colours (16.4)': /\b(rgb|hsl)a?\(from\b/, 'a width with < or > (16.4)': /@media[^{]*[<>]/, 'mask without -webkit-mask': /(?<!-webkit-mask-image:[^;]*;\s*)(?<![-\w])mask(-image)?:/ })) {
      assert.ok(!pattern.test(text), `${file} uses ${what}`);
    }
  }
});
