const { SlashCommandBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');
const BotSettings = require('../models/BotSettings');
const { describeTrack } = require('../helpers/musicPanel');
const { getQueue, getQueueChannelId, playTrack } = require('../helpers/musicQueue');
const { startLoadingBar } = require('../helpers/loadingBar');
const { MusicError, findTrack } = require('../helpers/ytDlp');
const { messages, commandName } = require('../strings');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('play')
        .setDescription('Play a song from YouTube in your voice channel, or add it to the queue')
        .addStringOption(option => option
            .setName('song')
            .setDescription('YouTube link, or words to search for')
            .setMaxLength(300)
            .setRequired(true)
        ),
    async execute(interaction) {
        const setting = await BotSettings.findOne({ name: commandName.play });
        if (setting && !setting.value) {
            return interaction.reply({ content: messages.commandDisabled, ephemeral: true });
        }

        const channel = interaction.member?.voice?.channel;
        if (!channel) {
            return interaction.reply({ content: messages.joinVoiceFirst, ephemeral: true });
        }
        if (channel.type !== ChannelType.GuildVoice) {
            return interaction.reply({ content: 'Music only works in normal voice channels.', ephemeral: true });
        }

        const permissions = channel.permissionsFor(interaction.guild.members.me);
        if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
            return interaction.reply({ content: `I need permission to connect and speak in <#${channel.id}>.`, ephemeral: true });
        }

        const queue = getQueue(interaction.guildId);
        if (queue && getQueueChannelId(queue) !== channel.id) {
            return interaction.reply({ content: `Already playing music in <#${getQueueChannelId(queue)}>.`, ephemeral: true });
        }

        await interaction.deferReply();
        const loadingBar = startLoadingBar(interaction);

        try {
            const track = await findTrack(interaction.options.getString('song'));
            track.requestedBy = interaction.user.id;
            loadingBar.setStep('load');
            const result = await playTrack(channel, interaction.channel, track);
            await loadingBar.stop();
            const text = { playing: 'Playing', queued: 'Added to the queue:', failed: 'Didn\'t get to play' }[result];
            return await interaction.editReply({
                content: `${text} ${describeTrack(track)}`,
                allowedMentions: { parse: [] },
            });
        } catch (err) {
            await loadingBar.stop();
            if (!(err instanceof MusicError)) throw err;
            return interaction.editReply({ content: err.message, allowedMentions: { parse: [] } });
        }
    },
};
