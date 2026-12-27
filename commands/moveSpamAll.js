const { SlashCommandBuilder, ChannelType } = require('discord.js');
const BotSettings = require("../models/BotSettings");
// const BotPermissions = require('../models/BotPermissions')
const { messages, commandName } = require("../strings");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("spammoveall")
    .setDescription("Spam move all users")
    .addIntegerOption((amount) =>
      amount
        .setName("amount")
        .setDescription("Amount of times to spam move")
        .setRequired(true)
    ),
  async execute(interaction) {
    const textChannel = interaction.channel;

    // BotSettings gate
    let moveSpamEnabled = await BotSettings.findOne({
      name: commandName.moveSpamAll,
    });
    if (!moveSpamEnabled) {
      await BotSettings.insertMany({
        name: commandName.moveSpamAll,
        value: true,
      });
      moveSpamEnabled = await BotSettings.findOne({
        name: commandName.moveSpamAll,
      });
    }

    if (!moveSpamEnabled.value) {
      return textChannel.send(messages.commandDisabled);
    }
    const channels = await interaction.member.guild.channels.fetch();
    const channelIds = [];
    for (const channel of channels.values()) {
      if (channel.type === ChannelType.GuildVoice) {
        channelIds.push(channel.id);
      }
    }

    // With nowhere else to move users, the move loop below would never finish and would freeze the bot
    if (channelIds.length < 2) {
      return textChannel.send(messages.needTwoVoiceChannels);
    }

    const connectedUserIds = [];
    for (const ch of channels) {
      if (ch[1].type === ChannelType.GuildVoice) {
        ch[1].members.map((memberList) => {
          if (memberList.user) {
            connectedUserIds.push(memberList.user.id);
          }
        });
      }
    }

    connectedUserIds.forEach(async (victimId) => {
      let moveAmount = interaction.options.getInteger("amount");

      if (moveAmount > 5) {
        moveAmount = 5;
      }

      if (interaction.guild.members.cache.get(victimId).voice.channel) {
        let moveCount = 0;
        while (moveCount < moveAmount) {
          if (interaction) {
            if (interaction.guild.members.cache.get(victimId).voice.channel) {
              const randomChannel = Math.floor(
                Math.random() * channelIds.length
              );
              if (
                channelIds[randomChannel] !==
                interaction.guild.members.cache.get(victimId).voice.channelId
              ) {
                try {
                  await interaction.guild.members.cache
                    .get(victimId)
                    .voice.setChannel(channelIds[randomChannel]);
                } catch (err) {
                  // e.g. missing permissions, or the user left mid-move
                  console.error(`Failed to move ${victimId}:`, err);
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
      }
    });
    textChannel.send(messages.everyoneGivenAids);
  },
};
