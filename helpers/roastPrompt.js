// Left to itself, the model writes nearly the same gaming joke every time, so the bot
// picks the style and topic of each roast and shows the model what it already wrote.
const STYLES = [
    'a one-star review of them',
    'a nature documentary narrator observing them in the wild',
    'a breaking news headline and one line of the story',
    'a disappointed parent talking about them to a neighbor',
    'a fake dictionary entry for their name',
    'a short, brutal haiku',
    'a museum plaque describing them as an exhibit',
    'a warning label printed on their side',
    'a horoscope written only for them',
    'a sports commentator describing them doing something ordinary',
    'a backhanded compliment that gets worse as it goes on',
    'a doctor gently delivering bad news about their personality',
    'an eye-rolling story about one specific, absurd thing they supposedly did',
    'a single short sentence, as dry and blunt as possible',
    'a police report of an extremely minor incident',
    'an awards show host presenting them with a humiliating award',
];

const TOPICS = [
    'their cooking',
    'their texting habits',
    'their dating life',
    'their dance moves',
    'their fashion sense',
    'how they spend money',
    'their driving',
    'their excuses for being late',
    'their sleep schedule',
    'their singing in the car',
    'their attempts at small talk',
    'their gym membership',
    'the state of their bedroom',
    'their taste in movies and music',
    'how they act at parties',
    'how they handle minor inconveniences',
    'their houseplants',
    'their search history',
    'their group project contributions',
    'their gaming skills',
    'their microphone and what can be heard in the background',
    'the name they go by',
];

const INSTRUCTIONS = [
    'You write roasts for a Discord server of friends who enjoy roasting each other.',
    'Write one funny, savage but playful roast of the named person, in at most three sentences.',
    'Follow the requested style closely and stick to the requested topic.',
    'Be specific and surprising. Prefer one vivid, concrete image over a list of insults.',
    'Do not start with the person\'s name, because the message already mentions them.',
    'Do not use "the confidence of X and the skill of Y" or any similar comparison.',
    'Do not mention bosses, NPCs, tutorials, Wi-Fi or autocorrect unless the topic or details call for it.',
    'If recent roasts are listed, share no jokes, imagery, openings or sentence structure with them.',
    'Never joke about race, ethnicity, religion, gender, sexuality, disability, or self-harm.',
    'Reply with only the roast.',
].join(' ');

const RECENT_LIMIT = 10;
const recentRoasts = new Map();

// Returns a function that goes through all the items in random order before repeating any
function createShuffler(items) {
    let remaining = [];

    return function next() {
        if (remaining.length === 0) remaining = [...items];
        const index = Math.floor(Math.random() * remaining.length);
        return remaining.splice(index, 1)[0];
    };
}

const nextStyle = createShuffler(STYLES);
const nextTopic = createShuffler(TOPICS);

// `about` replaces the random topic. `serverId` decides which recent roasts to avoid.
function buildRoastPrompt({ name, about, serverId }) {
    const lines = [
        `Name: ${name}`,
        `Style: ${nextStyle()}`,
        `Topic: ${about ?? nextTopic()}`,
    ];

    const recent = recentRoasts.get(serverId) ?? [];
    if (recent.length > 0) {
        lines.push('', 'Recent roasts:', ...recent.map(roast => `- ${roast.replace(/\s+/g, ' ')}`));
    }

    return { instructions: INSTRUCTIONS, input: lines.join('\n') };
}

// Kept in memory only, so the list starts empty after a restart
function rememberRoast(serverId, roast) {
    const recent = recentRoasts.get(serverId) ?? [];
    recentRoasts.set(serverId, [...recent, roast].slice(-RECENT_LIMIT));
}

module.exports = { buildRoastPrompt, rememberRoast };
