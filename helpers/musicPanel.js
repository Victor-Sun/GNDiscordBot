const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    escapeMarkdown,
} = require('discord.js');

const UP_NEXT_COUNT = 5;

const buttonIds = {
    pause: 'music:pause',
    skip: 'music:skip',
    stop: 'music:stop',
    volumeDown: 'music:volumeDown',
    volumeUp: 'music:volumeUp',
};

function describeTrack(track) {
    const duration = track.duration ? ` (${track.duration})` : '';
    return `**${escapeMarkdown(track.title)}**${duration}`;
}

function describeUpNext(tracks) {
    if (tracks.length === 0) return 'Nothing. Add songs with `/play`.';

    const lines = tracks.slice(0, UP_NEXT_COUNT).map((track, i) => `${i + 1}. ${describeTrack(track)}`);
    if (tracks.length > UP_NEXT_COUNT) lines.push(`...and ${tracks.length - UP_NEXT_COUNT} more`);
    return lines.join('\n');
}

// The "Now playing" message with the control buttons
function buildPanel({ track, upNext, paused, volume }) {
    const embed = new EmbedBuilder()
        .setColor('#0099ff')
        .setAuthor({ name: paused ? 'Paused' : 'Now playing' })
        .setTitle(track.title.slice(0, 256))
        .setURL(track.url)
        .setDescription([
            track.duration && `Length: ${track.duration}`,
            `Added by <@${track.requestedBy}>`,
            `Volume: ${volume}%`,
            `\n**Up next**\n${describeUpNext(upNext)}`,
        ].filter(Boolean).join('\n'))
        .setThumbnail(track.thumbnail ?? null);

    const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(buttonIds.pause)
            .setEmoji(paused ? '▶️' : '⏸️')
            .setLabel(paused ? 'Resume' : 'Pause')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(buttonIds.skip).setEmoji('⏭️').setLabel('Skip').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(buttonIds.stop).setEmoji('⏹️').setLabel('Stop').setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
            .setCustomId(buttonIds.volumeDown)
            .setEmoji('🔉')
            .setLabel('Quieter')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(volume <= 0),
        new ButtonBuilder()
            .setCustomId(buttonIds.volumeUp)
            .setEmoji('🔊')
            .setLabel('Louder')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(volume >= 100)
    );

    return { embeds: [embed], components: [buttons], allowedMentions: { parse: [] } };
}

module.exports = { buildPanel, buttonIds, describeTrack };
