const { setTimeout: sleep } = require('timers/promises');
const { AttachmentBuilder } = require('discord.js');
const BotSettings = require('../models/BotSettings');
const { spinRouletteWheel, SPIN_MS } = require('./rouletteWheel');
const { messages } = require('../strings');

// Extra time for the GIF to load before the result is revealed
const LOAD_MS = 1000;

// Posts a wheel that lands on the victim and waits for it to stop
async function showWheel(interaction, candidates, victim) {
    try {
        const names = candidates.map(state => state.member?.displayName ?? 'Unknown');
        const gif = await spinRouletteWheel(names, candidates.indexOf(victim));
        await interaction.editReply({
            content: 'Spinning the wheel...',
            files: [new AttachmentBuilder(gif, { name: 'roulette.gif' })],
        });
    } catch (err) {
        // The disconnect still works without the wheel
        console.error('Failed to show the roulette wheel:', err);
        return;
    }
    await sleep(SPIN_MS + LOAD_MS);
}

// Spins a roulette wheel, disconnects the person it lands on and says who it was.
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
    await showWheel(interaction, candidates, victim);

    if (!victim.channelId) {
        return interaction.editReply(`The wheel picked <@${victim.id}>, but they already left.`);
    }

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
}

module.exports = disconnectRandom;
