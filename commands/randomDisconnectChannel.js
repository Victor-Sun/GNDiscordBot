const { SlashCommandBuilder, ChannelType } = require('discord.js');
const disconnectRandom = require('../helpers/disconnectRandom');
const { commandName } = require('../strings');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('randomdcchannel')
        .setDescription('Disconnect one random person in a specific voice channel')
        .addChannelOption(option => option
            .setName('channel')
            .setDescription('Voice channel to pick someone from')
            .addChannelTypes(ChannelType.GuildVoice)
            .setRequired(true)
        ),
    async execute(interaction) {
        return disconnectRandom(interaction, {
            settingName: commandName.randomDisconnectChannel,
            channelId: interaction.options.getChannel('channel').id,
        });
    },
};
