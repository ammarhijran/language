// Order is part of the learning path. Progress uses the spelling-based IDs in vocab.js.
export const topics = [
  {
    id: 'essentials', name: 'Greetings', native: 'First words', emoji: '👋', level: 'A1', group: 'words', stage: 1,
    targets: [
      "hello", "hi", "good morning", "good evening",
      "good night", "goodbye", "see you", "thanks",
      "thank you", "please", "yes", "no",
      "okay", "I'm sorry", "excuse me", "welcome",
    ],
  },
  {
    id: 'numbers', name: 'Numbers', native: 'Counting and prices', emoji: '🔢', level: 'A1', group: 'words', stage: 1,
    targets: [
      "zero", "one", "two", "three",
      "four", "five", "six", "seven",
      "eight", "nine", "ten", "twenty",
      "thirty", "forty", "fifty", "sixty",
      "seventy", "eighty", "ninety", "hundred",
      "thousand", "million",
    ],
  },
  {
    id: 'people', name: 'People', native: 'Family and friends', emoji: '👪', level: 'A1', group: 'words', stage: 1,
    targets: [
      "mother", "father", "brother", "sister",
      "son", "daughter", "child", "baby",
      "family", "friend", "neighbor", "teacher",
      "student", "grandmother", "grandfather", "person",
    ],
  },
  {
    id: 'food', name: 'Food and drink', native: 'At the table', emoji: '🍎', level: 'A1', group: 'words', stage: 1,
    targets: [
      "water", "bread", "tea", "coffee",
      "milk", "cheese", "egg", "honey",
      "butter", "chicken", "fish", "soup",
      "fruit", "apple", "salt", "breakfast",
    ],
  },
  {
    id: 'time', name: 'Time', native: 'Making a plan', emoji: '🕰️', level: 'A1', group: 'words', stage: 1,
    targets: [
      "day", "week", "month", "year",
      "hour", "minute", "today", "tomorrow",
      "yesterday", "now", "morning", "noon",
      "evening", "night", "Friday", "Sunday",
    ],
  },
  {
    id: 'describe', name: 'Describing things', native: 'Colors and contrasts', emoji: '🎨', level: 'A1', group: 'words', stage: 1,
    targets: [
      "red", "blue", "green", "yellow",
      "black", "white", "big", "small",
      "new", "old", "hot", "cold",
      "easy", "difficult", "expensive", "cheap",
    ],
  },
  {
    id: 'travel', name: 'Getting around', native: 'Around town', emoji: '🚆', level: 'A1', group: 'words', stage: 1,
    targets: [
      "school", "hospital", "hotel", "restaurant",
      "bank", "pharmacy", "city", "village",
      "street", "airport", "bus", "train",
      "taxi", "ticket", "here", "there",
    ],
  },
  {
    id: 'home', name: 'At home', native: 'Rooms and objects', emoji: '🔑', level: 'A1', group: 'words', stage: 1,
    targets: [
      "door", "window", "chair", "table",
      "bed", "room", "kitchen", "bathroom",
      "key", "phone", "book", "bag",
      "money", "spoon", "fork", "knife",
    ],
  },
  {
    id: 'questions', name: 'Questions', native: 'Finding out', emoji: '❓', level: 'A1', group: 'words', stage: 1,
    targets: [
      "what", "who", "where", "why",
      "how", "when", "how many", "how much",
      "which", "this", "that", "these",
    ],
  },
  {
    id: 'verbs', name: 'Actions', native: 'Everyday verbs', emoji: '🚶', level: 'A1', group: 'words', stage: 1,
    targets: [
      "come", "go", "want", "know",
      "see", "speak", "understand", "read",
      "write", "drink", "sleep", "learn",
      "give", "open", "wait", "listen",
    ],
  },
  {
    id: 'body', name: 'Body and health', native: 'At the clinic', emoji: '🩺', level: 'A2', group: 'words', stage: 2,
    targets: [
      "head", "eye", "ear", "nose",
      "mouth", "tooth", "hand", "heart",
      "stomach", "medicine", "doctor", "cough",
      "headache", "allergy", "appointment", "ambulance",
    ],
  },
  {
    id: 'nature', name: 'Outdoors', native: 'Weather and wildlife', emoji: '🌳', level: 'A2', group: 'words', stage: 2,
    targets: [
      "sun", "rain", "snow", "wind",
      "sea", "mountain", "river", "lake",
      "tree", "sky", "cat", "dog",
      "bird", "horse", "flower", "forest",
    ],
  },
  {
    id: 'months', name: 'The year', native: 'Dates and seasons', emoji: '📆', level: 'A2', group: 'words', stage: 2,
    targets: [
      "January", "February", "March", "April",
      "May", "June", "July", "August",
      "September", "October", "November", "December",
      "spring", "summer", "winter", "birthday",
    ],
  },
  {
    id: 'school', name: 'Learning', native: 'Words and ideas', emoji: '💡', level: 'A2', group: 'words', stage: 2,
    targets: [
      "dictionary", "word", "sentence", "page",
      "university", "example", "mistake", "explain",
      "repeat", "question", "answer", "language",
    ],
  },
  {
    id: 'tech', name: 'Technology', native: 'Keeping in touch', emoji: '📱', level: 'A2', group: 'words', stage: 2,
    targets: [
      "internet", "charger", "password", "video call",
      "voice message", "screenshot", "email", "screen",
      "share", "send", "delete", "computer",
    ],
  },
  {
    id: 'jobs', name: 'Work', native: 'Jobs and services', emoji: '💼', level: 'A2', group: 'words', stage: 2,
    targets: [
      "engineer", "driver", "nurse", "lawyer",
      "dentist", "pharmacist", "hairdresser", "software developer",
      "shop assistant", "worker", "cook", "waiter",
    ],
  },
  {
    id: 'media', name: 'Media', native: 'News and discussion', emoji: '📰', level: 'B1', group: 'words', stage: 2,
    targets: [
      "newspaper", "magazine", "channel", "article",
      "social media", "podcast", "headline", "interview",
      "comment", "television",
    ],
  },
  {
    id: 'landscape', name: 'Our environment', native: 'Places and change', emoji: '🌍', level: 'B1', group: 'words', stage: 2,
    targets: [
      "valley", "island", "waterfall", "climate",
      "pollution", "recycling", "desert", "environment",
      "protect", "nature",
    ],
  },
  {
    id: 'p-smalltalk', name: 'Introductions', native: 'Getting to know you', emoji: '🤝', level: 'A1', group: 'phrases', stage: 1,
    targets: [
      "How are you?", "What's your name?", "Nice to meet you.", "Where are you from?",
      "Where do you live?", "What do you do?", "How was your day?", "I'm fine.",
      "How old are you?", "Do you have any brothers or sisters?",
    ],
  },
  {
    id: 'p-cafe', name: 'At a café', native: 'Ordering and paying', emoji: '☕', level: 'A1', group: 'phrases', stage: 1,
    targets: [
      "Could I have the menu?", "What do you recommend?", "I'm vegetarian.", "Can we pay separately?",
      "Is service included?", "A table for two, please.", "The bill, please.", "Can I pay by card?",
    ],
  },
  {
    id: 'p-language', name: 'Asking for help', native: 'Keeping a conversation going', emoji: '💬', level: 'A1', group: 'phrases', stage: 1,
    targets: [
      "What does this mean?", "Could you repeat that?", "Could you write it down?", "How do you spell it?",
      "How do you pronounce this?", "I don't understand.", "Do you speak English?", "Could you help me?",
    ],
  },
  {
    id: 'p-directions', name: 'On the move', native: 'Finding your way', emoji: '🗺️', level: 'A2', group: 'phrases', stage: 1,
    targets: [
      "Where can I buy a ticket?", "Is it far from here?", "Where is the nearest pharmacy?", "What time is it?",
      "Is this seat free?", "Could I have a window seat?", "Where do I check in?", "Is breakfast included?",
    ],
  },
  {
    id: 'p-shop', name: 'Shopping', native: 'Making a choice', emoji: '🛍️', level: 'A2', group: 'phrases', stage: 2,
    targets: [
      "How much is this?", "Can I try this on?", "I'll take this.", "That's too expensive.",
      "I'd like to return this.", "I'd like my money back.", "Is there a student discount?", "Keep the change.",
    ],
  },
  {
    id: 'p-help', name: 'Urgent needs', native: 'Explaining a problem', emoji: '🚑', level: 'A2', group: 'phrases', stage: 2,
    targets: [
      "I need a doctor.", "I don't feel well.", "It hurts here.", "I have a fever.",
      "I have a sore throat.", "Call an ambulance!", "I've lost my passport.", "Call the police!",
    ],
  },
  {
    id: 'p-work', name: 'Working together', native: 'Plans and deadlines', emoji: '🗓️', level: 'B1', group: 'phrases', stage: 2,
    targets: [
      "Are you free this evening?", "Where shall we meet?", "When are you available?", "When's the deadline?",
      "I'll send it to you today.", "I'm working from home today.", "How long will it take?", "Does that suit you?",
    ],
  },
  {
    id: 'p-opinions', name: 'Opinions', native: 'Agreeing and responding', emoji: '💭', level: 'B1', group: 'phrases', stage: 2,
    targets: [
      "What do you think?", "I agree with you.", "What do you mean?", "That makes sense.",
      "I think so too.", "It depends.", "I can't believe it!", "I'm proud of you.",
    ],
  },
  {
    id: 'everyday', name: 'Everyday speech', native: 'Short expressions', emoji: '👋', level: 'A2', group: 'talk', stage: 1,
    targets: [
      "What's new?", "Just a sec!", "Take care!", "Long time no see!",
      "Of course.", "You're welcome.", "Let's keep in touch.", "Have a good trip!",
      "Where is the toilet?", "I need help.", "Slower, please.", "I'm lost.",
    ],
  },
];
