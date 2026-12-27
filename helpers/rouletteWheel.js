const { Buffer } = require('buffer');
const { Worker } = require('worker_threads');

const SPIN_MS = 5000;

let lastRender = Promise.resolve();

function render(names, winnerIndex) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(require.resolve('./rouletteWheelWorker.js'), {
            workerData: { names, winnerIndex, spinMs: SPIN_MS },
        });
        worker.once('message', gif => resolve(Buffer.from(gif)));
        worker.once('error', reject);
        // Does nothing if the GIF already arrived
        worker.once('exit', code => reject(new Error(`Wheel worker exited with code ${code}`)));
    });
}

// Returns a GIF of a wheel with one slice per name that spins for SPIN_MS and stops on
// names[winnerIndex]. Drawing takes a while, so it runs in a worker thread to keep the
// bot responsive, one at a time so that a burst of commands can't overload the server.
function spinRouletteWheel(names, winnerIndex) {
    const result = lastRender.then(() => render(names, winnerIndex));
    lastRender = result.catch(() => {});
    return result;
}

module.exports = { spinRouletteWheel, SPIN_MS };
