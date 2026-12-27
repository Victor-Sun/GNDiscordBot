const {
    AudioPlayerStatus,
    StreamType,
    VoiceConnectionStatus,
    createAudioPlayer,
    createAudioResource,
    entersState,
    joinVoiceChannel,
} = require('@discordjs/voice');
const { escapeMarkdown } = require('discord.js');
const { MusicError, streamTrack } = require('./ytDlp');

const CONNECT_TIMEOUT_MS = 20 * 1000;
const RECONNECT_TIMEOUT_MS = 5 * 1000;

// One queue per server, only while the bot is in a voice channel
const queues = new Map();

function describeTrack(track) {
    const duration = track.duration ? ` (${track.duration})` : '';
    return `**${escapeMarkdown(track.title)}**${duration}`;
}

class MusicQueue {
    constructor(voiceChannel, textChannel) {
        this.guild = voiceChannel.guild;
        this.textChannel = textChannel;
        this.tracks = [];
        this.current = null;
        this.audio = null;
        this.stopped = false;

        this.player = createAudioPlayer();
        this.player.on('error', err => console.error('Music player error:', err));
        this.player.on(AudioPlayerStatus.Idle, () => this.playNext());

        this.connection = joinVoiceChannel({
            channelId: voiceChannel.id,
            guildId: this.guild.id,
            adapterCreator: this.guild.voiceAdapterCreator,
        });
        this.connection.on('error', err => console.error('Voice connection error:', err));
        this.connection.on(VoiceConnectionStatus.Disconnected, () => this.handleDisconnect());
        this.connection.on(VoiceConnectionStatus.Destroyed, () => this.stop());
        this.connection.subscribe(this.player);

        this.ready = entersState(this.connection, VoiceConnectionStatus.Ready, CONNECT_TIMEOUT_MS);
        this.ready.catch(() => this.stop());
    }

    // Follows the bot when it's moved to another channel, and gives up when it was disconnected
    async handleDisconnect() {
        try {
            await Promise.race([
                entersState(this.connection, VoiceConnectionStatus.Signalling, RECONNECT_TIMEOUT_MS),
                entersState(this.connection, VoiceConnectionStatus.Connecting, RECONNECT_TIMEOUT_MS),
            ]);
        } catch {
            this.stop();
        }
    }

    // Returns true if the track starts right away, false if it has to wait its turn
    add(track) {
        this.tracks.push(track);
        if (this.current) return false;
        this.playNext();
        return true;
    }

    async playNext() {
        if (this.stopped) return;
        this.audio?.stop();
        this.audio = null;

        const announce = this.current !== null;
        const track = this.tracks.shift();
        this.current = track ?? null;
        if (!track) return this.stop();

        try {
            await this.ready;
            const audio = await streamTrack(track);
            // Skipped or stopped while the stream was starting
            if (this.stopped || this.current !== track) return audio.stop();

            this.audio = audio;
            audio.done.then(error => {
                if (error) this.send(`Couldn't finish playing ${describeTrack(track)}: ${error}`);
            });
            this.player.play(createAudioResource(audio.stream, { inputType: StreamType.OggOpus }));
            if (announce) this.send(`Now playing ${describeTrack(track)}`);
        } catch (err) {
            console.error(`Failed to play ${track.url}:`, err);
            if (!this.stopped && this.current === track) this.playNext();
        }
    }

    skip() {
        const skipped = this.current;
        // Stopping the player makes it idle, which starts the next track.
        // While a track is still loading there's nothing to stop yet.
        if (!this.player.stop(true)) this.playNext();
        return skipped;
    }

    stop() {
        if (this.stopped) return;
        this.stopped = true;
        if (queues.get(this.guild.id) === this) queues.delete(this.guild.id);
        this.tracks = [];
        this.current = null;
        this.audio?.stop();
        this.player.stop(true);
        if (this.connection.state.status !== VoiceConnectionStatus.Destroyed) {
            this.connection.destroy();
        }
    }

    send(content) {
        this.textChannel.send({ content, allowedMentions: { parse: [] } })
            .catch(err => console.error('Failed to send a music message:', err));
    }
}

function getQueue(guildId) {
    return queues.get(guildId);
}

// The voice channel the bot is playing in. It can change when someone moves the bot.
function getQueueChannelId(queue) {
    return queue.connection.joinConfig.channelId;
}

// Plays a track in a voice channel, or adds it to what's already playing there
async function playTrack(voiceChannel, textChannel, track) {
    let queue = queues.get(voiceChannel.guild.id);
    if (!queue) {
        queue = new MusicQueue(voiceChannel, textChannel);
        queues.set(voiceChannel.guild.id, queue);
    } else if (getQueueChannelId(queue) !== voiceChannel.id) {
        throw new MusicError(`Already playing music in <#${getQueueChannelId(queue)}>.`);
    }

    const startsNow = queue.add(track);
    try {
        await queue.ready;
    } catch (err) {
        console.error('Failed to join the voice channel:', err);
        throw new MusicError('Couldn\'t connect to your voice channel.');
    }
    return startsNow;
}

module.exports = { describeTrack, getQueue, getQueueChannelId, playTrack };
