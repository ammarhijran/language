// First run: a short stepper without the app's bars - choose a language, set
// a daily goal, check the sound (and what the microphone is for), then start.
//   #/welcome            step 1, the language
//   #/welcome/goal       step 2 (choosing another language reloads the app here)
//   #/welcome/sound      step 3
//   #/welcome/start      step 4
import { h, icon, platform, set } from '../ui.js';
import { isNative } from '../native.js';
import { label } from '../labels.js';
import * as speech from '../speech.js';
import { voiceBanner, recognitionHint } from '../components.js';
import { currentPair, languageCards, languageLabels, switchPair, switchSpeaker } from './language.js';

export const GOALS = [
  { value: 10, name: 'Casual', minutes: 3 },
  { value: 20, name: 'Regular', minutes: 5 },
  { value: 40, name: 'Serious', minutes: 10 },
  { value: 60, name: 'Intense', minutes: 15 },
].map(g => ({ ...g, time: `~${g.minutes} min a day` }));

export const STEPS = ['language', 'goal', 'sound', 'start'];

// The teaching language describes the setup. The greeting, speech samples
// and examples of speaker forms stay in the language the learner picked.
const copy = {
  en: {
    step: n => `Step ${n} of ${STEPS.length}`, back: 'Back',
    goal: 'Set a daily goal',
    goalHint: 'Every review, new word and practice question counts. Small and steady beats long and rare - you can change it later.',
    goalName: g => g.name, exercises: n => `${n} exercises`, time: g => g.time,
    speaker: 'How do you speak?', speakAs: 'I speak as', man: 'As a man', woman: 'As a woman',
    forms: name => `${name} changes some “I …” phrases with the speaker`,
    settings: 'You can change this in Settings.',
    sound: 'Sound check',
    soundHint: name => `Tap to hear ${name}. If it doesn’t sound right, the tip below shows how to add a voice.`,
    play: word => `Play “${word}”`,
    noAudio: 'Audio isn’t available here.', retry: 'Couldn’t check voices. Tap to try again.',
    looking: name => `Looking for a ${name} voice…`, ready: name => `${name} voice ready: `, online: 'needs internet',
    practice: 'Speaking practice',
    mic: 'Tap the mic to practise speaking. Your device may send audio to its speech provider for scoring.',
    unsupported: speech.RECOGNITION_ERRORS.unsupported,
    start: name => `You’re all set to learn ${name}.`,
    size: (words, topics) => `${words} words & phrases in ${topics} topics`,
    daily: n => `${n} exercises a day`, custom: n => `${n} a day`,
    first: (topic, n) => `Your first lesson: ${topic}, ${n} words`,
    begin: 'Start my first lesson', trip: 'Travelling soon? Start with the trip essentials',
    explore: 'Look around first', placement: name => `Already know some ${name}? Take a quick placement check`,
  },
  tr: {
    step: n => `Adım ${n} / ${STEPS.length}`, back: 'Geri',
    goal: 'Günlük hedefini belirle',
    goalHint: 'Her tekrar, yeni kelime ve alıştırma hedefe sayılır. Her gün biraz çalışmak daha etkili. Hedefini sonra değiştirebilirsin.',
    goalName: g => ({ 10: 'Hafif', 20: 'Düzenli', 40: 'Yoğun', 60: 'Çok yoğun' })[g.value],
    exercises: n => `${n} alıştırma`, time: g => `Günde ~${g.minutes} dk`,
    speaker: 'Hangi biçimi kullanıyorsun?', speakAs: 'Konuşurken kullandığım biçim', man: 'Eril', woman: 'Dişil',
    forms: name => `${name} derslerinde bazı “ben” ifadeleri konuşan kişiye göre değişir`,
    settings: 'Bunu Ayarlar’dan değiştirebilirsin.',
    sound: 'Sesi dene',
    soundHint: name => `${name} konuşmayı dinlemek için dokun. Ses doğru gelmiyorsa aşağıdaki ipucuyla yeni bir ses ekleyebilirsin.`,
    play: word => `“${word}” ifadesini dinle`,
    noAudio: 'Burada ses çalınamıyor.', retry: 'Sesler kontrol edilemedi. Tekrar denemek için dokun.',
    looking: name => `${name} ses aranıyor…`, ready: name => `${name} ses hazır · `, online: 'internet gerekli',
    reconnect: 'Çevrimiçi ses kullanılamıyor. İnternete bağlan veya çevrimdışı bir ses yükle.',
    install: name => `${name} ses bulunamadı. Cihazının metin okuma ayarlarından bir ses ekle. Bu sırada hecelerle telaffuz çalışabilirsin.`,
    help: 'Cihaz için adımlar (İngilizce)', download: 'Ses verilerini yükle',
    practice: 'Konuşma alıştırması',
    mic: 'Konuşma alıştırması için mikrofona dokun. Cihazın, puanlama için sesini konuşma tanıma hizmeti sağlayıcısına gönderebilir.',
    unsupported: isNative() ? 'Bu cihazda konuşma tanıma kullanılamıyor.' : 'Bu tarayıcıda konuşma tanıma kullanılamıyor. Chrome, Edge veya Safari’yi dene.',
    afternoon: 'İyi günler',
    start: name => `${name} öğrenmeye hazırsın.`,
    size: (words, topics) => `${topics} konuda ${words} kelime ve ifade`,
    daily: n => `Günde ${n} alıştırma`, custom: n => `Günde ${n}`,
    first: (topic, n) => `İlk dersin · ${topic}, ${n} kelime`,
    begin: 'İlk dersime başla', trip: 'Yakında yolculuk mu var? Seyahat ifadeleriyle başla',
    explore: 'Önce keşfet', placement: name => `Biraz ${name} biliyor musun? Kısa bir testle seviyeni öğren`,
  },
  uk: {
    step: n => `Крок ${n} з ${STEPS.length}`, back: 'Назад',
    goal: 'Оберіть щоденну ціль',
    goalHint: 'Зараховуємо кожне повторення, нове слово й вправу. Краще потроху щодня, ніж зрідка й довго. Ціль можна змінити.',
    goalName: g => ({ 10: 'Легко', 20: 'Помірно', 40: 'Активно', 60: 'Інтенсивно' })[g.value],
    exercises: n => `${n} вправ`, time: g => `~${g.minutes} хв на день`,
    speaker: 'Яку форму ви вживаєте?', speakAs: 'Говорю про себе', man: 'У чоловічому роді', woman: 'У жіночому роді',
    forms: name => `${name} мова має різні форми деяких фраз із «я» залежно від того, хто говорить`,
    settings: 'Вибір можна змінити в налаштуваннях.',
    sound: 'Перевірте звук',
    soundHint: name => `${name} мова на слух. Натисніть, щоб послухати. Якщо звучить неприродно, нижче є підказка, як додати голос.`,
    play: word => `Прослухати «${word}»`,
    noAudio: 'Тут звук недоступний.', retry: 'Не вдалося перевірити голоси. Натисніть, щоб спробувати ще раз.',
    looking: name => `Пошук голосу · ${name}…`, ready: name => `${name} · голос готовий · `, online: 'потрібен інтернет',
    reconnect: 'Онлайн-голос недоступний. Під’єднайтеся до інтернету або встановіть офлайн-голос.',
    install: name => `${name} мова без озвучення. Додайте голос у налаштуваннях синтезу мовлення на пристрої. Поки що тренуйте вимову за складами.`,
    help: 'Інструкції для пристрою англійською', download: 'Встановити голос',
    practice: 'Розмовна практика',
    mic: 'Натисніть мікрофон і говоріть. Для оцінювання пристрій може надіслати звук постачальнику послуг розпізнавання мовлення.',
    unsupported: isNative() ? 'На цьому пристрої розпізнавання мовлення недоступне.' : 'У цьому браузері розпізнавання мовлення недоступне. Спробуйте Chrome, Edge або Safari.',
    start: name => `Усе готово! Ваша мова для вивчення · ${name}.`,
    size: (words, topics) => `Слова та фрази · ${words}. Теми · ${topics}`,
    daily: n => `${n} вправ на день`, custom: n => `${n} на день`,
    first: (topic, n) => `Перший урок · ${topic} (${n} ${({ one: 'слово', few: 'слова' })[new Intl.PluralRules('uk').select(n)] || 'слів'})`,
    begin: 'Почати перший урок', trip: 'Скоро в дорогу? Почніть із фраз для подорожі',
    explore: 'Спочатку ознайомитися', placement: () => 'Уже трохи знаєте мову? Пройдіть короткий тест на рівень',
  },
  ja: {
    step: n => `全${STEPS.length}ステップの${n}番目`, back: '戻る',
    goal: '1日の目標を決めよう',
    goalHint: '復習も新しい単語も練習問題も目標に含まれます。毎日少しずつ続けましょう。目標はあとで変更できます。',
    goalName: g => ({ 10: '気軽に', 20: 'コツコツ', 40: 'しっかり', 60: '集中的に' })[g.value],
    exercises: n => `${n}問`, time: g => `1日約${g.minutes}分`,
    speaker: 'どの形で話しますか？', speakAs: '自分について話すときの形', man: '男性形', woman: '女性形',
    forms: name => `${name}では、話す人によって「私」を主語にした表現の形が変わることがあります`,
    settings: 'あとで設定から変更できます。',
    sound: '音声を確認しよう',
    soundHint: name => `タップして${name}を聞いてみましょう。不自然に聞こえるときは、下のヒントを参考に音声を追加してください。`,
    play: word => `「${word}」を再生`,
    noAudio: 'ここでは音声を再生できません。', retry: '音声を確認できませんでした。タップしてもう一度お試しください。',
    looking: name => `${name}の音声を検索中…`, ready: name => `${name}の音声を準備できました · `, online: 'インターネット接続が必要です',
    reconnect: 'オンライン音声を使えません。インターネットに接続するか、オフライン音声を追加してください。',
    install: name => `${name}の音声がありません。端末の読み上げ設定で音声を追加してください。音節の表示でも発音を確認できます。`,
    help: '端末ごとの手順（英語）', download: '音声データをインストール',
    practice: 'スピーキング練習',
    mic: 'マイクをタップして話す練習をしましょう。採点のため、端末から音声認識サービスの提供元に音声が送信される場合があります。',
    unsupported: isNative() ? 'この端末では音声認識を使えません。' : 'このブラウザでは音声認識を使えません。Chrome、Edge、Safari でお試しください。',
    afternoon: 'こんにちは',
    start: name => `${name}を学ぶ準備ができました。`,
    size: (words, topics) => `${topics}トピック、単語・フレーズ${words}件`,
    daily: n => `1日${n}問`, custom: n => `1日${n}問`,
    first: (topic, n) => `最初のレッスン · ${topic}（${n}語）`,
    begin: '最初のレッスンを始める', trip: '旅行の予定がありますか？ 旅の基本フレーズから始める',
    explore: 'まずはアプリを見てみる', placement: name => `${name}を少し知っていますか？ 短いテストでレベルを確認`,
  },
  ar: {
    step: n => `الخطوة ${n} من ${STEPS.length}`, back: 'رجوع',
    goal: 'حدّد هدفك اليومي',
    goalHint: 'كل مراجعة وكلمة جديدة وتمرين تقرّبك من هدفك. تعلّم قليلًا كل يوم، ويمكنك تغيير الهدف لاحقًا.',
    goalName: g => ({ 10: 'خفيف', 20: 'منتظم', 40: 'مكثّف', 60: 'مكثّف جدًا' })[g.value],
    exercises: n => n === '١٠' ? '١٠ تمارين' : `${n} تمرينًا`,
    time: g => `حوالي ${g.minutes} ${g.minutes > 10 ? 'دقيقة' : 'دقائق'} يوميًا`,
    speaker: 'بأيّ صيغة تتحدّث؟', speakAs: 'أتحدّث عن نفسي', man: 'بصيغة المذكّر', woman: 'بصيغة المؤنّث',
    forms: name => `في ${name}، تختلف بعض عبارات «أنا» بحسب المتحدّث`,
    settings: 'يمكنك تغيير ذلك من الإعدادات.',
    sound: 'جرّب الصوت',
    soundHint: name => `اضغط لتسمع النطق باللغة ${name}. إذا لم يكن الصوت طبيعيًا، ستجد أدناه طريقة إضافة صوت.`,
    play: word => `استمع إلى «${word}»`,
    noAudio: 'الصوت غير متاح هنا.', retry: 'تعذّر التحقّق من الأصوات. اضغط للمحاولة مجددًا.',
    looking: name => `جارٍ البحث عن صوت للغة ${name}…`, ready: name => `صوت اللغة ${name} جاهز · `, online: 'يتطلّب اتصالًا بالإنترنت',
    reconnect: 'الصوت عبر الإنترنت غير متاح. اتصل بالإنترنت أو نزّل صوتًا يعمل دون اتصال.',
    install: name => `لا يوجد صوت للغة ${name}. أضف صوتًا من إعدادات تحويل النص إلى كلام في جهازك. يمكنك التدرّب على النطق بمساعدة المقاطع الصوتية المكتوبة.`,
    help: 'خطوات خاصة بجهازك بالإنجليزية', download: 'تثبيت بيانات الصوت',
    practice: 'التدرّب على المحادثة',
    mic: 'اضغط على الميكروفون للتدرّب على الكلام. قد يرسل جهازك الصوت إلى مزوّد خدمة التعرّف على الكلام لتقييم نطقك.',
    unsupported: isNative() ? 'التعرّف على الكلام غير متاح على هذا الجهاز.' : 'التعرّف على الكلام غير متاح في هذا المتصفّح. جرّب Chrome أو Edge أو Safari.',
    afternoon: 'طاب نهارك',
    start: name => `كل شيء جاهز لتعلّم ${name}.`,
    size: (words, topics) => `عدد الكلمات والعبارات ${words} · عدد المواضيع ${topics}`,
    daily: n => n === '١٠' ? '١٠ تمارين يوميًا' : `${n} تمرينًا يوميًا`, custom: n => `${n} يوميًا`,
    first: (topic, n) => `درسك الأول · ${topic} (عدد الكلمات ${n})`,
    begin: 'ابدأ درسي الأول', trip: 'هل ستسافر قريبًا؟ ابدأ بعبارات السفر الأساسية',
    explore: 'استكشف التطبيق أولًا', placement: name => `هل تعرف بعض ${name}؟ جرّب اختبارًا قصيرًا لتحديد مستواك`,
  },
};

export const welcomeLabels = from => copy[from] || copy.en;

export default function welcome(ctx, stepArg) {
  const { lang, store } = ctx;
  const step = Math.max(0, STEPS.indexOf(stepArg));
  const { from } = currentPair(ctx);
  const text = welcomeLabels(from);
  const prompts = languageLabels(from);
  const name = prompts.names[lang.code];
  const rtl = from === 'ar';
  // Western digits for every reader, Arabic too: every other screen draws them that way.
  const number = n => n;
  const forward = () => icon(rtl ? 'back' : 'arrow', 18);
  const target = { lang: lang.code, dir: lang.dir || 'auto' };
  let goal = ctx.settings.dailyGoal;

  function finish(path) {
    store.updateSettings({ dailyGoal: goal, onboarded: true });
    ctx.go(path);
  }
  // Steps replace each other in place (no history entry for each).
  const goTo = (i) => (ctx.replace ? ctx.replace(`/welcome/${STEPS[i]}`) : ctx.go(`/welcome/${STEPS[i]}`));

  const dots = h('ol', { class: 'step-dots', 'aria-label': text.step(number(step + 1)) },
    STEPS.map((_, i) => h('li', { class: i < step ? 'done' : i === step ? 'now' : null, 'aria-hidden': 'true' })));
  const top = h('div', { class: 'welcome-top' },
    step > 0
      ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': text.back, onclick: () => goTo(step - 1) }, icon(rtl ? 'arrow' : 'back', 22))
      : h('span', { class: 'spacer' }),
    dots,
    step > 0 && step < STEPS.length - 1
      ? h('button', { type: 'button', class: 'link-btn welcome-skip', onclick: () => goTo(STEPS.length - 1) }, label('Skip', from))
      : h('span', { class: 'spacer' }));

  let body;
  let foot;
  if (step === 0) {
    // Preview both choices locally. Continue commits the pair in a single snapshot,
    // so a failed save leaves the current course and its progress untouched.
    const original = currentPair(ctx);
    let chosen = original;
    const heading = h('h1');
    const intro = h('p');
    const hero = h('section', { class: 'welcome-hero' },
      h('img', { src: 'icons/icon.svg', alt: '', width: 52, height: 52 }), heading, intro);
    const next = h('button', {
      type: 'button', class: 'btn primary wide step-next',
      onclick: async () => {
        if (chosen.lang === original.lang && chosen.from === original.from) return goTo(1);
        picker.disabled = next.disabled = existing.disabled = true;
        if (!(await switchPair(ctx, chosen, '/welcome/' + STEPS[1]))) {
          picker.disabled = next.disabled = existing.disabled = false;
          next.focus();
        }
      },
    });
    // Opening Sync is reversible. Only an actual merge with progress
    // (store.applySync) or the final welcome step completes setup.
    const existing = h('button', { type: 'button', class: 'btn ghost wide', onclick: () => ctx.go('/sync') });
    function preview(pair) {
      chosen = pair;
      const text = languageLabels(pair.from);
      for (const el of [hero, dots, next, existing]) {
        el.lang = pair.from;
        el.dir = pair.from === 'ar' ? 'rtl' : 'ltr';
      }
      dots.setAttribute('aria-label', text.step);
      heading.textContent = text.welcome;
      intro.textContent = text.intro;
      set(next, text.next, icon('arrow', 18)); // mirrored by the stylesheet when the button reads right to left
      existing.textContent = text.existing;
    }
    const picker = languageCards(ctx, { onDraft: preview });
    preview(chosen);
    body = [hero, picker];
    foot = [next, existing];
  } else if (step === 1) {
    const goalButtons = GOALS.map((g) => h('button', {
      type: 'button',
      class: `choice${g.value === goal ? ' selected' : ''}`,
      style: { textAlign: 'start' },
      'aria-pressed': String(g.value === goal),
      onclick: (e) => {
        goal = g.value;
        store.updateSettings({ dailyGoal: goal });
        goalButtons.forEach((b) => { b.classList.toggle('selected', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); });
      },
    }, h('b', null, text.goalName(g)), h('small', null, text.exercises(number(g.value))), h('small', null, text.time(g))));
    // Ukrainian and Arabic change some “I …” phrases with the speaker: ask once, here.
    const speakAs = store.getSettings().speakAs === 'f' ? 'f' : 'm';
    const speaker = lang.feminine ? h('section', { class: 'welcome-speaker' },
      h('h2', { class: 'section-title' }, text.speaker),
      h('p', { class: 'hint' }, text.forms(name), ' (', h('bdi', target, lang.code === 'uk' ? 'Я згоден / Я згодна' : 'آسِف / آسِفَة'),
        from === 'ja' ? ')。' : '). ', text.settings),
      h('div', { class: 'pill-row', role: 'group', 'aria-label': text.speakAs }, [['m', text.man], ['f', text.woman]].map(([value, label]) => h('button', {
        type: 'button', class: `pill${speakAs === value ? ' selected' : ''}`, 'aria-pressed': String(speakAs === value),
        // The choice changes the language pack, so the app reloads (and comes back to this step).
        onclick: () => { if (value !== speakAs) return switchSpeaker(ctx, value); },
      }, label)))) : null;
    body = [
      h('h1', { class: 'welcome-step-title' }, text.goal),
      h('p', { class: 'hint' }, text.goalHint),
      h('div', { class: 'choice-grid' }, goalButtons),
      speaker,
    ];
    foot = [h('button', { type: 'button', class: 'btn primary wide step-next', onclick: () => goTo(2) }, prompts.next, forward())];
  } else if (step === 2) {
    const voiceStatus = h('p', { class: 'hint', 'aria-live': 'polite' });
    const banner = from === 'en' ? voiceBanner(ctx) : h('div', { class: 'banner', hidden: true, role: 'note' });
    // Keep the pack's detailed OS-specific instructions accessible in English,
    // with the immediate action and Android installer in the teaching language.
    const updateHelp = () => {
      if (from === 'en') return;
      banner.hidden = !speech.ttsSupported() || speech.canSpeak(lang.speechLang) !== false;
      if (banner.hidden) return;
      if (speech.needsConnection(lang.speechLang)) return set(banner, text.reconnect);
      const help = lang.voiceHelp[platform()] || lang.voiceHelp.other;
      set(banner, text.install(name),
        help && h('details', null, h('summary', null, text.help), h('p', { lang: 'en', dir: 'ltr' }, help)),
        speech.canInstallVoices() && h('div', null,
          h('button', { type: 'button', class: 'btn small', onclick: () => speech.installVoices() }, text.download)));
    };
    const updateVoice = () => {
      updateHelp();
      if (!speech.ttsSupported()) return set(voiceStatus, text.noAudio);
      if (speech.voiceLookupFailed()) return set(voiceStatus, text.retry);
      if (!speech.voicesReady()) return set(voiceStatus, text.looking(name));
      const sample = lang.speech(lang.sampleSentence);
      const saved = store.getSettings().voices;
      const v = speech.pickVoice(sample.lang, {
        regions: sample.regions, voiceURI: saved?.[sample.lang] ?? saved?.[lang.code],
      });
      set(voiceStatus, v ? ['✓ ', text.ready(name), h('bdi', { dir: 'auto' }, speech.voiceLabel(v)),
        speech.isOnlineVoice(v) ? ' · ' + text.online : ''] : '');
    };
    updateVoice();
    ctx.onCleanup(speech.onVoicesChanged(updateVoice));
    body = [
      h('h1', { class: 'welcome-step-title' }, text.sound),
      h('p', { class: 'hint' }, text.soundHint(name)),
      h('div', { class: 'welcome-sound' },
        h('button', { type: 'button', class: 'big-play', 'aria-label': text.play(lang.greeting), onclick: () => ctx.say(lang.sampleSentence) }, icon('volume', 40)),
        h('p', null, h('b', target, lang.greeting)),
        voiceStatus),
      banner,
      h('div', { class: 'chip-row center-row' }, lang.sampleWords.map(([w, en]) => {
        const meaning = lang.translate?.(lang.code === 'en' ? w : en) || (en === 'good afternoon' && text.afternoon);
        return h('button', { type: 'button', class: 'chip', onclick: () => ctx.say(w) }, icon('volume', 14),
          h('b', target, w), h('span', { lang: meaning ? from : 'en', dir: 'auto' }, meaning || en));
      })),
      h('section', { class: 'card' },
        h('h2', { class: 'card-title' }, '🎙️ ', text.practice),
        recognitionHint(ctx, text.mic, text.unsupported, { class: 'hint', style: { margin: 0 } })),
    ];
    foot = [h('button', { type: 'button', class: 'btn primary wide step-next', onclick: () => goTo(3) }, prompts.next, forward())];
  } else {
    const g = GOALS.find((x) => x.value === goal);
    body = [
      h('section', { class: 'welcome-ready' },
        h('h1', { class: 'welcome-step-title' }, h('span', target, lang.welcome)),
        h('p', { class: 'hint' }, text.start(name)),
        h('ul', { style: { textAlign: 'start' } },
          h('li', null, h('span', { 'aria-hidden': 'true' }, lang.flag), h('span', null, h('b', null, name), ' · ', text.size(number(lang.words.length), number(lang.categories.length)))),
          h('li', null, h('span', { 'aria-hidden': 'true' }, '🎯'), h('span', null, h('b', null, g ? text.goalName(g) : text.custom(number(goal))), g ? ' · ' + text.daily(number(g.value)) : '')),
          h('li', null, h('span', { 'aria-hidden': 'true' }, '📚'), h('span', null, text.first(`${lang.categories[0].emoji} ${lang.categories[0].name}`, number(ctx.settings.lessonSize)))))),
    ];
    foot = [
      h('button', { type: 'button', class: 'btn primary wide step-next', onclick: () => finish(`/learn/${lang.categories[0].id}`) },
        text.begin, forward()),
      h('button', { type: 'button', class: 'btn wide', onclick: () => finish('/learn/kit') }, '🎒 ', text.trip),
      h('button', { type: 'button', class: 'btn ghost wide', onclick: () => finish('/') }, text.explore),
      h('button', { type: 'button', class: 'link-btn', onclick: () => finish('/placement') }, text.placement(name)),
    ];
  }

  // Moving between steps re-renders this screen: start each step at its heading.
  if (stepArg) {
    setTimeout(() => {
      const title = document.querySelector('.welcome-body h1');
      if (!title?.isConnected) return;
      title.setAttribute('tabindex', '-1');
      title.focus({ preventScroll: true });
    }, 0);
  }

  return h('div', { class: 'view welcome', lang: from, dir: rtl ? 'rtl' : 'ltr' },
    top,
    h('div', { class: 'welcome-body' }, body),
    h('div', { class: 'welcome-foot' }, foot));
}
