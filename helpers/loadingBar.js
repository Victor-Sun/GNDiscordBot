const { setTimeout: sleep } = require('timers/promises');

const BAR_LENGTH = 12;
const UPDATE_MS = 1200;

// The steps of loading a song. yt-dlp doesn't report how far along it is before a song starts,
// so the bar moves toward the end of each step based on how long that step usually takes.
const STEPS = {
    search: { text: 'Searching YouTube...', from: 0, to: 0.7, usualMs: 4000 },
    load: { text: 'Loading the song...', from: 0.7, to: 1, usualMs: 3000 },
};

function renderBar({ text, from, to, usualMs }, elapsedMs) {
    const progress = from + (to - from) * (1 - Math.exp(-elapsedMs / usualMs));
    const filled = Math.floor(progress * BAR_LENGTH);
    return `${text}\n${'▰'.repeat(filled)}${'▱'.repeat(BAR_LENGTH - filled)} ${Math.floor(progress * 100)}%`;
}

// Shows a loading bar in a deferred reply. Call `stop` and wait for it before editing the reply again.
function startLoadingBar(interaction) {
    let step = STEPS.search;
    let stepStartedAt = Date.now();
    let stopped = false;
    let edit = Promise.resolve();

    (async () => {
        while (!stopped) {
            edit = interaction.editReply(renderBar(step, Date.now() - stepStartedAt))
                .catch(err => console.error('Failed to update the loading bar:', err));
            await edit;
            await sleep(UPDATE_MS);
        }
    })();

    return {
        setStep(name) {
            step = STEPS[name];
            stepStartedAt = Date.now();
        },
        stop() {
            stopped = true;
            return edit;
        },
    };
}

module.exports = { startLoadingBar };
