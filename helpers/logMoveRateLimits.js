const { RESTEvents } = require('discord.js');

const MEMBER_ROUTE = /^\/guilds\/[^/]+\/members\/[^/]+$/;

// Print Discord's rate limit headers each time the bot moves a member to another voice channel
function logMoveRateLimits(client) {
    client.rest.on(RESTEvents.Response, (request, response) => {
        // Moves are member edits that set a channel; a null channel_id is a disconnect
        const isMove = request.method === 'PATCH'
            && MEMBER_ROUTE.test(request.route)
            && request.data.body?.channel_id;
        if (!isMove) return;

        const header = name => response.headers.get(name) ?? 'not sent';
        console.log(
            `[move rate limit] ${new Date().toISOString()} status=${response.status}`
            + ` limit=${header('x-ratelimit-limit')}`
            + ` remaining=${header('x-ratelimit-remaining')}`
            + ` reset-after=${header('x-ratelimit-reset-after')}`
        );
    });
}

module.exports = logMoveRateLimits;
