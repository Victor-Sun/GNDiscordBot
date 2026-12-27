const { SlashCommandBuilder } = require('discord.js');
const { describeTrack } = require('../helpers/musicPanel');
const { getControlError, getQueue } = require('../helpers/musicQueue');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('skip')
        .setDescription('Skip the song that is playing'),
    async execute(interaction) {
        const error = getControlError(interaction);
        if (error) {
            return interaction.reply({ content: error, ephemeral: true });
        }

        const skipped = getQueue(interaction.guildId).skip();
        return interaction.reply({ content: `Skipped ${describeTrack(skipped)}`, allowedMentions: { parse: [] } });
    },
};
