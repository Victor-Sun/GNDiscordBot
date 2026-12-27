const { SlashCommandBuilder } = require('discord.js');
const { describeTrack, getQueue, getQueueChannelId } = require('../helpers/musicQueue');
const { messages } = require('../strings');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('skip')
        .setDescription('Skip the song that is playing'),
    async execute(interaction) {
        const queue = getQueue(interaction.guildId);
        if (!queue) {
            return interaction.reply({ content: messages.nothingPlaying, ephemeral: true });
        }
        if (interaction.member.voice.channelId !== getQueueChannelId(queue)) {
            return interaction.reply({ content: messages.joinMusicChannel, ephemeral: true });
        }

        const skipped = queue.skip();
        return interaction.reply({ content: `Skipped ${describeTrack(skipped)}`, allowedMentions: { parse: [] } });
    },
};
