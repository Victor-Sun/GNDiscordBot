const { SlashCommandBuilder, ChannelType } = require('discord.js');
const BotSettings = require('../models/BotSettings');
const { messages, commandName } = require('../strings');

module.exports = {
	data: new SlashCommandBuilder()
        .setName('spammovechannel')
        .setDescription('Spam move all users in a specific voice channel')
        .addChannelOption(option => option
            .setName('channel')
            .setDescription('Voice channel whose members will be spam moved')
            .addChannelTypes(ChannelType.GuildVoice)
            .setRequired(true)
        )
        .addIntegerOption(amount => amount
            .setName('amount')
            .setDescription('Amount of times to spam move each user')
            .setRequired(true)
        ),
	async execute(interaction) {
        const textChannel = interaction.channel;

        // BotSettings gate
        let moveSpamChannelSetting = await BotSettings.findOne({ name: commandName.moveSpamChannel });
        if (!moveSpamChannelSetting) {
            await BotSettings.insertMany({ name: commandName.moveSpamChannel, value: true });
            moveSpamChannelSetting = await BotSettings.findOne({ name: commandName.moveSpamChannel });
        }

        if (!moveSpamChannelSetting.value) {
            return textChannel.send(messages.commandDisabled);
        }

        const targetChannel = interaction.options.getChannel('channel');

        if (!targetChannel || targetChannel.type !== ChannelType.GuildVoice) {
            return textChannel.send('Please select a voice channel.');
        }

        // Fetch all guild channels so we can pick random voice channels to move to
        const channels = await interaction.member.guild.channels.fetch();

        const channelIds = [];
        for (const channel of channels.values()) {
            if (channel.type === ChannelType.GuildVoice) {
                channelIds.push(channel.id);
            }
        }

        // With nowhere else to move users, the move loop below would never finish and would freeze the bot
        if (channelIds.length < 2) {
            return textChannel.send('There needs to be at least two voice channels to spam move users.');
        }

        // Collect users connected to the specified voice channel only
        const connectedUserIds = [];
        targetChannel.members.forEach(member => {
            if (member.user) {
                connectedUserIds.push(member.user.id);
            }
        });

        if (connectedUserIds.length === 0) {
            return textChannel.send(`No users connected to <#${targetChannel.id}>.`);
        }

        connectedUserIds.forEach(async victimId => {
            let moveAmount = interaction.options.getInteger('amount');

            // Hard cap to avoid excessive moves
            if (moveAmount > 5) {
                moveAmount = 5;
            }

            if (interaction.guild.members.cache.get(victimId).voice.channel) {
                let moveCount = 0;
                while (moveCount < moveAmount) {
                    if (interaction) {
                        const member = interaction.guild.members.cache.get(victimId);
                        if (member && member.voice && member.voice.channel) {
                            const randomChannelIndex = Math.floor(Math.random() * channelIds.length);
                            const randomChannelId = channelIds[randomChannelIndex];

                            if (randomChannelId !== member.voice.channelId) {
                                try {
                                    await member.voice.setChannel(randomChannelId);
                                } catch (err) {
                                    // e.g. missing permissions, or the user left mid-move
                                    console.error(`Failed to move ${member.user?.tag || victimId}:`, err);
                                    break;
                                }
                                moveCount++;
                            }
                        } else {
                            break;
                        }
                    } else {
                        break;
                    }
                }
            } else {
                textChannel.send(`There are no users in the channel <#${targetChannel.id}> dummy.囧`);
            }
        });
        textChannel.send(`All users in <#${targetChannel.id}> have been given aids. ඞ`);
    }
};
