// Mixed colours for the browsers that cannot mix: iPhones before iOS 16.2 (the app takes 15.0) and Android's WebView before 111.
//
// color-mix() came late, and a line above it with a plain colour does not help: with a var() in the value the browser
// notices only when it draws that it does not know the function, and then the property is empty. On an iPhone 7 the card
// on Home was white on white and the page shone through the tab bar. So the build (scripts/build-web.js) puts behind every
// rule that mixes the same rule once more, with the mix written out in numbers, and only those browsers read it:
//
//   .tabbar { background: color-mix(in srgb, var(--surface) 94%, transparent); }
//   @supports not (color: color-mix(in srgb, red, blue)) { .tabbar { background: rgba(var(--surface-r), var(--surface-g), var(--surface-b), .94); } }
//
// --surface-r, -g and -b are the red, green and blue of --surface. The same blocks set them wherever a colour that takes part
// in a mix is set; for a colour or a background that somebody has chosen js/themes.js does it.
//
// The stylesheets in the repository stay as they are, and a new color-mix() needs nothing: its twin comes with the build.
// tests/old-iphones.test.js works out every mix both ways, light and dark.

export const CANNOT_MIX = '@supports not (color: color-mix(in srgb, red, blue))';
export const CHANNELS = ['r', 'g', 'b'];

/** The same text with its comments blanked out, so that every place keeps its number. */
const blank = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

/** The place after the bracket that closes the one at `from`. */
function closing(text, from, open, close) {
  for (let i = from, depth = 0; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return i + 1;
  }
  throw new Error(`no ${close} for: ${text.slice(from, from + 60)}`);
}

/** Split where `sign` stands outside all brackets. */
function split(text, sign) {
  const parts = [''];
  let depth = 0;
  for (const c of text) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === sign && !depth) parts.push(''); else parts[parts.length - 1] += c;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** The declarations of a rule: [name, value]. */
const declarations = (body) => split(body, ';').map((d) => { const at = d.indexOf(':'); return [d.slice(0, at).trim(), d.slice(at + 1).trim()]; });

/** Every rule of a stylesheet, those inside @media and its like too: { head, body, end }, `end` being the place behind it. */
function rules(css, from = 0, to = css.length) {
  const out = [];
  for (let at = from; ;) {
    const open = css.indexOf('{', at);
    if (open < 0 || open >= to) return out;
    const end = closing(css, open, '{', '}'), head = css.slice(at, open).split(';').pop().trim();
    if (/^@(media|supports|container|layer)\b/.test(head)) out.push(...rules(css, open + 1, end - 1));
    else out.push({ head, body: css.slice(open + 1, end - 1), end });
    at = end;
  }
}

const number = (n) => String(Math.round(n * 1e4) / 1e4).replace(/^(-?)0\./, '$1.');

/** One channel of a colour: a number, or the variable that holds it. */
function channel(colour, i) {
  if (/^#([\da-f]{3}|[\da-f]{6})$/i.test(colour)) {
    const hex = colour.length === 4 ? [...colour.slice(1)].map((c) => c + c).join('') : colour.slice(1);
    return parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  const [, name, other] = colour.match(/^var\((--[\w-]+)\s*(?:,\s*(.+))?\)$/) || [];
  if (name) return `var(${name}-${CHANNELS[i]}${other ? `, ${channel(other, i)}` : ''})`;
  if (colour.startsWith('color-mix(')) {
    const { sums, alpha } = parts(colour);
    if (alpha !== 1) throw new Error(`a mix with a see-through colour cannot be mixed again: ${colour}`);
    return sums[i];
  }
  throw new Error(`cannot write out this colour: ${colour}`);
}

/** What a color-mix() comes to: { sums: [red, green, blue], alpha }. */
function parts(mix) {
  const [space, ...two] = split(mix.slice('color-mix('.length, -1), ',');
  if (space !== 'in srgb' || two.length !== 2) throw new Error(`only two colours in srgb can be written out: ${mix}`);
  const [a, b] = two.map((t) => { const [, colour, share] = t.match(/^(.*?)(?:\s+([\d.]+)%)?$/); return { colour, share: share === undefined ? null : share / 100 }; });
  a.share ??= b.share === null ? 0.5 : 1 - b.share;
  b.share ??= 1 - a.share;
  const whole = a.share + b.share, alpha = Math.min(1, whole);
  if (b.colour === 'transparent') return { sums: CHANNELS.map((_, i) => channel(a.colour, i)), alpha: alpha * (a.share / whole) };
  if (a.colour === 'transparent') return { sums: CHANNELS.map((_, i) => channel(b.colour, i)), alpha: alpha * (b.share / whole) };
  const sum = (x, y) => (typeof x === 'number' && typeof y === 'number' ? x * (a.share / whole) + y * (b.share / whole)
    : `calc(${typeof x === 'number' ? number(x) : x} * ${number(a.share / whole)} + ${typeof y === 'number' ? number(y) : y} * ${number(b.share / whole)})`);
  return { sums: CHANNELS.map((_, i) => sum(channel(a.colour, i), channel(b.colour, i))), alpha };
}

/** A value with every color-mix() in it written out. */
function plain(value) {
  let out = value;
  for (let at; (at = out.indexOf('color-mix(')) >= 0;) {
    const end = closing(out, at, '(', ')'), { sums, alpha } = parts(out.slice(at, end));
    const rgb = sums.map((s) => (typeof s === 'number' ? number(s) : s)).join(', ');
    out = `${out.slice(0, at)}${alpha === 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${number(alpha)})`}${out.slice(end)}`;
  }
  return out;
}

/** The names of all colours that take part in a mix, also through another name (--done is --good). */
function mixedNames(sheets) {
  const all = sheets.flatMap((css) => rules(blank(css))).flatMap(({ head, body }) => (head.startsWith('@') ? [['', body]] : declarations(body)));
  const names = new Set(), take = (text) => { for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) names.add(name); };
  for (const [, value] of all) for (const [at] of value.matchAll(/color-mix\(/g).map((m) => [m.index])) take(value.slice(at, closing(value, at, '(', ')')));
  for (let known = -1; known !== names.size;) {
    known = names.size;
    for (const [name, value] of all) if (names.has(name)) take(value);
  }
  return names;
}

/** The stylesheets ({ file: text }) with a twin behind every rule that mixes colours or sets one that is mixed. */
export function withPlainColours(files) {
  const names = mixedNames(Object.values(files));
  return Object.fromEntries(Object.entries(files).map(([file, css]) => {
    let out = css;
    // From the last rule to the first: the places before it stay right.
    for (const { head, body, end } of rules(blank(css)).sort((a, b) => b.end - a.end)) {
      let twin = '';
      if (head.startsWith('@keyframes')) {
        if (body.includes('color-mix(')) twin = `${head} {${body.replace(/[^{};]+(?=[;}])/g, (d) => plain(d))}}`;
      } else if (!head.startsWith('@')) {
        const mixed = [];
        const lines = declarations(body).flatMap(([name, value]) => {
          // `text-decoration` said once more also takes back the `text-decoration-thickness` that stood behind it.
          const again = value.includes('color-mix(') || mixed.some((m) => name.startsWith(`${m}-`));
          if (value.includes('color-mix(') && !name.startsWith('--')) mixed.push(name);
          return [
            ...(again ? [`${name}: ${plain(value)}`] : []),
            ...(names.has(name) ? CHANNELS.map((c, i) => { const v = channel(value, i); return `${name}-${c}: ${typeof v === 'number' ? number(v) : v}`; }) : []),
          ];
        });
        if (lines.length) twin = `${head} { ${lines.join('; ')}; }`;
      }
      if (twin) out = `${out.slice(0, end)}\n${CANNOT_MIX} { ${twin.replace(/\s+/g, ' ')} }${out.slice(end)}`;
    }
    return [file, out];
  }));
}
