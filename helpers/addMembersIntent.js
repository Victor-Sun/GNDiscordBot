const { ApplicationFlagsBitField, GatewayIntentBits, IntentsBitField, Routes } = require('discord.js');

// Rank tags need the Server Members Intent. Discord refuses the login if the bot asks for it
// while it's off in the Developer Portal, so only ask for it when it's on.
async function addMembersIntent(client, token) {
    try {
        client.rest.setToken(token);
        const { flags } = await client.rest.get(Routes.currentApplication());
        const { GatewayGuildMembers, GatewayGuildMembersLimited } = ApplicationFlagsBitField.Flags;
        if (new ApplicationFlagsBitField(flags).any([GatewayGuildMembers, GatewayGuildMembersLimited])) {
            client.options.intents = new IntentsBitField(client.options.intents).add(GatewayIntentBits.GuildMembers).freeze();
        } else {
            console.warn('Rank tags are off: turn on "Server Members Intent" for the bot in the Discord Developer Portal and restart it.');
        }
    } catch (err) {
        console.error('Rank tags are off: could not check if the Server Members Intent is on:', err);
    }
}

module.exports = addMembersIntent;
