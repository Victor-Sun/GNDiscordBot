const { RESTEvents } = require('discord.js');

const MEMBER_PATH = /^\/guilds\/(\d+)\/members\/\d+$/;

// Used when Discord doesn't send its rate limit with a move
const FALLBACK_DELAY_MS = 1000;

// Guild id -> delay to leave before the next move, from Discord's latest response
const delays = new Map();

// Spread the moves left in the current rate limit window evenly over the time left in it.
// With a limit of 10 moves per 10 seconds, that's about one move per second.
function getDelay(headers) {
    const remaining = Number.parseInt(headers.get('x-ratelimit-remaining'), 10);
    const resetAfter = Number.parseFloat(headers.get('x-ratelimit-reset-after'));
    if (Number.isNaN(remaining) || Number.isNaN(resetAfter)) return FALLBACK_DELAY_MS;

    return Math.ceil((resetAfter * 1000) / Math.max(remaining, 1));
}

// Keep track of the rate limit Discord sends back each time the bot moves a member.
// The limit is shared by every move in a guild, so moves from other commands count too.
function trackMoveRateLimits(client) {
    client.rest.on(RESTEvents.Response, (request, response) => {
        const guildId = MEMBER_PATH.exec(request.path)?.[1];
        // Moves are member edits that set a channel; a null channel_id is a disconnect
        if (!guildId || request.method !== 'PATCH' || !request.data.body?.channel_id) return;

        delays.set(guildId, getDelay(response.headers));
    });
}

// Call after a move to wait until the next one is due
function waitForNextMove(guildId) {
    return new Promise(resolve => setTimeout(resolve, delays.get(guildId) ?? FALLBACK_DELAY_MS));
}

module.exports = { trackMoveRateLimits, waitForNextMove };
