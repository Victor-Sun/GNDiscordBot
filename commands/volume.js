const { SlashCommandBuilder } = require('discord.js');
const { getControlError, getQueue } = require('../helpers/musicQueue');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('volume')
        .setDescription('Change the volume of the music for everyone')
        .addIntegerOption(option => option
            .setName('percent')
            .setDescription('Volume from 0 to 100')
            .setMinValue(0)
            .setMaxValue(100)
            .setRequired(true)
        ),
    async execute(interaction) {
        const error = getControlError(interaction);
        if (error) {
            return interaction.reply({ content: error, ephemeral: true });
        }

        const percent = interaction.options.getInteger('percent');
        getQueue(interaction.guildId).setVolume(percent);
        return interaction.reply(`Volume set to ${percent}%.`);
    },
};
