import { tx } from './moreLabels.js';
// The learner's words as a spreadsheet (CSV): for printing, a spreadsheet, or
// importing into a flashcard program.
import { status, STATUS_LABEL } from './srs.js';

const cell = (v) => {
  // CSV quoting alone does not make spreadsheet formulas display as plain text.
  const raw = String(v ?? '');
  const s = /^[\s\u0000-\u001f]*[=+@＝＋－＠-]/u.test(raw) ? "'" + raw : raw;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * CSV of every word the learner has started (or marked as already learned),
 * in course order: word, reading, meaning, example, its meaning, topic, status.
 * Starts with a byte-order mark so spreadsheet programs read it as UTF-8.
 */
export function wordsCsv(lang, cards, notes = {}) {
  const topics = new Map(lang.categories.map((c) => [c.id, c.name]));
  const rows = [[tx('Word'), tx('Reading ## how a word is read, a column of the word list'), tx('Meaning'), tx('Example'), tx('Example meaning'), tx('Topic'), tx('Status'), tx('My note')]];
  for (const w of lang.words) {
    const card = cards[w.id];
    if (!card) continue;
    const reading = (lang.fullReading ? lang.fullReading(w) : null) || '';
    const known = STATUS_LABEL[status(card)];
    rows.push([w.tr, reading, w.en, w.ex?.[0] || '', w.ex?.[1] || '', topics.get(w.cat) || '', known ? tx(known) : '',
      // The learner's own note on a course word, or the note they gave a word of their own.
      (Object.hasOwn(notes, w.id) ? notes[w.id] : '') || (w.own ? w.note || '' : '')]);
  }
  return { count: rows.length - 1, text: `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n` };
}

/**
 * Entries as plain text, one a line - "水 (みず · mizu) - water" - for the
 * clipboard or the share sheet: a saved-phrases list to keep in a notes app
 * or to print before a trip.
 */
export function listText(lang, words) {
  return words.map((w) => {
    const reading = lang.fullReading?.(w);
    return `${w.tr}${reading ? ` (${reading})` : ''} - ${w.en}`;
  }).join('\n');
}
