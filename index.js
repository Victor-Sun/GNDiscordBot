const fs = require('fs');
const { Client, GatewayIntentBits, Collection } = require('discord.js');
const config = require('./config.js');
const addMembersIntent = require('./helpers/addMembersIntent');
const ensureBotSettings = require('./helpers/ensureBotSettings');
const logMoveRateLimits = require('./helpers/logMoveRateLimits');
const { trackMoveRateLimits } = require('./helpers/movePacing');
const { keepCookiesFresh } = require('./helpers/youtubeCookies');
const { getYtDlp } = require('./helpers/ytDlp');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.MessageContent,
    ],
});

logMoveRateLimits(client);
trackMoveRateLimits(client);

require('./config/Database');

(async () => {
    try {
        await ensureBotSettings();
        console.log('Default BotSettings verified.');
    } catch (err) {
        console.error('Failed to ensure default BotSettings on startup:', err);
    }
})();

// Download yt-dlp now, so the first /play doesn't have to wait for it
getYtDlp().catch(err => console.error('Failed to set up music playback:', err));
keepCookiesFresh();

const commandFiles = fs.readdirSync('./commands').filter(file => file.endsWith('.js'));
const commands = [];

client.commands = new Collection();

for (const file of commandFiles) {
    const command = require(`./commands/${file}`);
    commands.push(command.data.toJSON());
    client.commands.set(command.data.name, command);
}

const eventFiles = fs.readdirSync('./events').filter(file => file.endsWith('.js'));

for (const file of eventFiles) {
    const event = require(`./events/${file}`);

    if (event.once) {
        client.once(event.name, (...args) => event.execute(...args, commands));
    } else {
        client.on(event.name, (...args) => event.execute(...args, commands));
    }
}

addMembersIntent(client, config.TOKEN).then(() => client.login(config.TOKEN));
