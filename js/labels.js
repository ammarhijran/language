// Only translate interface labels at their call sites. Course spellings, notes
// and learner-authored text are never interpreted as interface commands.
const column = { tr: 0, uk: 1, ja: 2, ar: 3 };
const labels = {
  Start: ['Başla', 'Старт', '始める', 'ابدأ'],
  Done: ['Bitti', 'Готово', '完了', 'مكتمل'],
  'Going further': ['Bir adım ileri', 'Йдемо далі', 'さらに進む', 'توسّع أكثر'],
  'Word list': ['Kelime listesi', 'Список слів', '単語リスト', 'قائمة الكلمات'],
  New: ['Yeni', 'Нове', '新規', 'جديدة'],
  Learning: ['Öğreniyorum', 'Вивчаю', '学習中', 'قيد التعلّم'],
  Familiar: ['Tanıdık', 'Знайоме', '定着中', 'مألوفة'],
  Mastered: ['Tam öğrendim', 'Засвоєно', '習得済み', 'متقنة'],
  Copy: ['Kopyala', 'Копіювати', 'コピー', 'نسخ'],
  Share: ['Paylaş', 'Поділитися', '共有', 'مشاركة'],
  'Say it like': ['Okunuşu', 'Як вимовляти', '発音の目安', 'طريقة النطق'],
  'Play example': ['Örneği dinle', 'Прослухати приклад', '例文を聞く', 'استمع إلى المثال'],
  'Voice says it wrong?': ['Ses yanlış mı okuyor?', 'Неправильна вимова?', '発音が違う場合', 'هل النطق خاطئ؟'],
  'Voice reads the sentence wrong?': ['Cümle yanlış mı okundu?', 'Речення звучить неправильно?', '例文の読み方が違う場合', 'هل قُرئت الجملة بشكل خاطئ؟'],
  'The guide uses US English. Capitals mark stress. Tap a part to hear the whole word in context.': [
    'Okunuş Amerikan İngilizcesine göredir. Büyük harfler vurguyu gösterir. Kelimenin tamamını dinlemek için bir heceye dokun.',
    'Підказка передає американську вимову. Великі літери позначають наголос. Натисни на склад, щоб почути все слово в контексті.',
    'アメリカ英語の発音です。大文字は強く読むところです。音節をタップすると単語を聞けます。',
    'النطق أمريكي. تشير الحروف الكبيرة إلى المقطع المنبور. اضغط على مقطع لسماعه ضمن الكلمة كاملة.',
  ],
  'Not quite - here’s the answer:': ['Tam olmadı. Doğru yanıt:', 'Не зовсім. Правильна відповідь:', '惜しいです。正解はこちら：', 'ليس تمامًا. الإجابة الصحيحة:'],
  'Right!': ['Doğru!', 'Правильно!', '正解！', 'صحيح!'],
  'Write the word': ['Kelimeyi yaz', 'Напиши слово', '単語を書こう', 'اكتب الكلمة'],
  'Your answer': ['Yanıtın', 'Твоя відповідь', '答えを入力', 'إجابتك'],
  'Do you remember what it means?': ['Anlamını hatırlıyor musun?', 'Пам’ятаєш значення?', '意味を覚えている？', 'هل تتذكر المعنى؟'],
  'Remember the word?': ['Kelimeyi hatırlıyor musun?', 'Пам’ятаєш слово?', '単語を覚えている？', 'هل تتذكر الكلمة؟'],
  'Undo - I want to learn it': ['Geri al ve öğren', 'Скасувати й вивчити', '取り消して学び直す', 'تراجع لتعلّمها'],
  'Learn it again from the start': ['Baştan öğren', 'Вивчити знову', '最初から学び直す', 'تعلّمها من البداية'],
  'You marked this as already learned. ': ['Bunu “Biliyorum” diye işaretledin. ', 'Позначено як вивчене. ', '「知っている」にしました。', 'حدّدت أنك تعرف هذه الكلمة. '],
  Home: ['Ana sayfa', 'Головна', 'ホーム', 'الرئيسية'],
  Learn: ['Öğren', 'Уроки', '学習', 'تعلّم'],
  Practice: ['Pratik', 'Вправи', '練習', 'تدرّب'],
  Practise: ['Alıştırma', 'Тренуватися', '練習する', 'تدرّب'],
  Phrasebook: ['İfade kitabı', 'Розмовник', 'フレーズ集', 'دليل العبارات'],
  Me: ['Ben', 'Профіль', 'マイページ', 'صفحتي'],
  'Start here': ['Buradan başla', 'Почни тут', 'ここから始めよう', 'ابدأ هنا'],
  'Everyday life': ['Günlük yaşam', 'Щоденне життя', '日常生活', 'الحياة اليومية'],
  'Wider world': ['Dünya', 'Світ навколо', '広い世界', 'العالم من حولك'],
  'Word of the day': ['Günün kelimesi', 'Слово дня', '今日の単語', 'كلمة اليوم'],
  'Quick recall': ['Hızlı tekrar', 'Швидке повторення', 'クイック復習', 'تذكّر سريع'],
  Words: ['Kelimeler', 'Слова', '単語', 'الكلمات'],
  Phrases: ['İfadeler', 'Фрази', 'フレーズ', 'العبارات'],
  'Talk like a local': ['Günlük konuşma', 'Як місцеві', '自然な会話', 'تحدّث مثل أهل البلد'],
  Grammar: ['Dil bilgisi', 'Граматика', '文法', 'القواعد'],
  'Read & Listen': ['Oku ve dinle', 'Читання й аудіо', '読んで聞く', 'اقرأ واستمع'],
  Mixed: ['Karışık', 'Змішані вправи', 'ミックス', 'منوّع'],
  Listening: ['Dinleme', 'Аудіювання', '聞き取り', 'الاستماع'],
  Speaking: ['Konuşma', 'Говоріння', 'スピーキング', 'المحادثة'],
  Spelling: ['Yazım', 'Правопис', 'つづり', 'التهجئة'],
  Reading: ['Okuma', 'Читання', '読解', 'القراءة'],
  Flashcards: ['Kartlar', 'Картки', '単語カード', 'البطاقات'],
  'In context': ['Bağlam içinde', 'У контексті', '文の中で', 'في السياق'],
  Sentences: ['Cümleler', 'Речення', '文', 'الجمل'],
  Dictation: ['Dikte', 'Диктант', '書き取り', 'الإملاء'],
  'Read the script': ['Kendi yazısıyla oku', 'Прочитай написане', '文字の読み方', 'اقرأ الحروف'],
  'Word stress': ['Vurgu', 'Наголос', 'アクセント', 'النبر'],
  'What does this mean?': ['Bu ne demek?', 'Що це означає?', 'どんな意味ですか？', 'ما معنى هذا؟'],
  'How is this read?': ['Nasıl okunur?', 'Як це читається?', 'どう読みますか？', 'كيف تُقرأ؟'],
  'Listen - what does it mean?': ['Dinle. Anlamı ne?', 'Послухай. Що це означає?', '聞いて意味を選ぼう', 'استمع واختر المعنى'],
  'Which word is missing?': ['Hangi kelime eksik?', 'Якого слова бракує?', '抜けている単語は？', 'ما الكلمة الناقصة؟'],
  'Which syllable is stressed?': ['Hangi hece vurgulu?', 'Який склад наголошений?', '強く読む音節は？', 'أي مقطع عليه النبر؟'],
  'How many beats?': ['Kaç vuruş var?', 'Скільки ритмічних доль?', '何拍ですか？', 'كم نبضة؟'],
  'Put the words in order': ['Kelimeleri sırala', 'Упорядкуй слова', '単語を並べよう', 'رتّب الكلمات'],
  'Build what you hear': ['Duyduğun cümleyi kur', 'Склади почуте речення', '聞いた文を作ろう', 'كوّن الجملة التي تسمعها'],
  'Say it out loud': ['Sesli söyle', 'Скажи вголос', '声に出そう', 'قلها بصوت عالٍ'],
  'New word': ['Yeni kelime', 'Нове слово', '新しい単語', 'كلمة جديدة'],
  'Next word': ['Sonraki kelime', 'Наступне слово', '次の単語', 'الكلمة التالية'],
  'Already learned': ['Biliyorum', 'Уже знаю', '知っている', 'أعرفها'],
  'Start quick check': ['Hızlı testi başlat', 'Почати перевірку', '確認テストを始める', 'ابدأ الاختبار السريع'],
  Listen: ['Dinle', 'Слухати', '聞く', 'استمع'],
  Slowly: ['Yavaş', 'Повільно', 'ゆっくり', 'ببطء'],
  'Show answer': ['Yanıtı göster', 'Показати відповідь', '答えを見る', 'أظهر الإجابة'],
  Check: ['Kontrol et', 'Перевірити', '確認', 'تحقّق'],
  Skip: ['Atla', 'Пропустити', 'スキップ', 'تخطَّ'],
  Continue: ['Devam', 'Далі', '次へ', 'تابع'],
  'Back home': ['Ana sayfaya dön', 'На головну', 'ホームに戻る', 'إلى الرئيسية'],
  'Choose a topic': ['Konu seç', 'Вибери тему', 'トピックを選ぶ', 'اختر موضوعًا'],
  'Choose the word': ['Kelimeyi seç', 'Вибери слово', '単語を選ぼう', 'اختر الكلمة'],
  Settings: ['Ayarlar', 'Налаштування', '設定', 'الإعدادات'],
  Languages: ['Diller', 'Мови', '言語', 'اللغات'],
  Progress: ['İlerleme', 'Прогрес', '進捗', 'التقدّم'],
  'My words': ['Kelimelerim', 'Мої слова', '自分の単語', 'كلماتي'],
};

let teaching = 'en';
export const teachingLanguage = () => teaching;
export function useLabels(from) { teaching = from; }
/**
 * `lang` and `dir` for anything written in the learner's own language: the screen, the side panel,
 * a sheet, a toast. Fonts, text direction and mirrored arrows all follow from these two attributes.
 */
export const speakerAttrs = (from = teaching) => ({ lang: from, dir: from === 'ar' ? 'rtl' : 'ltr' });
/**
 * The same for a part of the course that is still in English for every reader: lessons, the texts' own
 * translations and questions, notes on usage, sounds and letters. Without it an Arabic screen lays the
 * English out from right to left, and a screen reader says it with the learner's voice.
 */
export const IN_ENGLISH = Object.freeze({ lang: 'en', dir: 'ltr' });
/** "80%", which Turkish writes "%80". */
export const percent = (n) => (teaching === 'tr' ? `%${n}` : `${n}%`);
/** "+15 XP": the plus stays before the number on an Arabic screen. */
export const xpGain = (n) => (teaching === 'ar' ? `\u2066+${n} XP\u2069` : `+${n} XP`);
/** "3 / 12": a count reads from left to right on every screen, like the "3/12" of the goals. */
export const countOf = (n, of) => (teaching === 'ar' ? `\u2066${n} / ${of}\u2069` : `${n} / ${of}`);
// What a speaker of each language calls the five. The language picker shows them, and any
// sentence that names the course takes its name from here (courseName below).
export const LANGUAGE_NAMES = {
  en: { tr: 'Turkish', uk: 'Ukrainian', ja: 'Japanese', ar: 'Arabic', en: 'English' },
  tr: { tr: 'Türkçe', uk: 'Ukraynaca', ja: 'Japonca', ar: 'Arapça', en: 'İngilizce' },
  uk: { tr: 'Турецька', uk: 'Українська', ja: 'Японська', ar: 'Арабська', en: 'Англійська' },
  ja: { tr: 'トルコ語', uk: 'ウクライナ語', ja: '日本語', ar: 'アラビア語', en: '英語' },
  ar: { tr: 'التركية', uk: 'الأوكرانية', ja: 'اليابانية', ar: 'العربية', en: 'الإنجليزية' },
};
/** A course's name in the learner's language: "Турецька" for Turkish when the learner reads Ukrainian. */
export const courseName = (pack, from = teaching) => LANGUAGE_NAMES[from]?.[pack?.code] || pack?.name || '';
export function label(text, from = teaching) {
  if (!Object.hasOwn(column, from) || !Object.hasOwn(labels, text)) return text;
  return labels[text][column[from]];
}
