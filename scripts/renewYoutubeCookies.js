// Keeps youtube-cookies.txt fresh by opening YouTube in a Firefox without a screen.
// Run it weekly with cron, see "Automatic renewal" in the README.
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { parseCookies, formatCookies, isSignedIn } = require('../helpers/cookiesFile');
const { getFirefox, createProfile, visit, addCookies, readCookies } = require('../helpers/headlessFirefox');
const { COOKIES_FILE, testCookies } = require('../helpers/ytDlp');

const DATA_DIR = path.join(__dirname, '..', 'cookie-browser');
const PROFILE = path.join(DATA_DIR, 'profile');
// Hash of the cookies file that matches the profile
const SYNCED_FILE = path.join(DATA_DIR, 'synced');
const MINUTE_MS = 60 * 1000;
// An open YouTube page is expected to renew the login about every 10 minutes
const VISIT_MS = 12 * MINUTE_MS;
// Cookies that were just exported by hand are still fresh
const FIRST_VISIT_MS = MINUTE_MS;

const hash = text => createHash('sha256').update(text).digest('hex');

async function readIfExists(file) {
    try {
        return await fs.promises.readFile(file, 'utf8');
    } catch (err) {
        if (err.code === 'ENOENT') return null;
        throw err;
    }
}

async function renew() {
    const current = await readIfExists(COOKIES_FILE);
    if (current === null) {
        throw new Error('There is no youtube-cookies.txt yet. Add one by hand first, see the README.');
    }

    await fs.promises.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
    const firefox = await getFirefox(path.join(DATA_DIR, 'firefox'));

    // The file was added or replaced by hand, so continue with that login instead
    const isNew = hash(current) !== await readIfExists(SYNCED_FILE);
    if (isNew) {
        const cookies = parseCookies(current);
        if (!isSignedIn(cookies)) {
            throw new Error('youtube-cookies.txt has no signed-in YouTube account. Export it again, see the README.');
        }
        console.log('Found a new youtube-cookies.txt, moving its login into Firefox.');
        await createProfile(PROFILE);
        await addCookies(firefox, PROFILE, cookies);
        await fs.promises.writeFile(SYNCED_FILE, hash(current));
    }

    const visitMs = isNew ? FIRST_VISIT_MS : VISIT_MS;
    console.log(`Opening YouTube for ${visitMs / MINUTE_MS} minute(s)...`);
    await visit(firefox, PROFILE, 'https://www.youtube.com/', visitMs);

    const cookies = (await readCookies(firefox, PROFILE)).filter(c => /(^|\.)youtube\.com$/.test(c.domain));
    if (!isSignedIn(cookies)) {
        throw new Error('YouTube logged the account out. Export the cookies by hand again, see the README.');
    }

    // Next to the real file, so the rename below can't leave a half-written one. Git ignores it too.
    const renewed = formatCookies(cookies);
    const temp = COOKIES_FILE.replace(/\.txt$/, '-new.txt');
    try {
        await fs.promises.writeFile(temp, renewed, { mode: 0o600 });
        await testCookies(temp);
        if (await readIfExists(COOKIES_FILE) !== current) {
            throw new Error('youtube-cookies.txt was replaced in the meantime. Run this again to use the new one.');
        }
        await fs.promises.rename(temp, COOKIES_FILE);
    } finally {
        await fs.promises.rm(temp, { force: true });
    }
    await fs.promises.writeFile(SYNCED_FILE, hash(renewed));

    const before = new Map(parseCookies(current).map(c => [c.name, c.value]));
    const changed = cookies.filter(c => before.get(c.name) !== c.value).map(c => c.name);
    console.log(`Renewed youtube-cookies.txt. Changed: ${changed.join(', ') || 'nothing'}.`);
}

console.log(new Date().toISOString());
renew().catch(err => {
    console.error(`Failed, so youtube-cookies.txt was not changed. ${err.message}`);
    process.exitCode = 1;
});
