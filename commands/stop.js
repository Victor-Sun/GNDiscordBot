const { SlashCommandBuilder } = require('discord.js');
const { getQueue, getQueueChannelId } = require('../helpers/musicQueue');
const { messages } = require('../strings');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('stop')
        .setDescription('Stop the music, clear the queue and leave the voice channel'),
    async execute(interaction) {
        const queue = getQueue(interaction.guildId);
        if (!queue) {
            return interaction.reply({ content: messages.nothingPlaying, ephemeral: true });
        }
        if (interaction.member.voice.channelId !== getQueueChannelId(queue)) {
            return interaction.reply({ content: messages.joinMusicChannel, ephemeral: true });
        }

        queue.stop();
        return interaction.reply('Stopped the music.');
    },
};
