const { SlashCommandBuilder } = require('discord.js');
const BotSettings = require('../models/BotSettings');
const { createCooldown } = require('../helpers/cooldown');
const { messages, commandName } = require('../strings');

// Shared by the whole server, so a group can't take turns emptying a channel
const startCooldown = createCooldown(30 * 1000);

module.exports = {
    data: new SlashCommandBuilder()
        .setName('randomdc')
        .setDescription('Disconnect one random person in your voice channel, possibly you'),
    async execute(interaction) {
        const setting = await BotSettings.findOne({ name: commandName.randomDisconnect });
        if (setting && !setting.value) {
            return interaction.reply({ content: messages.commandDisabled, ephemeral: true });
        }

        const channel = interaction.member?.voice?.channel;
        if (!channel) {
            return interaction.reply({ content: messages.joinVoiceFirst, ephemeral: true });
        }

        const secondsLeft = startCooldown(interaction.guildId);
        if (secondsLeft) {
            return interaction.reply({
                content: `Someone just got disconnected. Try again in ${secondsLeft}s.`,
                ephemeral: true,
            });
        }

        // The caller is always in here, so there is always someone to pick
        const candidates = [...interaction.guild.voiceStates.cache
            .filter(state => state.channelId === channel.id && !state.member?.user.bot)
            .values()];
        const victim = candidates[Math.floor(Math.random() * candidates.length)];

        await interaction.deferReply();

        try {
            await victim.disconnect();
        } catch (err) {
            // e.g. the bot is missing the Move Members permission
            console.error(`Failed to disconnect ${victim.id}:`, err);
            return interaction.editReply(`Tried to disconnect <@${victim.id}>, but it didn't work.`);
        }

        if (victim.id === interaction.user.id) {
            return interaction.editReply(`<@${victim.id}> spun the wheel and disconnected themselves.`);
        }
        return interaction.editReply(`The wheel picked <@${victim.id}>. Bye!`);
    },
};
