import { topics } from './topics.js';

// The target is the lookup key. For a word, the two following sentences
// give a context and a simpler way to express it. Phrases carry a second
// register when the same request can naturally be made another way.
const entries = new Map([
  // Greetings (A1)
  ["hello", ["a greeting", "Hello, welcome to our street.", "I'm happy to meet our new neighbor."]],
  ["hi", ["an informal greeting", "Hi, is this seat free?", "I'm greeting someone before I sit down."]],
  ["good morning", ["a greeting early in the day", "Good morning, did you sleep well?", "I'm asking about last night over breakfast."]],
  ["good evening", ["a greeting late in the day", "Good evening, do you have a table?", "I'm arriving at a restaurant for dinner."]],
  ["good night", ["a farewell before bed", "Good night, see you tomorrow.", "I'm leaving for bed."]],
  ["goodbye", ["a farewell", "We said goodbye at the station.", "We parted before the train left."]],
  ["see you", ["a friendly farewell", "See you at school tomorrow!", "We'll meet there the next day."]],
  ["thanks", ["a quick way to show gratitude", "Thanks for the ride home.", "I'm grateful you drove me back."]],
  ["thank you", ["an expression of gratitude", "Thank you for waiting.", "I appreciate your patience."]],
  ["please", ["a polite way to ask", "Please close the door.", "I'd like you to shut it."]],
  ["yes", ["a positive answer", "Yes, I'd love some tea.", "I'm accepting the offer."]],
  ["no", ["a negative answer", "No, I don't need a bag.", "I'm declining the offer."]],
  ["okay", ["an expression of agreement", "Okay, let's meet at six.", "Six works for both of us."]],
  ["I'm sorry", ["an apology", "I'm sorry I woke you.", "I regret interrupting your sleep."]],
  ["excuse me", ["a polite way to get attention", "Excuse me, is this your bag?", "I'm asking a stranger about a bag."]],
  ["welcome", ["a warm greeting on arrival", "Welcome to our new home!", "We're happy you're here."]],

  // Numbers (A1)
  ["zero", ["zero (0)", "The score is zero to zero.", "Neither team has scored."]],
  ["one", ["one (1)", "I have one ticket.", "I can take a single seat."]],
  ["two", ["two (2)", "We need two chairs.", "We each need a seat."]],
  ["three", ["three (3)", "Three buses stop here.", "This stop serves 3 buses."]],
  ["four", ["four (4)", "A square has four sides.", "Count its 4 straight edges."]],
  ["five", ["five (5)", "I'll be there in five minutes.", "I'll arrive in 5 minutes."]],
  ["six", ["six (6)", "The shop closes at six.", "It shuts at 6."]],
  ["seven", ["seven (7)", "A week has seven days.", "Count 7 days in a week."]],
  ["eight", ["eight (8)", "My son is eight years old.", "My son's age is 8."]],
  ["nine", ["nine (9)", "Our train leaves at nine.", "Departure is at 9."]],
  ["ten", ["ten (10)", "The meal costs ten dollars.", "The price is $10."]],
  ["twenty", ["twenty (20)", "Twenty students came to class.", "There were 20 learners present."]],
  ["thirty", ["thirty (30)", "The trip takes thirty minutes.", "The journey lasts half an hour."]],
  ["forty", ["forty (40)", "Forty people work here.", "This place has 40 workers."]],
  ["fifty", ["fifty (50)", "We paid fifty cents.", "We spent half a dollar."]],
  ["sixty", ["sixty (60)", "An hour has sixty minutes.", "There are 60 minutes in an hour."]],
  ["seventy", ["seventy (70)", "My grandfather turns seventy today.", "It's his 70th birthday."]],
  ["eighty", ["eighty (80)", "The hall seats eighty people.", "There is space for 80 guests."]],
  ["ninety", ["ninety (90)", "The game lasts ninety minutes.", "They play for an hour and a half."]],
  ["hundred", ["hundred (100)", "We planted a hundred trees.", "We put 100 trees in the ground."]],
  ["thousand", ["thousand (1,000)", "A thousand people came.", "There were 1,000 visitors."]],
  ["million", ["million (1,000,000)", "The city has a million residents.", "1,000,000 people live here."]],

  // People (A1)
  ["mother", ["a female parent", "My mother teaches music.", "My mom is a music teacher."]],
  ["father", ["a male parent", "My father works at home.", "My dad does his job from home."]],
  ["brother", ["a male sibling", "My brother lives in London.", "My parents' son lives in London."]],
  ["sister", ["a female sibling", "My sister plays the piano.", "My parents' daughter is a pianist."]],
  ["son", ["a parent's male child", "Our son starts school today.", "It's our boy's first day of school."]],
  ["daughter", ["a parent's female child", "Her daughter is a doctor.", "Her girl works in medicine."]],
  ["child", ["a young person", "Every child gets a book.", "Each young reader receives a book."]],
  ["baby", ["a very young child", "The baby is asleep.", "The little one is sleeping."]],
  ["family", ["a group of relatives", "My family eats together on Sundays.", "Our relatives share a weekly meal."]],
  ["friend", ["someone you like and trust", "I met a friend for lunch.", "I ate with someone I know well."]],
  ["neighbor", ["someone who lives nearby", "Our neighbor has a dog.", "The person next door owns a dog."]],
  ["teacher", ["someone who helps others learn", "Our teacher speaks English.", "The person leading our class speaks English."]],
  ["student", ["a person who studies", "I'm a student at the university.", "I study at the university."]],
  ["grandmother", ["a parent's mother", "My grandmother grows tomatoes.", "My grandma has tomatoes in her garden."]],
  ["grandfather", ["a parent's father", "My grandfather loves to read.", "My grandpa enjoys books."]],
  ["person", ["one human being", "Only one person is waiting.", "There's a single customer in line."]],

  // Food and drink (A1)
  ["water", ["a clear liquid you drink", "Can I have some water?", "I'd like a glass of water."]],
  ["bread", ["food baked from flour", "We buy fresh bread every morning.", "We get a new loaf each day."]],
  ["tea", ["a drink made with leaves", "Would you like some tea?", "May I make you a cup of tea?"]],
  ["coffee", ["a drink made from roasted beans", "I drink coffee without milk.", "I like my coffee black."]],
  ["milk", ["a white drink from cows", "Do we need more milk?", "Should I buy another carton of milk?"]],
  ["cheese", ["food made from milk", "There's cheese in the sandwich.", "This sandwich has a dairy filling."]],
  ["egg", ["a food laid by a hen", "I boiled an egg for breakfast.", "I cooked an egg in hot water."]],
  ["honey", ["a sweet food made by bees", "Add honey to the tea.", "Sweeten your tea with honey."]],
  ["butter", ["a yellow spread made from cream", "Put some butter on your bread.", "Spread butter on your slice."]],
  ["chicken", ["meat from a farm bird", "We had roast chicken for dinner.", "We ate poultry cooked in the oven."]],
  ["fish", ["an animal with fins and gills", "A small fish swam past us.", "We saw a little fish in the water."]],
  ["soup", ["a liquid dish", "This soup is too hot.", "Wait before you eat this soup."]],
  ["fruit", ["food such as apples and pears", "I eat fruit every day.", "I have some fruit daily."]],
  ["apple", ["a round fruit with a core", "She cut the apple in half.", "She made two pieces of the fruit."]],
  ["salt", ["a seasoning for food", "Can you pass the salt?", "I'd like to add salt to my food."]],
  ["breakfast", ["the first meal of the day", "What did you have for breakfast?", "What did you eat this morning?"]],

  // Time (A1)
  ["day", ["a period of 24 hours", "We stayed for one day.", "We were there for 24 hours."]],
  ["week", ["seven days", "I'll see you next week.", "We'll meet the following week."]],
  ["month", ["one part of the calendar year", "June is a short month.", "June has only thirty days."]],
  ["year", ["twelve months", "We moved here last year.", "We arrived the year before this one."]],
  ["hour", ["sixty minutes", "Give me an hour.", "I need sixty minutes."]],
  ["minute", ["sixty seconds", "Wait a minute, please.", "Please stay here for a short time."]],
  ["today", ["this day", "I'm working from home today.", "My office is at home for the day."]],
  ["tomorrow", ["the day after today", "Our guest arrives tomorrow.", "Our visitor will be here the next day."]],
  ["yesterday", ["the day before today", "I called you yesterday.", "I phoned you the day before."]],
  ["now", ["at this moment", "We can leave now.", "We're ready to go."]],
  ["morning", ["the early part of the day", "I walk every morning.", "I take a walk before noon each day."]],
  ["noon", ["twelve in the daytime", "Let's meet at noon.", "Let's get together at midday."]],
  ["evening", ["the end of the day", "Are you free this evening?", "Do you have plans for tonight?"]],
  ["night", ["the dark part of the day", "It rained all night.", "The rain lasted until morning."]],
  ["Friday", ["the day after Thursday", "The market opens on Friday.", "The market opens the day before Saturday."]],
  ["Sunday", ["the day before Monday", "We visit our family on Sunday.", "We see our relatives at the end of the weekend."]],

  // Describing things (A1)
  ["red", ["the color of a ripe tomato", "She wore a red coat.", "Her coat was the color of a tomato."]],
  ["blue", ["the color of a clear sky", "The door is blue.", "The door is the color of the sky."]],
  ["green", ["the color of fresh grass", "The light turned green.", "The signal said we could go."]],
  ["yellow", ["the color of a lemon", "The bus is bright yellow.", "The bus is the color of a lemon."]],
  ["black", ["the darkest color", "My bag is black.", "My bag is the color of coal."]],
  ["white", ["the color of snow", "We painted the room white.", "We used the color of snow on the walls."]],
  ["big", ["large in size", "This room is big enough.", "We have enough space here."]],
  ["small", ["little in size", "I'd like a small coffee.", "Please give me the smaller cup."]],
  ["new", ["recently made or bought", "I need a new phone.", "I'm ready to replace my phone."]],
  ["old", ["from a long time ago", "This is an old house.", "This building has stood here for years."]],
  ["hot", ["very warm", "The tea is still hot.", "Let the tea cool before you drink it."]],
  ["cold", ["low in temperature", "My hands are cold.", "I need to warm my hands."]],
  ["easy", ["simple to do", "The first question was easy.", "I had no trouble answering it."]],
  ["difficult", ["hard to do", "The last question was difficult.", "I struggled with the final question."]],
  ["expensive", ["costing a lot of money", "The hotel is too expensive.", "We can't afford to stay there."]],
  ["cheap", ["low in price", "Bus tickets are cheap.", "Taking the bus costs very little."]],

  // Getting around (A1)
  ["school", ["a place where children learn", "The school is near my house.", "I live close to the school."]],
  ["hospital", ["a place for medical treatment", "The ambulance took him to the hospital.", "He went there for urgent care."]],
  ["hotel", ["a place to pay for a room", "Our hotel is near the river.", "We're staying close to the water."]],
  ["restaurant", ["a place to order a meal", "This restaurant serves breakfast.", "You can eat your morning meal here."]],
  ["bank", ["a place that manages money", "I went to the bank for cash.", "I took money out of my account."]],
  ["pharmacy", ["a shop that sells medicine", "Is the pharmacy still open?", "Can I still buy medicine there?"]],
  ["city", ["a large town", "I live in a busy city.", "My home is in a large urban area."]],
  ["village", ["a small community in the countryside", "My parents live in a village.", "They live in a small rural community."]],
  ["street", ["a public road between buildings", "We live on the same street.", "Our houses are on one road."]],
  ["airport", ["a place where planes land", "We reached the airport early.", "We arrived before our flight."]],
  ["bus", ["a large road vehicle for passengers", "I take the bus to work.", "I travel to work by bus."]],
  ["train", ["a vehicle that runs on rails", "Our train leaves in an hour.", "We have an hour before departure by rail."]],
  ["taxi", ["a car you hire with a driver", "Could you call a taxi?", "Please arrange a ride for me."]],
  ["ticket", ["a pass for a journey or event", "Can I buy a ticket here?", "Can I pay here for the trip?"]],
  ["here", ["in this place", "You can sit here.", "This seat is available."]],
  ["there", ["in that place", "The bus stops over there.", "You can catch it at that spot."]],

  // At home (A1)
  ["door", ["the part you open to enter", "Please lock the door.", "Secure the entrance, please."]],
  ["window", ["a glass opening in a wall", "Can I open the window?", "May I let some air in?"]],
  ["chair", ["a seat for one person", "Pull up a chair.", "Come sit with us."]],
  ["table", ["furniture with a flat top", "Dinner is on the table.", "The meal is ready to eat."]],
  ["bed", ["a place to sleep", "It's time for bed.", "We should go to sleep."]],
  ["room", ["a space inside a building", "Your room is upstairs.", "Go up one floor to your room."]],
  ["kitchen", ["the room where you cook", "She's in the kitchen.", "She's in the cooking area."]],
  ["bathroom", ["a room for washing", "Where is the bathroom?", "Which room can I wash in?"]],
  ["key", ["a tool that opens a lock", "I can't find my key.", "I've lost what I need to unlock the door."]],
  ["phone", ["a device for making calls", "My phone is ringing.", "Someone is calling me."]],
  ["book", ["pages bound together to read", "I finished the book last night.", "I read the last page yesterday evening."]],
  ["bag", ["a container you carry", "My bag is full.", "I have no space left in my bag."]],
  ["money", ["what you use to pay", "We need more money.", "We don't have enough to pay."]],
  ["spoon", ["a utensil for eating soup", "I need a spoon for my soup.", "I need something to scoop up the soup."]],
  ["fork", ["a utensil with pointed prongs", "I eat pasta with a fork.", "I use a fork for my noodles."]],
  ["knife", ["a tool with a sharp blade", "Use this knife for the bread.", "Cut the loaf with this blade."]],

  // Questions (A1)
  ["what", ["asks about a thing", "What is in the box?", "Tell me what the box holds."]],
  ["who", ["asks about a person", "Who is at the door?", "Tell me the visitor's name."]],
  ["where", ["asks about a place", "Where is my phone?", "I can't find my phone."]],
  ["why", ["asks for a reason", "Why are you late?", "What made you late?"]],
  ["how", ["asks about a method", "How do I get there?", "Which way should I go?"]],
  ["when", ["asks about time", "When does the train leave?", "What time is the departure?"]],
  ["how many", ["asks for a count", "How many people are coming?", "Tell me the number of guests."]],
  ["how much", ["asks about price or quantity", "How much does it cost?", "What's the price?"]],
  ["which", ["asks you to choose", "Which bag is yours?", "Point to your bag."]],
  ["this", ["one thing close to you", "This is my seat.", "I sit right here."]],
  ["that", ["one thing farther away", "That is our train.", "The train over there is ours."]],
  ["these", ["several things close to you", "These are my keys.", "The keys here belong to me."]],

  // Actions (A1)
  ["come", ["move toward the speaker", "Come and sit with us.", "Join us here."]],
  ["go", ["move to another place", "I go to work by bus.", "I travel to work on the bus."]],
  ["want", ["wish to have something", "I want a cup of tea.", "I'd like some tea."]],
  ["know", ["have information", "Do you know the answer?", "Can you tell me the answer?"]],
  ["see", ["notice with your eyes", "I can see the sea.", "The sea is visible from here."]],
  ["speak", ["use your voice to talk", "Do you speak English?", "Can we talk in English?"]],
  ["understand", ["know what something means", "I understand the question.", "The question makes sense to me."]],
  ["read", ["look at and understand written words", "I read every night.", "I spend each evening with a book."]],
  ["write", ["put words on a page", "Please write your name here.", "Put your name on this line."]],
  ["drink", ["take liquid into your mouth", "I drink water with lunch.", "I have water at midday."]],
  ["sleep", ["rest with your eyes closed", "I sleep for eight hours.", "I get eight hours of rest."]],
  ["learn", ["gain a new skill", "I want to learn English.", "I'd like to study English."]],
  ["give", ["pass something to someone", "Give me a minute, please.", "Please wait a little."]],
  ["open", ["make a way through an entrance", "Can you open the door?", "Please let me in."]],
  ["wait", ["stay until something happens", "Please wait for me.", "Don't leave before I arrive."]],
  ["listen", ["pay attention to sounds", "Listen to the last word.", "Notice the sound at the end."]],

  // Body and health (A2)
  ["head", ["the part above your neck", "My head hurts.", "I have a headache."]],
  ["eye", ["an organ you see with", "Close one eye.", "Look with just one eye."]],
  ["ear", ["a part you hear with", "My left ear hurts.", "I have pain in one ear."]],
  ["nose", ["the part you smell with", "Breathe through your nose.", "Keep your mouth closed as you breathe."]],
  ["mouth", ["the opening you eat with", "Open your mouth, please.", "The doctor wants to look inside."]],
  ["tooth", ["a hard part used for biting", "This tooth hurts.", "I need to see a dentist."]],
  ["hand", ["the part at the end of your arm", "Raise your hand.", "Put your hand up."]],
  ["heart", ["the organ that pumps blood", "My heart is beating fast.", "My pulse is quick."]],
  ["stomach", ["the organ that digests food", "My stomach hurts after meals.", "I feel pain after eating."]],
  ["medicine", ["something taken to treat illness", "Take this medicine with food.", "Eat when you take this treatment."]],
  ["doctor", ["a person trained to treat illness", "I need to see a doctor.", "I need medical advice."]],
  ["cough", ["a sudden sound from the throat", "I have a bad cough.", "I keep coughing."]],
  ["headache", ["pain in the head", "She has a headache.", "Her head hurts."]],
  ["allergy", ["a reaction to a particular substance", "I have a peanut allergy.", "Peanuts make me ill."]],
  ["appointment", ["an arranged time to meet", "I have an appointment at noon.", "I'm expected at twelve."]],
  ["ambulance", ["a vehicle for urgent medical care", "Someone called an ambulance.", "Emergency medical help is on the way."]],

  // Outdoors (A2)
  ["sun", ["the star that lights our day", "The sun is out.", "It's sunny now."]],
  ["rain", ["water falling from clouds", "We walked home in the rain.", "It was raining on our way back."]],
  ["snow", ["white flakes of frozen water", "The snow covered the road.", "The road turned white."]],
  ["wind", ["moving air", "The wind is getting stronger.", "The air is moving faster."]],
  ["sea", ["a large area of salt water", "We stayed by the sea.", "Our room was on the coast."]],
  ["mountain", ["a very high area of land", "We climbed the mountain.", "We walked up to the summit."]],
  ["river", ["water flowing across land", "The river runs through town.", "Water flows through the town."]],
  ["lake", ["water surrounded by land", "We swam in the lake.", "We went swimming away from the sea."]],
  ["tree", ["a tall plant with a trunk", "Sit under the tree.", "Rest in the shade of the branches."]],
  ["sky", ["the space above the earth", "The sky is clear.", "There are no clouds."]],
  ["cat", ["a small pet that meows", "Our cat sleeps on the chair.", "Our pet naps on a seat."]],
  ["dog", ["a pet that barks", "My dog loves long walks.", "My pet likes walking far."]],
  ["bird", ["an animal with feathers", "A bird landed on the roof.", "A winged visitor came down on the roof."]],
  ["horse", ["a large animal people ride", "She rides a horse.", "She goes horseback riding."]],
  ["flower", ["the colorful part of a plant", "This flower smells sweet.", "The blossom has a lovely scent."]],
  ["forest", ["land covered with trees", "A path crosses the forest.", "A trail runs through the woods."]],

  // The year (A2)
  ["January", ["the first month", "The course starts in January.", "Classes begin in the first month."]],
  ["February", ["the second month", "February is the shortest month.", "The second month has the fewest days."]],
  ["March", ["the third month", "We moved here in March.", "We arrived in the third month."]],
  ["April", ["the fourth month", "I'm leaving in April.", "I'll leave in the fourth month."]],
  ["May", ["the fifth month", "My birthday is in May.", "I was born in the fifth month."]],
  ["June", ["the sixth month", "School ends in June.", "Classes finish in the sixth month."]],
  ["July", ["the seventh month", "We're visiting in July.", "We'll come in the seventh month."]],
  ["August", ["the eighth month", "The shop closes in August.", "The shop shuts in the eighth month."]],
  ["September", ["the ninth month", "Our lessons begin in September.", "Classes start in the ninth month."]],
  ["October", ["the tenth month", "I met her in October.", "We met in the tenth month."]],
  ["November", ["the eleventh month", "The project ends in November.", "We'll finish in the eleventh month."]],
  ["December", ["the twelfth month", "December ends the year.", "The last month is December."]],
  ["spring", ["the season after winter", "Flowers open in spring.", "Plants bloom after winter."]],
  ["summer", ["the warmest season", "We swim every summer.", "We go swimming in the warm months."]],
  ["winter", ["the coldest season", "We get snow in winter.", "It snows in the cold months."]],
  ["birthday", ["the anniversary of your birth", "When is your birthday?", "What day were you born?"]],

  // Learning (A2)
  ["dictionary", ["a book of word meanings", "Check the dictionary first.", "Look up the word before asking."]],
  ["word", ["a single unit of language", "What does this word mean?", "Can you explain this term?"]],
  ["sentence", ["a complete thought in words", "Read the first sentence aloud.", "Say the opening sentence."]],
  ["page", ["one side of a sheet", "Turn to the next page.", "Keep reading on the following page."]],
  ["university", ["a place to study for a degree", "She studies at a university.", "She's working toward a degree."]],
  ["example", ["a case that shows an idea", "Can you give an example?", "Show me how it works."]],
  ["mistake", ["something done incorrectly", "I made a mistake.", "I got something wrong."]],
  ["explain", ["make something clear", "Please explain the rule.", "Tell me how this rule works."]],
  ["repeat", ["say or do something again", "Could you repeat that?", "Please say that again."]],
  ["question", ["something you ask", "I have a question.", "I want to ask something."]],
  ["answer", ["a reply", "Is that your final answer?", "Is that the reply you want to give?"]],
  ["language", ["a system of words and sounds", "English is my second language.", "I learned another language before English."]],

  // Technology (A2)
  ["internet", ["a worldwide network", "The internet is down.", "We can't get online."]],
  ["charger", ["a device that powers a battery", "Can I borrow your charger?", "I need to charge my phone."]],
  ["password", ["a secret way to sign in", "I forgot my password.", "I don't remember my login code."]],
  ["video call", ["a conversation with live pictures", "Let's have a video call.", "Let's see each other as we talk."]],
  ["voice message", ["a short recording you send", "She left a voice message.", "She recorded something for me to hear."]],
  ["screenshot", ["an image of a display", "Can you send a screenshot?", "Please show me what you see on the screen."]],
  ["email", ["a message sent online", "I sent you an email.", "Check your inbox for my message."]],
  ["screen", ["the display on a device", "My screen is cracked.", "The glass on my device is broken."]],
  ["share", ["let someone else use or see", "Can you share the file?", "Please give me access to the file."]],
  ["send", ["make something go to someone", "Please send me the photo.", "I'd like to receive the picture."]],
  ["delete", ["remove a digital item", "You can delete this message.", "It's safe to remove this text."]],
  ["computer", ["a machine that runs programs", "I left my computer at home.", "I forgot to bring my computer."]],

  // Work (A2)
  ["engineer", ["someone who designs technical systems", "My father is an engineer.", "My dad designs machines."]],
  ["driver", ["someone who controls a vehicle", "Ask the driver where to get off.", "Ask the person driving about your stop."]],
  ["nurse", ["someone who cares for patients", "The nurse checked my temperature.", "A medical worker checked me for a fever."]],
  ["lawyer", ["someone who advises on the law", "Please speak to my lawyer.", "Talk to my legal adviser."]],
  ["dentist", ["someone who treats teeth", "I saw the dentist yesterday.", "I had a dental visit yesterday."]],
  ["pharmacist", ["a professional who supplies medicine", "Ask the pharmacist about this medicine.", "Get advice at the pharmacy."]],
  ["hairdresser", ["someone who cuts and styles hair", "My hairdresser works on Sundays.", "I can get a haircut on Sunday."]],
  ["software developer", ["someone who writes computer programs", "She's a software developer.", "She makes computer programs."]],
  ["shop assistant", ["someone who helps customers in a store", "The shop assistant found my size.", "A store employee helped me find the right fit."]],
  ["worker", ["a person doing a job", "Each worker has a key.", "Every employee has a key."]],
  ["cook", ["someone who prepares food", "The cook made fresh soup.", "The kitchen worker prepared soup."]],
  ["waiter", ["someone who serves food at tables", "The waiter brought the menu.", "Our server gave us the menu."]],

  // Media (B1)
  ["newspaper", ["a publication with current events", "The story was in the newspaper.", "A paper reported the event."]],
  ["magazine", ["a publication with articles and pictures", "I bought a travel magazine.", "I bought something to read about travel."]],
  ["channel", ["a station for broadcasts", "Change the channel, please.", "Let's watch a different station."]],
  ["article", ["a piece of writing in a publication", "I read an article about health.", "I read a piece on health."]],
  ["social media", ["online networks for sharing posts", "I saw your photo on social media.", "I noticed your picture online."]],
  ["podcast", ["a series of audio episodes", "I listen to a podcast on the train.", "I play an audio show while traveling."]],
  ["headline", ["the title of a news story", "The headline caught my eye.", "The title made me want to read more."]],
  ["interview", ["a conversation with prepared questions", "We recorded an interview with the writer.", "We asked the author questions on tape."]],
  ["comment", ["a short remark", "She left a comment on my post.", "She wrote a reply online."]],
  ["television", ["a device for watching broadcasts", "We watched the game on television.", "We saw the match on TV."]],

  // Our environment (B1)
  ["valley", ["low land between hills", "The village lies in a valley.", "Hills surround the village."]],
  ["island", ["land surrounded by water", "We took a boat to the island.", "We traveled by water to get there."]],
  ["waterfall", ["water dropping over a cliff", "We heard the waterfall first.", "We heard falling water before we saw it."]],
  ["climate", ["the usual weather in a region", "The island has a warm climate.", "It's usually warm on the island."]],
  ["pollution", ["harmful substances in the environment", "Air pollution affects our health.", "Dirty air can make us sick."]],
  ["recycling", ["turning waste into usable material", "We put the paper out for recycling.", "The paper can be made into something new."]],
  ["desert", ["a very dry region", "It rarely rains in the desert.", "This dry place gets little rain."]],
  ["environment", ["the natural world around us", "Clean water helps the environment.", "Clean water benefits nature."]],
  ["protect", ["keep safe from harm", "We must protect this forest.", "We need to keep these woods safe."]],
  ["nature", ["plants, animals and the world outdoors", "We spent a day in nature.", "We enjoyed a day outdoors."]],

  // Introductions (A1)
  ["How are you?", ["ask how someone is feeling", "How's it going?"]],
  ["What's your name?", ["ask someone to introduce themselves", "May I have your name?"]],
  ["Nice to meet you.", ["greet someone for the first time", "It's a pleasure to meet you."]],
  ["Where are you from?", ["ask about someone's place of origin", "Where do you come from?"]],
  ["Where do you live?", ["ask about someone's home", "Where are you based?"]],
  ["What do you do?", ["ask about someone's job", "What do you do for a living?"]],
  ["How was your day?", ["ask how the day went", "How did your day go?"]],
  ["I'm fine.", ["say that you are well", "I'm doing well, thank you."]],
  ["How old are you?", ["ask someone's age", ""]],
  ["Do you have any brothers or sisters?", ["ask about siblings", "Do you have any siblings?"]],

  // At a café (A1)
  ["Could I have the menu?", ["ask for a list of dishes", "Can I see the menu?"]],
  ["What do you recommend?", ["ask for a suggestion", "What's good here?"]],
  ["I'm vegetarian.", ["say that you do not eat meat", "I don't eat meat or fish."]],
  ["Can we pay separately?", ["ask to split the bill", "Could we have separate checks?"]],
  ["Is service included?", ["ask whether the service charge is covered", ""]],
  ["A table for two, please.", ["ask for seats for two people", "Could we have a table for two?"]],
  ["The bill, please.", ["ask how much you owe for a meal", "Could we get the check?"]],
  ["Can I pay by card?", ["ask whether cards are accepted", "Do you take cards?"]],

  // Asking for help (A1)
  ["What does this mean?", ["ask for a definition", "What's the meaning of this?"]],
  ["Could you repeat that?", ["ask to hear something again", "Can you say that again?"]],
  ["Could you write it down?", ["ask for a written copy", "Can you put that in writing?"]],
  ["How do you spell it?", ["ask which letters to use", "Could you spell that for me?"]],
  ["How do you pronounce this?", ["ask how a word sounds", "How do you say this word?"]],
  ["I don't understand.", ["say that the meaning is unclear", "I'm not sure I follow."]],
  ["Do you speak English?", ["ask whether someone knows English", "Can we talk in English?"]],
  ["Could you help me?", ["ask for assistance", "Can you give me a hand?"]],

  // On the move (A2)
  ["Where can I buy a ticket?", ["ask where tickets are sold", "Where could I get a ticket?"]],
  ["Is it far from here?", ["ask about the distance", "Is it a long way?"]],
  ["Where is the nearest pharmacy?", ["ask for the closest medicine shop", "Is there a pharmacy nearby?"]],
  ["What time is it?", ["ask for the current time", "Do you have the time?"]],
  ["Is this seat free?", ["ask if a seat is available", "Can I sit here?"]],
  ["Could I have a window seat?", ["ask to sit next to a window", "Can I sit by the window?"]],
  ["Where do I check in?", ["ask where to register on arrival", "Where's the check-in desk?"]],
  ["Is breakfast included?", ["ask if the price covers breakfast", "Does that include breakfast?"]],

  // Shopping (A2)
  ["How much is this?", ["ask the price", "How much does this cost?"]],
  ["Can I try this on?", ["ask to check the fit", "Could I try this on, please?"]],
  ["I'll take this.", ["agree to buy something", "I'd like to buy this, please."]],
  ["That's too expensive.", ["say the price is too high", "It's a bit over my budget."]],
  ["I'd like to return this.", ["ask to give a purchase back", "Can I bring this back?"]],
  ["I'd like my money back.", ["ask for a refund", "Could I have a refund?"]],
  ["Is there a student discount?", ["ask about a lower price for students", "Do students pay less?"]],
  ["Keep the change.", ["give the extra money as a tip", "You can keep the rest."]],

  // Urgent needs (A2)
  ["I need a doctor.", ["ask for medical care", "Could you get a doctor?"]],
  ["I don't feel well.", ["say that you feel sick", "I'm feeling under the weather."]],
  ["It hurts here.", ["point to a painful spot", "This is where it hurts."]],
  ["I have a fever.", ["say your temperature is high", "I'm running a fever."]],
  ["I have a sore throat.", ["say swallowing is painful", "My throat hurts."]],
  ["Call an ambulance!", ["ask someone to get urgent medical help", "Please call an ambulance now!"]],
  ["I've lost my passport.", ["say your travel document is missing", "I can't find my passport."]],
  ["Call the police!", ["ask someone to contact law enforcement", "Please get the police!"]],

  // Working together (B1)
  ["Are you free this evening?", ["ask about plans for tonight", "Got plans tonight?"]],
  ["Where shall we meet?", ["choose a meeting place", "Where should we meet?"]],
  ["When are you available?", ["ask what time works", "When are you free?"]],
  ["When's the deadline?", ["ask when work is due", "When is it due?"]],
  ["I'll send it to you today.", ["promise delivery before tomorrow", "You'll have it today."]],
  ["I'm working from home today.", ["say you're doing your job remotely today", ""]],
  ["How long will it take?", ["ask about the duration", "How much time will it take?"]],
  ["Does that suit you?", ["check whether a plan is convenient", "Does that work for you?"]],

  // Opinions (B1)
  ["What do you think?", ["ask for an opinion", "What's your view on this?"]],
  ["I agree with you.", ["share the same opinion", "I'm with you on that."]],
  ["What do you mean?", ["ask for clarification", "Could you explain what you mean?"]],
  ["That makes sense.", ["say something seems logical", "I can see your point."]],
  ["I think so too.", ["express the same thought", "That's what I thought too."]],
  ["It depends.", ["say the answer changes with the situation", "It depends on the circumstances."]],
  ["I can't believe it!", ["show surprise", "That's hard to believe!"]],
  ["I'm proud of you.", ["express pride in someone's effort", "You've made me proud."]],

  // Everyday speech (A2)
  ["What's new?", ["ask a friend for news", "How have you been?"]],
  ["Just a sec!", ["ask someone to wait briefly", "One moment, please."]],
  ["Take care!", ["a friendly wish when leaving", "Take good care of yourself."]],
  ["Long time no see!", ["greet someone after a long time", "It's been a while since we met."]],
  ["Of course.", ["say yes with confidence", "Certainly."]],
  ["You're welcome.", ["reply to someone who thanked you", "It was my pleasure."]],
  ["Let's keep in touch.", ["suggest staying in contact", "I hope we'll stay in touch."]],
  ["Have a good trip!", ["wish someone a pleasant journey", "I hope you enjoy your trip."]],
  ["Where is the toilet?", ["ask where to find a restroom", "Where's the bathroom?"]],
  ["I need help.", ["ask for immediate assistance", "Please help me."]],
  ["Slower, please.", ["ask someone to slow down", "Could you speak more slowly?"]],
  ["I'm lost.", ["say you cannot find your way", "I can't find my way."]],
]);

const variants = new Map([
  ['neighbor', ['neighbour']], ['okay', ['OK']], ['goodbye', ['good-bye']],
  ['email', ['e-mail']], ['television', ['TV']],
  ["I can't believe it!", ['I cannot believe it!', 'I can not believe it!']],
]);
const contractions = [
  ["I'm", 'I am'], ["I'd", 'I would'], ["I've", 'I have'], ["I'll", 'I will'],
  ["What's", 'What is'], ["When's", 'When is'], ["That's", 'That is'],
  ["You're", 'You are'], ["Let's", 'Let us'], ["don't", 'do not'],
];

function alternateForms(tr) {
  const full = contractions.reduce((text, [short, long]) => text.replace(short, long), tr);
  return full !== tr ? [full] : variants.get(tr);
}

const numbers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 1000, 1000000];
const casual = new Set(['hi', 'thanks', 'see you', "I'm fine.", "What's your name?", 'How was your day?']);
const polite = /^(?:Could |May |I'd |The bill|A table|Excuse|Is there |thank you|please)/;

export const categories = topics.map(({ targets, ...topic }) => topic);
export const vocab = topics.flatMap(({ id: cat, targets, level, group }) => targets.map((tr, index) => {
  const [en, example, meaning] = entries.get(tr);
  const id = tr.toLowerCase().replaceAll("'", '').replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  const word = { id, tr, cat, en, level };
  if (cat === 'numbers') word.n = numbers[index];
  const alt = alternateForms(tr);
  if (alt) word.alt = alt;
  if (group === 'talk' && /^(Where is|I need|Slower|I'm lost)/.test(tr)) word.reg = 'neutral';
  else if (group === 'talk' || casual.has(tr)) word.reg = 'casual';
  else if (polite.test(tr)) word.reg = 'polite';
  if (group === 'words') word.ex = [example, meaning];
  else if (example) {
    word.pair = { tr: example, reg: word.reg === 'casual' ? 'polite' : 'casual' };
  }
  return word;
}));
