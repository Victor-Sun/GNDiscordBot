const { SlashCommandBuilder, ChannelType } = require('discord.js');
const BotSettings = require('../models/BotSettings');
const { waitForNextMove } = require('../helpers/movePacing');
const { messages, commandName } = require('../strings');

const MAX_MOVES = 10;

module.exports = {
	data: new SlashCommandBuilder()
        .setName('spammovepaced')
        .setDescription('Spam move user at a steady pace instead of in a burst')
        .addUserOption(option => option
            .setName('user')
            .setDescription('Name of the user to spam move')
            .setRequired(true)
        )
        .addIntegerOption(amount => amount
            .setName('amount')
            .setDescription(`Amount of times to spam move the user (max ${MAX_MOVES})`)
            .setMinValue(1)
            .setMaxValue(MAX_MOVES)
            .setRequired(true)
        ),
	async execute(interaction) {
        // The moves take longer than the 3 seconds Discord allows for a first reply
        await interaction.deferReply();

        // BotSettings gate
        let moveSpamPacedSetting = await BotSettings.findOne({ name: commandName.moveSpamPaced });
        if (!moveSpamPacedSetting) {
            await BotSettings.insertMany({ name: commandName.moveSpamPaced, value: true });
            moveSpamPacedSetting = await BotSettings.findOne({ name: commandName.moveSpamPaced });
        }

        if (!moveSpamPacedSetting.value) {
            return interaction.editReply(messages.commandDisabled);
        }

        const victim = interaction.options.getUser('user');
        const member = interaction.options.getMember('user');
        const moveAmount = interaction.options.getInteger('amount');

        if (!member?.voice.channelId) {
            return interaction.editReply(`${victim} is not connected to a voice channel.`);
        }

        const channels = await interaction.guild.channels.fetch();
        const channelIds = channels
            .filter(channel => channel?.type === ChannelType.GuildVoice)
            .map(channel => channel.id);

        if (channelIds.length < 2) {
            return interaction.editReply(messages.needTwoVoiceChannels);
        }

        let moveCount = 0;
        while (moveCount < moveAmount) {
            if (moveCount > 0) {
                await waitForNextMove(interaction.guildId);
            }

            // The user may have left voice during the wait
            const currentChannelId = member.voice.channelId;
            if (!currentChannelId) break;

            const otherChannelIds = channelIds.filter(id => id !== currentChannelId);
            const randomChannelId = otherChannelIds[Math.floor(Math.random() * otherChannelIds.length)];

            try {
                await member.voice.setChannel(randomChannelId);
            } catch (err) {
                // e.g. missing permissions, or the user left mid-move
                console.error(`Failed to move ${victim.tag}:`, err);
                break;
            }
            moveCount++;
        }

        if (moveCount < moveAmount) {
            return interaction.editReply(`Stopped after moving ${victim} ${moveCount} of ${moveAmount} times.`);
        }
        return interaction.editReply(`${victim} has been given aids.`);
    }
};
