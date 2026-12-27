const { getControlError, getQueue } = require('../helpers/musicQueue');
const { buttonIds, describeTrack } = require('../helpers/musicPanel');

const VOLUME_STEP = 10;

// Handles the buttons on the "Now playing" message
async function handleButton(interaction) {
    const error = getControlError(interaction);
    if (error) {
        return interaction.reply({ content: error, ephemeral: true });
    }

    const queue = getQueue(interaction.guildId);
    // Keeps two people pressing Skip at once from skipping two songs
    if (!queue.isCurrentPanel(interaction.message.id)) {
        return interaction.reply({ content: 'That song is already over.', ephemeral: true });
    }

    switch (interaction.customId) {
        case buttonIds.pause:
            if (!queue.togglePause()) {
                return interaction.reply({ content: 'The song is still loading.', ephemeral: true });
            }
            return interaction.deferUpdate();
        case buttonIds.skip: {
            const skipped = queue.skip();
            return interaction.reply({
                content: `<@${interaction.user.id}> skipped ${describeTrack(skipped)}`,
                allowedMentions: { parse: [] },
            });
        }
        case buttonIds.volumeDown:
            queue.setVolume(queue.volume - VOLUME_STEP);
            return interaction.deferUpdate();
        case buttonIds.volumeUp:
            queue.setVolume(queue.volume + VOLUME_STEP);
            return interaction.deferUpdate();
        case buttonIds.stop:
            queue.stop();
            return interaction.reply({
                content: `<@${interaction.user.id}> stopped the music.`,
                allowedMentions: { parse: [] },
            });
    }
}

module.exports = {
    name: 'interactionCreate',
    async execute(interaction) {
        if (!interaction.isButton() || !Object.values(buttonIds).includes(interaction.customId)) return;

        try {
            await handleButton(interaction);
        } catch (err) {
            console.error('Music button failed:', err);
        }
    },
};
