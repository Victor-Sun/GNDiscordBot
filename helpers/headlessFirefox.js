const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { setTimeout: sleep } = require('timers/promises');
const { promisify } = require('util');

const run = promisify(execFile);

const FIREFOX_URL = 'https://download.mozilla.org/?product=firefox-latest-ssl&lang=en-US&os=';
const START_TIMEOUT_MS = 60 * 1000;
const COMMAND_TIMEOUT_MS = 30 * 1000;
const EXIT_TIMEOUT_MS = 30 * 1000;

// Skips the first-run pages and prompts, which nobody would see
const PREFS = {
    'browser.aboutwelcome.enabled': false,
    // A visit ends by stopping Firefox, which it takes for a crash. Don't reopen the page or ask about it.
    'browser.sessionstore.resume_from_crash': false,
    'browser.shell.checkDefaultBrowser': false,
    'browser.startup.homepage_override.mstone': 'ignore',
    'datareporting.policy.dataSubmissionEnabled': false,
    'termsofuse.bypassNotification': true,
    'toolkit.startup.max_resumed_crashes': -1,
};

function installedVersion(dir) {
    const file = path.join(dir, 'application.ini');
    if (!fs.existsSync(file)) return null;
    return fs.readFileSync(file, 'utf8').match(/^Version=(.+)$/m)?.[1].trim() ?? null;
}

async function updateFirefox(dir) {
    const os = { x64: 'linux64', arm64: 'linux64-aarch64' }[process.arch];
    if (process.platform !== 'linux' || !os) {
        throw new Error('Firefox can only be downloaded automatically on Linux. Set FIREFOX_PATH to use an installed one.');
    }

    const response = await fetch(FIREFOX_URL + os, { signal: AbortSignal.timeout(10 * 60 * 1000) });
    if (!response.ok) {
        throw new Error(`Failed to download Firefox (${response.status})`);
    }
    // The download redirects to a file name with the version in it
    const latest = decodeURIComponent(response.url).match(/firefox-([\d.]+)\.tar\./)?.[1];
    if (latest && latest === installedVersion(dir)) {
        await response.body.cancel();
        return;
    }

    const temp = `${dir}.new`;
    await fs.promises.rm(temp, { recursive: true, force: true });
    await fs.promises.mkdir(temp, { recursive: true });
    const archive = path.join(temp, 'firefox.tar.xz');
    await fs.promises.writeFile(archive, response.body);
    await run('tar', ['-xf', archive, '-C', temp]);
    await fs.promises.rm(dir, { recursive: true, force: true });
    await fs.promises.rename(path.join(temp, 'firefox'), dir);
    await fs.promises.rm(temp, { recursive: true, force: true });
    console.log(`Downloaded Firefox ${installedVersion(dir)}.`);
}

// Firefox needs some system libraries even without a screen, and doesn't start if one is missing
async function checkLibraries(dir) {
    const { stdout } = await run('ldd', [path.join(dir, 'libxul.so')], {
        env: { ...process.env, LD_LIBRARY_PATH: dir },
    });
    const missing = stdout.split('\n').filter(line => line.includes('not found')).map(line => line.trim().split(' ')[0]);
    if (missing.length) {
        throw new Error(`Firefox needs system libraries that are missing: ${missing.join(', ')}. See "Automatic renewal" in the README.`);
    }
}

// Returns the path of the latest Firefox, kept in `dir`
async function getFirefox(dir) {
    if (process.env.FIREFOX_PATH) return process.env.FIREFOX_PATH;

    try {
        await updateFirefox(dir);
    } catch (err) {
        if (!installedVersion(dir)) throw err;
        console.error('Failed to update Firefox, using the current version:', err);
    }
    await checkLibraries(dir);
    return path.join(dir, 'firefox');
}

async function createProfile(profile) {
    await fs.promises.rm(profile, { recursive: true, force: true });
    await fs.promises.mkdir(profile, { recursive: true, mode: 0o700 });
    const prefs = Object.entries(PREFS).map(([name, value]) => `user_pref("${name}", ${JSON.stringify(value)});\n`);
    await fs.promises.writeFile(path.join(profile, 'user.js'), prefs.join(''));
}

function launch(firefox, profile, args) {
    const child = spawn(firefox, ['--headless', '--no-remote', '--profile', profile, ...args], {
        stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-10000); });
    const exited = new Promise(resolve => {
        child.once('error', err => resolve(String(err)));
        child.once('exit', code => resolve(`exit code ${code}`));
    });
    return { child, exited, readStderr: () => stderr };
}

// Stops Firefox if it's still running. Cookies from the last few seconds may be lost.
async function quit({ child, exited }) {
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), EXIT_TIMEOUT_MS);
    await exited;
    clearTimeout(timer);
}

// Opens a page like a person would, leaves it open for a while and closes Firefox
async function visit(firefox, profile, url, ms) {
    const browser = launch(firefox, profile, [url]);
    const stay = new AbortController();
    try {
        const ended = await Promise.race([
            browser.exited,
            sleep(ms, null, { signal: stay.signal }),
        ]);
        if (ended) throw new Error(`Firefox closed early (${ended}): ${browser.readStderr()}`);
    } finally {
        stay.abort();
        await quit(browser);
    }
}

async function waitForAddress(browser) {
    const giveUp = Date.now() + START_TIMEOUT_MS;
    let ended = null;
    browser.exited.then(reason => { ended = reason; });
    while (Date.now() < giveUp && !ended) {
        const address = browser.readStderr().match(/WebDriver BiDi listening on (ws:\S+)/)?.[1];
        if (address) return address;
        await sleep(200);
    }
    throw new Error(`Firefox did not start (${ended ?? 'timed out'}): ${browser.readStderr()}`);
}

// Runs `task` with a function that sends WebDriver BiDi commands to Firefox. No page is opened.
async function control(firefox, profile, task) {
    const browser = launch(firefox, profile, ['--remote-debugging-port', '0', 'about:blank']);
    let socket;
    try {
        socket = new WebSocket(`${await waitForAddress(browser)}/session`);
        const waiting = new Map();
        const fail = () => {
            for (const { reject } of waiting.values()) reject(new Error('Lost the connection to Firefox'));
            waiting.clear();
        };
        socket.addEventListener('close', fail);
        socket.addEventListener('message', ({ data }) => {
            const message = JSON.parse(data);
            const request = waiting.get(message.id);
            if (!request) return;
            waiting.delete(message.id);
            if (message.type === 'success') request.resolve(message.result);
            else request.reject(new Error(`Firefox: ${message.error}: ${message.message}`));
        });
        await new Promise((resolve, reject) => {
            socket.addEventListener('open', resolve, { once: true });
            socket.addEventListener('error', () => reject(new Error('Could not connect to Firefox')), { once: true });
        });

        let id = 0;
        const send = (method, params) => new Promise((resolve, reject) => {
            const requestId = ++id;
            const timer = setTimeout(() => {
                waiting.delete(requestId);
                reject(new Error(`Firefox did not answer ${method}`));
            }, COMMAND_TIMEOUT_MS);
            waiting.set(requestId, {
                resolve: result => { clearTimeout(timer); resolve(result); },
                reject: err => { clearTimeout(timer); reject(err); },
            });
            socket.send(JSON.stringify({ id: requestId, method, params }));
        });
        await send('session.new', { capabilities: {} });
        const result = await task(send);
        // Unlike a signal, this makes Firefox save the cookies before it exits
        await send('browser.close', {});
        await Promise.race([browser.exited, sleep(EXIT_TIMEOUT_MS, null, { ref: false })]);
        return result;
    } finally {
        socket?.close();
        await quit(browser);
    }
}

async function addCookies(firefox, profile, cookies) {
    await control(firefox, profile, async send => {
        for (const cookie of cookies) {
            await send('storage.setCookie', {
                cookie: {
                    name: cookie.name,
                    value: { type: 'string', value: cookie.value },
                    domain: cookie.domain,
                    path: cookie.path,
                    secure: cookie.secure,
                    httpOnly: cookie.httpOnly,
                    expiry: cookie.expiry,
                },
            });
        }
    });
}

async function readCookies(firefox, profile) {
    const { cookies } = await control(firefox, profile, send => send('storage.getCookies', {}));
    return cookies.filter(c => c.value.type === 'string').map(c => ({ ...c, value: c.value.value }));
}

module.exports = { getFirefox, createProfile, visit, addCookies, readCookies };
