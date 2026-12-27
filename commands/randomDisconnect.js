const { SlashCommandBuilder } = require('discord.js');
const disconnectRandom = require('../helpers/disconnectRandom');
const { messages, commandName } = require('../strings');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('randomdc')
        .setDescription('Disconnect one random person in your voice channel, possibly you'),
    async execute(interaction) {
        const channelId = interaction.member?.voice?.channelId;
        if (!channelId) {
            return interaction.reply({ content: messages.joinVoiceFirst, ephemeral: true });
        }

        return disconnectRandom(interaction, {
            settingName: commandName.randomDisconnect,
            channelId,
        });
    },
};
