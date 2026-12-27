const { AttachmentBuilder } = require('discord.js');
const BotSettings = require('../models/BotSettings');
const { messages } = require('../strings');

// Returns the wheel as message attachments, or none if it couldn't be drawn
function wheelFiles(candidates, victim) {
    try {
        // Loaded here so that a broken image package can't stop the bot from starting
        const drawRouletteWheel = require('./rouletteWheel');
        const names = candidates.map(state => state.member?.displayName ?? 'Unknown');
        const image = drawRouletteWheel(names, candidates.indexOf(victim));
        return [new AttachmentBuilder(image, { name: 'roulette.png' })];
    } catch (err) {
        console.error('Failed to draw the roulette wheel:', err);
        return [];
    }
}

// Disconnects one random person and replies with who it was and a roulette wheel.
// `channelId` limits the pick to one voice channel; leave it out for the whole server.
async function disconnectRandom(interaction, { settingName, channelId }) {
    const setting = await BotSettings.findOne({ name: settingName });
    if (setting && !setting.value) {
        return interaction.reply({ content: messages.commandDisabled, ephemeral: true });
    }

    const voiceStates = interaction.guild?.voiceStates.cache;
    const candidates = [...(voiceStates?.values() ?? [])].filter(state =>
        state.channelId
        && (!channelId || state.channelId === channelId)
        && !state.member?.user.bot
    );

    if (candidates.length === 0) {
        return interaction.reply({
            content: channelId
                ? `Nobody is connected to <#${channelId}>.`
                : 'Nobody is connected to a voice channel.',
            ephemeral: true,
        });
    }

    const victim = candidates[Math.floor(Math.random() * candidates.length)];

    await interaction.deferReply();

    try {
        await victim.disconnect();
    } catch (err) {
        // e.g. the bot is missing the Move Members permission
        console.error(`Failed to disconnect ${victim.id}:`, err);
        return interaction.editReply(`Tried to disconnect <@${victim.id}>, but it didn't work.`);
    }

    const content = victim.id === interaction.user.id
        ? `<@${victim.id}> spun the wheel and disconnected themselves.`
        : `The wheel picked <@${victim.id}>. Bye!`;
    return interaction.editReply({ content, files: wheelFiles(candidates, victim) });
}

module.exports = disconnectRandom;
