// Stock neural voices. Match a name only within its locale and quality tier.
// Device voices are enumerated by the OS or browser, never fetched by the app.
export const courseVoices = {
  'tr-TR': 'Emel',
  'uk-UA': 'Polina',
  'ja-JP': 'Nanami',
  'ar-SA': 'Zariyah',
  'ar-EG': 'Salma',
};

export function isCourseVoice(v) {
  const locale = (v.lang || '').replace('_', '-').toLowerCase();
  const key = Object.keys(courseVoices).find((k) => k.toLowerCase() === locale);
  if (!key) return false;
  const name = courseVoices[key];
  return new RegExp('\\b' + name + '(?:Neural)?\\b', 'i').test(v.name + ' ' + v.voiceURI);
}
