// "What's new": shown once on Home to people who already use the app, so new
// features are not only found by accident. Bump `id` when the list changes.
export const NEWS = {
  id: '2026-12-f',
  items: [
    { emoji: '🌍', text: 'Verbuzo in Turkish, Ukrainian, Japanese and Arabic', where: 'Languages', href: '#/language' },
    { emoji: '🆕', text: 'English: a first, short course', where: 'Languages', href: '#/language' },
    { emoji: '🔄', text: 'Sync and backups need this version on both devices', where: 'Settings → Sync between devices', href: '#/sync' },
    { emoji: '💡', text: 'Try a learned word without moving its next review', where: 'Home', href: '#/' },
    { emoji: '🎁', text: 'Daily quests and a reward chest', where: 'Home', href: '#/' },
    { emoji: '🗺️', text: 'Your topics as a path', where: 'Learn', href: '#/learn' },
    { emoji: '⭐', text: 'Stars, combos and sounds in every round', where: 'Practice', href: '#/practice' },
    { emoji: '✏️', text: 'A cleaner look: new type, line icons, bigger buttons', where: 'Everywhere', href: '#/' },
    { emoji: '⚙️', text: 'Settings in a side panel, from the sliders at the top', where: 'Top right', href: '#/settings' },
    { emoji: '🎨', text: 'Ready-made themes, corners, headings, animations', where: 'Settings → Appearance', href: '#/settings/display' },
    { emoji: '🎧', text: 'Listening only · speaking only', where: 'Practice', href: '#/practice' },
    { emoji: '🎶', text: 'Rule quizzes: harmony · sun letters · я ю є · は', where: 'Practice → Speak → Alphabet', href: '#/speak/alphabet' },
    { emoji: '⏱', text: 'Reader: speed control and sleep timer', where: 'Read & Listen', href: '#/read' },
    { emoji: '🔤', text: 'Letter quiz: kana, Arabic, Cyrillic', where: 'Practice → Speak → Alphabet', href: '#/speak/alphabet' },
    { emoji: '📊', text: 'Your skills, side by side', where: 'Me → Progress', href: '#/progress' },
    { emoji: '🔧', text: 'Voice says a word wrong? Respell it', where: 'A word’s page', href: '#/progress' },
    { emoji: '☎️', text: 'Phone numbers and years by ear', where: 'Practice → Numbers by ear', href: '#/numbers' },
    { emoji: '💡', text: 'Tips: everything Verbuzo can do', where: 'Me → Tips', href: '#/help' },
    { emoji: '📝', text: 'My words: add your own vocabulary', where: 'Learn → Words', href: '#/mywords' },
    { emoji: '🗒️', text: 'Your own note on any word', where: 'A word’s page', href: '#/progress' },
  ],
};

/**
 * Whether to show the list: only to someone with progress who has not seen
 * this edition. A new learner has nothing "new" to be told about - for them
 * it is marked as seen straight away.
 */
export function newsToShow(store) {
  if (store.getSettings().newsSeen === NEWS.id) return null;
  if (!store.hasAnyProgress()) {
    store.updateSettings({ newsSeen: NEWS.id });
    return null;
  }
  return NEWS;
}
