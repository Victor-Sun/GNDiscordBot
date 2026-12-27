const BotSettings = require('../models/BotSettings');
const { messages } = require('../strings');

// Disconnects one random person and replies with who it was.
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

    if (victim.id === interaction.user.id) {
        return interaction.editReply(`<@${victim.id}> spun the wheel and disconnected themselves.`);
    }
    return interaction.editReply(`The wheel picked <@${victim.id}>. Bye!`);
}

module.exports = disconnectRandom;
