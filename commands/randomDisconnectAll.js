const { SlashCommandBuilder } = require('discord.js');
const disconnectRandom = require('../helpers/disconnectRandom');
const { commandName } = require('../strings');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('randomdcall')
        .setDescription('Disconnect one random person from any voice channel on this server'),
    async execute(interaction) {
        return disconnectRandom(interaction, { settingName: commandName.randomDisconnectAll });
    },
};
