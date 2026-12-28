// One common sound per letter, anchored to the word that demonstrates it.
export const alphabet = [
  ['a', 'æ', 'apple', 'a fruit', 'Open your mouth wide and keep the tongue forward.'],
  ['b', 'b', 'bread', 'a baked food', 'Close the lips, then release with voice.'],
  ['c', 'k', 'cat', 'a pet', 'Here c sounds like k. In city the same letter sounds like s.'],
  ['d', 'd', 'dog', 'a pet', 'Start with your tongue just behind your upper teeth.'],
  ['e', 'ɛ', 'egg', 'a breakfast food', 'Keep the vowel short and relaxed.'],
  ['f', 'f', 'fish', 'a swimming animal', 'Blow gently between your upper teeth and lower lip.'],
  ['g', 'ɡ', 'green', 'a color', 'Start at the back of the mouth, as in go.'],
  ['h', 'h', 'hand', 'part of the body', 'Let air flow freely. In hour the h is silent.'],
  ['i', 'ɪ', 'in', 'inside', 'Use a short, relaxed vowel, as in sit.'],
  ['j', 'dʒ', 'June', 'the sixth month', 'Make a brief d sound and release into a soft buzz.'],
  ['k', 'k', 'key', 'opens a lock', 'Make a short puff of air. Before n in knife, k is silent.'],
  ['l', 'l', 'lake', 'an area of water', 'Touch behind the upper teeth. Air flows around the tongue.'],
  ['m', 'm', 'milk', 'a drink', 'Close your lips and hum through your nose.'],
  ['n', 'n', 'night', 'after dark', 'Press your tongue behind the upper teeth and hum.'],
  ['o', 'oʊ', 'open', 'let someone in', 'Round the lips a little more as the vowel ends.'],
  ['p', 'p', 'page', 'part of a book', 'Release your lips with a short puff of air.'],
  ['q', 'kw', 'question', 'something you ask', 'Let k flow straight into w. The u helps make that sound.'],
  ['r', 'ɹ', 'rain', 'water from clouds', 'Lift the tongue without touching the roof of your mouth.'],
  ['s', 's', 'sun', 'a star', 'Use a quiet hiss. At the end of is the letter has a buzz.'],
  ['t', 't', 'tea', 'a drink', 'Release the tongue from behind the upper teeth.'],
  ['u', 'ʌ', 'up', 'higher', 'Relax the lips for this short central vowel.'],
  ['v', 'v', 'valley', 'land between hills', 'Touch the lower lip with your upper teeth and add voice.'],
  ['w', 'w', 'water', 'a drink', 'Round your lips and move quickly into the vowel.'],
  ['x', 'ks', 'box', 'a container', 'Here x comes at the end. Join k and s without a vowel.'],
  ['y', 'j', 'yes', 'a positive answer', 'Glide into the vowel with your tongue high and forward.'],
  ['z', 'z', 'zero', 'the number 0', 'Use the same tongue position as s and add voice.'],
].map(([lower, ipa, word, meaning, hint]) => ({
  lower, upper: lower.toUpperCase(), ipa, hint, ex: [word, meaning],
  special: 'cilrvwx'.includes(lower), noNote: true,
}));

export const soundTips = [
  {
    id: 'th', title: 'Two sounds for th', ipa: 'θ, ð',
    body: 'Rest the tip of your tongue lightly between your teeth. Let air pass for three. Keep it in place and add voice for these. Feel your throat vibrate.',
    examples: [['three', '3'], ['month', 'part of a year'], ['these', 'several nearby things'], ['mother', 'a parent']],
  },
  {
    id: 'w-v', title: 'Round or touch', ipa: 'w, v',
    body: 'For w, start with round lips. For v, touch your lower lip with your top teeth. Watch your mouth in a mirror as you alternate west and vest.',
    examples: [['west', 'a direction'], ['vest', 'a garment'], ['window', 'a glass opening'], ['village', 'a small community']],
  },
  {
    id: 'r', title: 'An American r', ipa: 'ɹ',
    body: 'Raise the sides of your tongue toward your back teeth. Keep the tip free. In a US accent you can still hear the r after a vowel in car.',
    examples: [['rain', 'wet weather'], ['river', 'flowing water'], ['car', 'a vehicle']],
  },
  {
    id: 'l', title: 'Where the tongue touches', ipa: 'l',
    body: 'Start light with the tongue touching just behind your top teeth. Change to right by lifting it away. In milk, the back of the tongue also rises.',
    examples: [['light', 'brightness'], ['right', 'opposite of left'], ['milk', 'a drink']],
  },
  {
    id: 's-z', title: 'Hiss or buzz', ipa: 's, z',
    body: 'Keep the air moving and add voice to change s into z. The letter s can represent either sound. Compare the endings of bus and nose.',
    examples: [['bus', 'public transport'], ['nose', 'part of the face'], ['easy', 'simple']],
  },
  {
    id: 'short-i', title: 'Sit and seat', ipa: 'ɪ, i',
    body: 'Relax your tongue and jaw for sit. Raise the front of the tongue and spread the lips more for seat. Listen for a different vowel quality as well as length.',
    examples: [['sit', 'take a seat'], ['seat', 'a place to sit'], ['milk', 'a drink'], ['sheep', 'a farm animal']],
  },
];

export const minimalPairs = [
  { contrast: 'ɪ / i', pairs: [['sit', 'take a seat', 'seat', 'a chair'], ['ship', 'a vessel', 'sheep', 'a farm animal'], ['fill', 'make full', 'feel', 'sense']] },
  { contrast: 'ɹ / l', pairs: [['right', 'correct', 'light', 'brightness'], ['road', 'a route', 'load', 'a cargo'], ['rice', 'a grain', 'lice', 'small insects']] },
  { contrast: 'w / v', pairs: [['west', 'a direction', 'vest', 'a garment'], ['wine', 'a drink', 'vine', 'a climbing plant']] },
  { contrast: 's / z', pairs: [['ice', 'frozen water', 'eyes', 'organs of sight'], ['bus', 'a vehicle', 'buzz', 'a low sound']] },
  { contrast: 'θ / s', pairs: [['thin', 'narrow', 'sin', 'a wrong act'], ['thick', 'wide or deep', 'sick', 'ill']] },
  { contrast: 'æ / ɛ', pairs: [['bad', 'poor', 'bed', 'a place to sleep'], ['man', 'a male adult', 'men', 'male adults']] },
];
