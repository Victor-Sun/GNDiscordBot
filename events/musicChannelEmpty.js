const { getQueue, getQueueChannelId } = require('../helpers/musicQueue');

// Stops the music once nobody is left to listen
module.exports = {
    name: 'voiceStateUpdate',
    on: true,
    execute(oldState, newState) {
        const queue = getQueue(newState.guild.id);
        if (!queue) return;

        const channelId = getQueueChannelId(queue);
        // Only when someone left the bot's channel, or the bot itself was moved
        if (oldState.channelId === newState.channelId) return;
        if (oldState.channelId !== channelId && newState.id !== newState.client.user.id) return;

        const hasListener = newState.guild.voiceStates.cache.some(state =>
            state.channelId === channelId && !state.member?.user.bot
        );
        if (!hasListener) queue.stop();
    },
};
