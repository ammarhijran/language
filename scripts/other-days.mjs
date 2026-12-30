// The unit tests on other days: does one of them pass only because of today's date?
//
//   node scripts/other-days.mjs                        the days below
//   node scripts/other-days.mjs 2027-03-28T01:30 ...   these days (local time)
//
// On 29 December 2026 a made-up day in a test was the real one, and an earlier test in the same file had already counted there. Such a test fails on one day,
// or from one day on, whoever is working then. So the tests run here with the clock moved:
//   - on the next 1 January just after midnight, on the next leap day and nine years ahead: every test file that can know the day (it names Date, or imports
//     a file that does, at any depth);
//   - on each day still ahead that a test names: the file that names it. Each test file has a process and a store of its own.
// One line for each run, with the names of the tests that failed. Exit 1 when one did.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const texts = new Map();
const read = (file) => {
  if (!texts.has(file)) texts.set(file, existsSync(file) ? readFileSync(file, 'utf8') : '');
  return texts.get(file);
};
function knowsTheDay(file, seen = new Set()) {
  if (seen.has(file)) return false;
  seen.add(file);
  if (/\bDate\b/.test(read(file))) return true;
  return [...read(file).matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)].some((m) => knowsTheDay(resolve(dirname(file), m[1]), seen));
}
const tests = readdirSync(resolve(root, 'tests')).filter((name) => /^[^.].*\.test\.js$/.test(name)).map((name) => resolve(root, 'tests', name));
const some = tests.filter((file) => knowsTheDay(file));

const today = new Date(), next = today.getFullYear() + 1;
const leap = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => next + n).find((year) => new Date(year, 1, 29).getMonth() === 1);
const two = (n) => String(n).padStart(2, '0');
const runs = process.argv.slice(2).map((day) => ({ day, files: some }));
if (!runs.length) {
  for (const day of [`${next}-01-01T00:05`, `${leap}-02-29T18:00`, `${next + 9}-07-15T12:00`]) runs.push({ day, files: some });
  const named = new Map();
  for (const file of tests) {
    const days = [
      ...[...read(file).matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)].map((m) => [m[1], m[2], m[3]]),
      ...[...read(file).matchAll(/new Date\((20\d\d), (\d+), (\d+)/g)].map((m) => [m[1], Number(m[2]) + 1, m[3]]), // months count from 0 there
    ];
    for (const [year, month, date] of days) {
      const day = `${year}-${two(month)}-${two(date)}T12:00`;
      if (new Date(day) > today) named.set(day, new Set([...(named.get(day) || []), file]));
    }
  }
  for (const day of [...named.keys()].sort()) runs.push({ day, files: [...named.get(day)] });
}

// Every process that is started gets this first: the clock runs on, from another day.
const clock = `
const Real = Date, moved = new Real(process.env.OTHER_DAY).getTime() - Number(process.env.OTHER_DAY_FROM);
class Other extends Real {
  constructor(...given) { if (given.length) super(...given); else super(Real.now() + moved); }
  static now() { return Real.now() + moved; }
}
globalThis.Date = new Proxy(Other, { apply: () => new Other().toString() });`;

const on = ({ day, files }) => new Promise((done) => {
  if (Number.isNaN(new Date(day).getTime())) throw new Error(`not a day: ${day}`);
  let said = '';
  const child = spawn(process.execPath, ['--test', '--test-reporter=tap', ...files], {
    cwd: root,
    env: { ...process.env, NODE_OPTIONS: `--import data:text/javascript,${encodeURIComponent(clock)}`, OTHER_DAY: day, OTHER_DAY_FROM: String(Date.now()) },
  });
  child.stdout.on('data', (data) => { said += data; });
  child.stderr.on('data', (data) => { said += data; });
  child.on('close', (code) => {
    const count = (what) => Number(said.match(new RegExp(`^# ${what} (\\d+)$`, 'm'))?.[1] ?? -1);
    done({ code, tests: count('tests'), pass: count('pass'), said });
  });
});

console.log(`${some.length} of ${tests.length} test files can know the day`);
let bad = 0;
for (const run of runs) {
  const { code, tests: all, pass, said } = await on(run);
  const good = code === 0 && all > 0 && pass === all;
  console.log(`${good ? 'ok    ' : 'FAILED'} ${run.day}  ${pass} of ${all}${run.files === some ? '' : `  (${run.files.map((file) => relative(root, file)).join(', ')})`}`);
  if (good) continue;
  bad++;
  // A failed test is told with its reason: the block under "not ok" names the values.
  for (const [block] of said.matchAll(/^ *not ok \d+ - (?!.*\.test\.js$).*\n(?: *---\n(?:.*\n)*? *\.\.\.\n)?/gm)) console.log(block.split('\n').slice(0, 14).join('\n'));
}
process.exit(bad ? 1 : 0);
