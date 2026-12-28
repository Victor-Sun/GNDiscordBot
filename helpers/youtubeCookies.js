const fs = require('fs');
const path = require('path');

// Optional. Needed where YouTube asks to "confirm you're not a bot", see the README.
const COOKIES_FILE = path.join(__dirname, '..', 'youtube-cookies.txt');
// The request an open YouTube page makes to renew its login, and how often it does
const RENEW_URL = 'https://accounts.youtube.com/RotateCookies';
const RENEW_BODY = '[000,"-0000000000000000000"]';
const RENEW_EVERY_MS = 10 * 60 * 1000;
const RENEW_TIMEOUT_MS = 30 * 1000;
const HTTP_ONLY = '#HttpOnly_';

// Splits a Netscape format cookies file into lines. Lines that aren't cookies only have `raw`.
function parseLines(text) {
    return text.split(/\r?\n/).map(raw => {
        const httpOnly = raw.startsWith(HTTP_ONLY);
        const line = httpOnly ? raw.slice(HTTP_ONLY.length) : raw;
        if (!line.trim() || line.startsWith('#')) return { raw };
        const [domain, subdomains, cookiePath, secure, expires, name, ...value] = line.split('\t');
        if (!name) return { raw };
        return { httpOnly, domain, subdomains, path: cookiePath, secure, expires, name, value: value.join('\t') };
    });
}

function formatLines(lines) {
    return lines.map(l => l.raw ?? (l.httpOnly ? HTTP_ONLY : '')
        + [l.domain, l.subdomains, l.path, l.secure, l.expires, l.name, l.value].join('\t')).join('\n');
}

function parseSetCookie(header) {
    const [pair, ...attributes] = header.split(';').map(part => part.trim());
    const find = name => attributes.find(a => a.toLowerCase().startsWith(`${name}=`))?.slice(name.length + 1);
    const maxAge = find('max-age');
    const expiresMs = maxAge === undefined ? Date.parse(find('expires')) : Date.now() + Number(maxAge) * 1000;
    return {
        name: pair.slice(0, pair.indexOf('=')),
        value: pair.slice(pair.indexOf('=') + 1),
        domain: find('domain')?.replace(/^\.?/, '.'),
        // Missing for cookies that end with the browser session
        expires: Number.isNaN(expiresMs) ? null : Math.floor(expiresMs / 1000),
    };
}

// Asks YouTube for new login cookies and saves them. Returns the names of the renewed cookies.
async function renewCookies() {
    const before = await fs.promises.readFile(COOKIES_FILE, 'utf8');
    const lines = parseLines(before);
    const cookies = lines.filter(l => l.domain === '.youtube.com');
    if (!cookies.some(c => c.name === 'LOGIN_INFO')) {
        throw Object.assign(new Error('youtube-cookies.txt has no signed-in YouTube account'), { needsExport: true });
    }

    const response = await fetch(RENEW_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Origin: 'https://accounts.youtube.com',
            Cookie: cookies.map(c => `${c.name}=${c.value}`).join('; '),
        },
        body: RENEW_BODY,
        // Never send the login anywhere else
        redirect: 'error',
        signal: AbortSignal.timeout(RENEW_TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (response.status === 401) {
        throw Object.assign(new Error('YouTube no longer accepts the login'), { needsExport: true });
    }
    if (!response.ok) throw new Error(`YouTube answered with status ${response.status}`);

    const renewed = [];
    for (const cookie of response.headers.getSetCookie().map(parseSetCookie)) {
        const line = cookies.find(c => c.name === cookie.name && c.domain === cookie.domain);
        // An expiry date in the past means "delete this cookie", which a renewal shouldn't do
        if (!line || (cookie.expires !== null && cookie.expires * 1000 < Date.now())) continue;
        line.value = cookie.value;
        if (cookie.expires !== null) line.expires = cookie.expires;
        renewed.push(cookie.name);
    }
    if (!renewed.length) return renewed;

    // Someone may have added a new file by hand in the meantime
    if (await fs.promises.readFile(COOKIES_FILE, 'utf8') !== before) return [];
    // Renaming replaces the file in one step, so a song never sees a half-written one
    const temp = COOKIES_FILE.replace(/\.txt$/, '-new.txt');
    await fs.promises.writeFile(temp, formatLines(lines), { mode: 0o600 });
    await fs.promises.rename(temp, COOKIES_FILE);
    return renewed;
}

// Keeps the YouTube login alive while the bot runs. YouTube ends logins that aren't renewed for a while.
function keepCookiesFresh() {
    let lastMessage = null;
    // Modification time of a file that YouTube refused. It won't work until someone replaces it.
    let refusedFile = null;

    // Only logs changes, not the same thing every 10 minutes
    const report = (message, log) => {
        if (message !== lastMessage) log(message);
        lastMessage = message;
    };

    const tick = async () => {
        let modified = null;
        try {
            modified = (await fs.promises.stat(COOKIES_FILE)).mtimeMs;
            if (modified === refusedFile) return;
            const renewed = await renewCookies();
            if (renewed.some(name => name.endsWith('PSIDTS'))) {
                report('YouTube cookies: renewed, and will be every 10 minutes.', console.log);
            } else {
                report('YouTube cookies: still accepted, but YouTube sent no new login.', console.log);
            }
        } catch (err) {
            if (err.code === 'ENOENT') return;
            if (err.needsExport) refusedFile = modified;
            const hint = err.needsExport ? 'Export them by hand again (see the README).' : 'Trying again in 10 minutes.';
            report(`YouTube cookies: not renewed. ${err.message}. ${hint}`, console.error);
        }
    };

    tick();
    setInterval(tick, RENEW_EVERY_MS);
}

module.exports = { COOKIES_FILE, keepCookiesFresh };
