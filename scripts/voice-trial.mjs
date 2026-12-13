// Fixed course samples only. A dry run is offline, even with credentials set.
// Keep this script, Azure credentials and all review files outside the app.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { courseVoices } from '../js/voiceProfiles.js';
import { languages } from '../tests/all-languages.js';

const samples = [
  ['tr', 'ağaç'], ['uk', 'молоко'], ['ja', '二人です'], ['ar', 'منفضلك'], ['ar', 'عاملايه'],
];
const escapeXml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function trial() {
  return samples.map(([code, id]) => {
    const pack = languages[code];
    const word = pack.byId(id);
    const { lang, text } = pack.speech(word);
    if (!word || !text || !Object.hasOwn(courseVoices, lang)) throw new Error('Check sample ' + id);
    const voice = lang + '-' + courseVoices[lang] + 'Neural';
    const body = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${voice}">${escapeXml(text)}</voice></speak>`;
    const key = createHash('sha256').update(body).digest('hex').slice(0, 16);
    return { voice, display: word.tr, text, body, file: voice + '-' + key + '.wav' };
  });
}

export function inventory() {
  const buckets = new Map();
  for (const pack of Object.values(languages)) {
    for (const entry of pack.words) {
      const { lang, text } = pack.speech(entry);
      if (!buckets.has(lang)) buckets.set(lang, new Set());
      buckets.get(lang).add(text);
    }
  }
  return Array.from(buckets, ([lang, texts]) => ({
    lang, clips: texts.size, characters: Array.from(texts).reduce((n, t) => n + [...t].length, 0),
  }));
}

function checkAudio(bytes) {
  if (bytes.length <= 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE'
    || bytes.readUInt32LE(4) + 8 !== bytes.length) throw new Error('Invalid or incomplete WAV file');
}

export async function renderTrial(dir, { SPEECH_REGION: region, SPEECH_KEY: key }, request = fetch) {
  if (!/^[a-z][a-z0-9]{1,39}$/.test(region || '') || !key) throw new Error('Set SPEECH_REGION and SPEECH_KEY for the optional trial');
  await mkdir(dir, { recursive: true });
  for (const { body, file } of trial()) {
    const path = join(dir, file);
    try {
      checkAudio(await readFile(path));
      continue;
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const response = await request(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: {
        'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'riff-24khz-16bit-mono-pcm', 'User-Agent': 'VerbuzoVoiceTrial',
      },
      body,
    });
    if (!response.ok) throw new Error('Speech request failed with status ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    checkAudio(bytes);
    await writeFile(path, bytes, { flag: 'wx' });
  }
}

const sampleDir = new URL('./voice-samples/', import.meta.url);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function reviewPage(rendered = false) {
  const template = await readFile(new URL('./voice-review.html', import.meta.url), 'utf8');
  const phrases = await readFile(new URL('phrases.json', sampleDir));
  const index = JSON.parse(await readFile(new URL('index.json', sampleDir), 'utf8'));
  if (index.source !== digest(phrases)) throw new Error('Regenerate the voice samples for these phrases');
  const azure = rendered ? trial() : [];
  const rows = [];
  for (const { lang, title, text, meaning, styles, fleurs, reference, name } of JSON.parse(phrases)) {
    const clips = [];
    if (lang !== 'ar-EG' && fleurs?.recordings.length !== 2) throw new Error('Expected two recordings for ' + lang);
    for (const style of styles ?? ['A', 'B']) {
      const file = lang + '-' + style + '.mp3';
      const bytes = await readFile(new URL(file, sampleDir));
      const meta = index.clips[file];
      if (meta?.digest !== digest(bytes)) throw new Error('Voice sample mismatch for ' + file);
      clips.push({ style, seconds: meta.seconds, levels: meta.levels, src: 'data:audio/mpeg;base64,' + bytes.toString('base64') });
    }
    const extra = azure.find((sample) => sample.voice.startsWith(lang + '-'));
    const row = { lang, title, text, meaning, reference, name, clips };
    if (fleurs) row.fleurs = fleurs;
    if (extra) row.azure = { voice: extra.voice, display: extra.display, file: extra.file };
    rows.push(row);
  }
  return template.replace('REVIEW_DATA', () => JSON.stringify(rows).replaceAll('<', '\\u003c'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--render')) throw new Error('Use no arguments or --render');
  console.log('Optional Azure trial inputs');
  console.table(trial().map(({ voice, display, text }) => ({ voice, display, text })));
  console.log('Offline estimate for unique headword readings, excluding examples and slow variants');
  console.table(inventory());
  const dir = 'dist/voice-trial';
  if (args.length) await renderTrial(dir, process.env);
  else console.log('Using bundled human recordings and the two original synthetic Egyptian clips. No network requests.');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'review.html'), await reviewPage(args.length > 0));
  console.log('Open dist/voice-trial/review.html to compare voices.');
}
