const HTTP_ONLY = '#HttpOnly_';
// For cookies without an expiry date. Firefox would drop them when it closes.
const DEFAULT_LIFETIME_S = 365 * 24 * 60 * 60;

// Reads the YouTube cookies from a Netscape format cookies file
function parseCookies(text) {
    const cookies = [];
    for (const rawLine of text.split(/\r?\n/)) {
        const httpOnly = rawLine.startsWith(HTTP_ONLY);
        const line = httpOnly ? rawLine.slice(HTTP_ONLY.length) : rawLine;
        if (!line.trim() || line.startsWith('#')) continue;

        const [domain, , path, secure, expires, name, ...value] = line.split('\t');
        if (!name || !/(^|\.)youtube\.com$/.test(domain)) continue;
        cookies.push({
            domain,
            path,
            secure: secure === 'TRUE',
            httpOnly,
            expiry: Math.floor(Number(expires)) || Math.floor(Date.now() / 1000) + DEFAULT_LIFETIME_S,
            name,
            value: value.join('\t'),
        });
    }
    return cookies;
}

function formatCookies(cookies) {
    const lines = cookies.map(c => [
        (c.httpOnly ? HTTP_ONLY : '') + c.domain,
        c.domain.startsWith('.') ? 'TRUE' : 'FALSE',
        c.path,
        c.secure ? 'TRUE' : 'FALSE',
        c.expiry ?? 0,
        c.name,
        c.value,
    ].join('\t'));
    return `# Netscape HTTP Cookie File\n\n${lines.join('\n')}\n`;
}

// YouTube removes LOGIN_INFO when it logs an account out
function isSignedIn(cookies) {
    const names = new Set(cookies.map(c => c.name));
    return names.has('LOGIN_INFO') && ['SAPISID', '__Secure-1PAPISID', '__Secure-3PAPISID'].some(n => names.has(n));
}

module.exports = { parseCookies, formatCookies, isSignedIn };
