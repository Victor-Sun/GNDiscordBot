const {
    AudioPlayerStatus,
    StreamType,
    VoiceConnectionStatus,
    createAudioPlayer,
    createAudioResource,
    entersState,
    joinVoiceChannel,
} = require('@discordjs/voice');
const { buildPanel, describeTrack } = require('./musicPanel');
const { MusicError, streamTrack } = require('./ytDlp');
const { messages } = require('../strings');

const CONNECT_TIMEOUT_MS = 20 * 1000;
const RECONNECT_TIMEOUT_MS = 5 * 1000;
const DEFAULT_VOLUME = 30;
const BITRATE = 128000;

// One queue per server, only while the bot is in a voice channel
const queues = new Map();

// Volume in percent for servers that changed it. Goes back to the default when the bot restarts.
const volumes = new Map();

// Loudness isn't heard linearly: 10% of the full signal still sounds fairly loud.
// Cubing makes the percentage match what people hear, like volume sliders usually do.
function toGain(percent) {
    return (percent / 100) ** 3;
}

class MusicQueue {
    constructor(voiceChannel, textChannel) {
        this.guild = voiceChannel.guild;
        this.textChannel = textChannel;
        this.tracks = [];
        this.current = null;
        this.audio = null;
        this.resource = null;
        this.stopped = false;

        // The "Now playing" message and the track it shows
        this.panel = null;
        this.panelUpdates = Promise.resolve();
        this.panelUpdateWaiting = false;

        this.startWaiters = [];

        this.player = createAudioPlayer();
        this.player.on('error', err => console.error('Music player error:', err));
        this.player.on(AudioPlayerStatus.Playing, () => {
            this.updatePanel();
            this.releaseStartWaiters();
        });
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
        if (this.current) {
            this.updatePanel();
            return false;
        }
        this.playNext();
        return true;
    }

    async playNext() {
        if (this.stopped) return;
        this.audio?.stop();
        this.audio = null;
        this.resource = null;

        const track = this.tracks.shift();
        this.current = track ?? null;
        this.releaseStartWaiters();
        if (!track) return this.stop();

        try {
            await this.ready;
            const audio = await streamTrack(track);
            // Skipped or stopped while the stream was starting
            if (this.stopped || this.current !== track) return audio.stop();

            this.audio = audio;
            audio.done.then(error => {
                if (error) this.send(`Couldn't play all of ${describeTrack(track)}: ${error}`);
            });
            if (!await audio.started) {
                // Wait for the error message above before moving on
                await audio.done;
                if (!this.stopped && this.current === track) this.playNext();
                return;
            }
            if (this.stopped || this.current !== track) return;

            this.resource = createAudioResource(audio.stream, { inputType: StreamType.Raw, inlineVolume: true });
            this.resource.encoder.setBitrate(BITRATE);
            this.resource.volume.setVolume(toGain(this.volume));
            this.player.play(this.resource);
        } catch (err) {
            console.error(`Failed to play ${track.url}:`, err);
            if (!this.stopped && this.current === track) this.playNext();
        }
    }

    // Waits until a track that was just added is heard. Returns false if it failed or was skipped.
    async waitForStart(track) {
        if (this.current === track && this.player.state.status !== AudioPlayerStatus.Playing) {
            await new Promise(resolve => this.startWaiters.push(resolve));
        }
        return this.current === track;
    }

    releaseStartWaiters() {
        for (const resolve of this.startWaiters.splice(0)) resolve();
    }

    skip() {
        const skipped = this.current;
        // Stopping the player makes it idle, which starts the next track.
        // While a track is still loading there's nothing to stop yet.
        if (!this.player.stop(true)) this.playNext();
        return skipped;
    }

    // Returns false if there's nothing to pause yet because the song is still loading
    togglePause() {
        const changed = this.isPaused() ? this.player.unpause() : this.player.pause();
        if (changed) this.updatePanel();
        return changed;
    }

    isPaused() {
        return this.player.state.status === AudioPlayerStatus.Paused;
    }

    get volume() {
        return volumes.get(this.guild.id) ?? DEFAULT_VOLUME;
    }

    // Applies to the current song right away, and to later songs in this server
    setVolume(percent) {
        const volume = Math.min(100, Math.max(0, percent));
        volumes.set(this.guild.id, volume);
        this.resource?.volume.setVolume(toGain(volume));
        this.updatePanel();
    }

    stop() {
        if (this.stopped) return;
        this.stopped = true;
        if (queues.get(this.guild.id) === this) queues.delete(this.guild.id);
        this.tracks = [];
        this.current = null;
        this.releaseStartWaiters();
        this.audio?.stop();
        this.audio = null;
        this.resource = null;
        this.updatePanel();
        this.player.stop(true);
        if (this.connection.state.status !== VoiceConnectionStatus.Destroyed) {
            this.connection.destroy();
        }
    }

    isCurrentPanel(messageId) {
        return this.panel?.message.id === messageId && this.panel.track === this.current;
    }

    // Updates run one at a time, so a song change can't leave two panels behind
    updatePanel() {
        // The waiting update will show the latest state, so quick button presses don't pile up
        if (this.panelUpdateWaiting) return;
        this.panelUpdateWaiting = true;
        this.panelUpdates = this.panelUpdates
            .then(() => {
                this.panelUpdateWaiting = false;
                return this.renderPanel();
            })
            .catch(err => console.error('Failed to update the music panel:', err));
    }

    async renderPanel() {
        const track = this.resource ? this.current : null;

        // Each song gets a new message, so the controls stay near the bottom of the chat
        if (this.panel && this.panel.track !== track) {
            const { message } = this.panel;
            this.panel = null;
            await message.delete().catch(err => console.error('Failed to delete the music panel:', err));
        }
        if (!track) return;

        const content = buildPanel({ track, upNext: this.tracks, paused: this.isPaused(), volume: this.volume });
        if (this.panel) {
            await this.panel.message.edit(content);
        } else {
            this.panel = { track, message: await this.textChannel.send(content) };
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

// Why this person can't control the music, or null if they can
function getControlError(interaction) {
    const queue = getQueue(interaction.guildId);
    if (!queue) return messages.nothingPlaying;
    if (interaction.member.voice.channelId !== getQueueChannelId(queue)) return messages.joinMusicChannel;
    return null;
}

// Plays a track in a voice channel, or adds it to what's already playing there.
// Returns 'playing' once it's heard, 'queued' if it has to wait, or 'failed' if it didn't start.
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
    if (!startsNow) return 'queued';
    return await queue.waitForStart(track) ? 'playing' : 'failed';
}

module.exports = { getControlError, getQueue, getQueueChannelId, playTrack };
