// Returns a function that starts a cooldown for `key` and returns 0, or, if one
// is already running, returns the number of seconds left. Resets on restart.
function createCooldown(durationMs) {
    const endsAt = new Map();

    return function tryStart(key) {
        const now = Date.now();
        const remaining = (endsAt.get(key) ?? 0) - now;
        if (remaining > 0) {
            return Math.ceil(remaining / 1000);
        }

        endsAt.set(key, now + durationMs);
        return 0;
    };
}

module.exports = { createCooldown };
