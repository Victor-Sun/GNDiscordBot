const { SlashCommandBuilder } = require('discord.js');
const { getControlError, getQueue } = require('../helpers/musicQueue');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('stop')
        .setDescription('Stop the music, clear the queue and leave the voice channel'),
    async execute(interaction) {
        const error = getControlError(interaction);
        if (error) {
            return interaction.reply({ content: error, ephemeral: true });
        }

        getQueue(interaction.guildId).stop();
        return interaction.reply('Stopped the music.');
    },
};
