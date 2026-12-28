const { spawn, execFile } = require('child_process');
const { createHash, randomUUID } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PassThrough } = require('stream');
const { promisify } = require('util');
const ffmpegPath = require('ffmpeg-static');

const run = promisify(execFile);

const RELEASE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
const BIN_DIR = path.join(__dirname, '..', 'bin');
// Optional. Needed where YouTube asks to "confirm you're not a bot", see the README.
const COOKIES_FILE = path.join(__dirname, '..', 'youtube-cookies.txt');
// The first YouTube video, which is unlikely to go away
const TEST_VIDEO_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
const UPDATE_CHECK_MS = 24 * 60 * 60 * 1000;
const LOOKUP_TIMEOUT_MS = 60 * 1000;
// Holds about 15 minutes of downloaded audio, so a slow connection doesn't cause gaps
const AUDIO_BUFFER_BYTES = 16 * 1024 * 1024;

const COMMON_ARGS = [
    '--ignore-config',
    '--no-playlist',
    // Only YouTube, so nobody can point the bot at other sites or its own network
    '--use-extractors', 'youtube,youtube:search',
    // YouTube needs a JavaScript runtime (Node 22 or newer), so use the bot's own
    '--js-runtimes', `node:${process.execPath}`,
    '--format', 'bestaudio/best',
];

// An error whose message can be shown to the person who used the command
class MusicError extends Error {}

function releaseFileName() {
    const names = {
        'win32-x64': 'yt-dlp.exe',
        'win32-arm64': 'yt-dlp_arm64.exe',
        'linux-x64': 'yt-dlp_linux',
        'linux-arm64': 'yt-dlp_linux_aarch64',
        'darwin-x64': 'yt-dlp_macos',
        'darwin-arm64': 'yt-dlp_macos',
    };
    const name = names[`${process.platform}-${process.arch}`];
    if (!name) {
        throw new Error(`No yt-dlp download for ${process.platform}-${process.arch}`);
    }
    return name;
}

async function download(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(5 * 60 * 1000) });
    if (!response.ok) {
        throw new Error(`Failed to download ${url} (${response.status})`);
    }
    return Buffer.from(await response.arrayBuffer());
}

function sha256(buffer) {
    return createHash('sha256').update(buffer).digest('hex');
}

// Downloads the latest yt-dlp release unless `file` already is that release
async function updateYtDlp(file, name) {
    const sums = (await download(`${RELEASE_URL}/SHA2-256SUMS`)).toString();
    const expected = sums.split('\n').map(line => line.trim().split(/\s+/)).find(([, n]) => n === name)?.[0];
    if (!expected) {
        throw new Error(`${name} is missing from the yt-dlp release`);
    }
    if (fs.existsSync(file) && sha256(await fs.promises.readFile(file)) === expected) return;

    const binary = await download(`${RELEASE_URL}/${name}`);
    if (sha256(binary) !== expected) {
        throw new Error('The yt-dlp download is corrupt');
    }
    await fs.promises.mkdir(BIN_DIR, { recursive: true });
    await fs.promises.writeFile(`${file}.new`, binary, { mode: 0o755 });
    await fs.promises.rename(`${file}.new`, file);
    console.log('Downloaded the latest yt-dlp.');
}

async function prepareTools() {
    // npm 12 and newer skip the install script that downloads ffmpeg
    if (!fs.existsSync(ffmpegPath)) {
        await run(process.execPath, [require.resolve('ffmpeg-static/install.js')]);
    }

    const name = releaseFileName();
    const file = path.join(BIN_DIR, name);
    try {
        await updateYtDlp(file, name);
    } catch (err) {
        if (!fs.existsSync(file)) throw err;
        console.error('Failed to update yt-dlp, using the current version:', err);
    }
    return file;
}

let prepared = null;
let preparedAt = 0;

// Makes sure ffmpeg and the latest yt-dlp are there. Checks for updates once a day.
function getYtDlp() {
    if (!prepared || Date.now() - preparedAt > UPDATE_CHECK_MS) {
        preparedAt = Date.now();
        prepared = prepareTools();
        prepared.catch(() => { prepared = null; });
    }
    return prepared;
}

// Returns the yt-dlp arguments for the cookies file, if there is one, and a function that cleans up.
// yt-dlp writes to the file it's given, so each run gets its own copy to keep the original intact.
async function prepareCookies(file = COOKIES_FILE) {
    if (!fs.existsSync(file)) return { args: [], cleanUp: () => {} };

    const copy = path.join(os.tmpdir(), `youtube-cookies-${randomUUID()}.txt`);
    await fs.promises.writeFile(copy, await fs.promises.readFile(file), { mode: 0o600 });
    return {
        args: ['--cookies', copy],
        cleanUp: () => fs.promises.rm(copy, { force: true })
            .catch(err => console.error('Failed to delete the copy of the YouTube cookies:', err)),
    };
}

// Turns yt-dlp's output into its first error, without the "[youtube] id:" prefix
function readError(stderr) {
    const line = stderr.split('\n').find(l => l.startsWith('ERROR:'));
    if (line?.includes('not a bot')) {
        return 'YouTube is blocking the bot\'s server. Its YouTube cookies need to be added or renewed (see the README).';
    }
    return line?.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?([\w-]{11}:\s*)?/, '').slice(0, 300);
}

// Throws if YouTube refuses the cookies in `file`, or no longer sees them as signed in
async function testCookies(file) {
    const ytDlp = await getYtDlp();
    const cookies = await prepareCookies(file);
    try {
        const { stderr } = await run(ytDlp, [...COMMON_ARGS, ...cookies.args, '--simulate', '--', TEST_VIDEO_URL], {
            timeout: LOOKUP_TIMEOUT_MS,
            windowsHide: true,
        });
        if (stderr.includes('cookies are no longer valid')) {
            throw new Error('YouTube no longer accepts the login. Export the cookies by hand again, see the README.');
        }
    } catch (err) {
        if (err.stderr === undefined) throw err;
        throw new Error(`The test lookup failed: ${readError(err.stderr) ?? err.message}`);
    } finally {
        await cookies.cleanUp();
    }
}

// Finds a video from a YouTube link or search words
async function findTrack(query) {
    const ytDlp = await getYtDlp();

    let target = query.trim();
    if (/^((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(target)) {
        target = `https://${target}`;
    }
    if (/^https?:\/\//i.test(target)) {
        if (!URL.canParse(target)) throw new MusicError('That link is not valid.');
        // Links copied from a playlist or mix should play just that video
        const url = new URL(target);
        url.searchParams.delete('list');
        target = url.href;
    } else {
        target = `ytsearch1:${target}`;
    }

    const cookies = await prepareCookies();
    let info;
    try {
        const { stdout } = await run(ytDlp, [...COMMON_ARGS, ...cookies.args, '--dump-single-json', '--', target], {
            maxBuffer: 64 * 1024 * 1024,
            timeout: LOOKUP_TIMEOUT_MS,
            windowsHide: true,
        });
        info = JSON.parse(stdout);
    } catch (err) {
        console.error('yt-dlp lookup failed:', err.stderr || err);
        const reason = readError(err.stderr ?? '');
        if (reason?.startsWith('Unsupported URL') || reason?.startsWith('No suitable extractor')) {
            throw new MusicError('Only links to a single YouTube video work.');
        }
        throw new MusicError(reason ? `YouTube lookup failed: ${reason}` : 'YouTube lookup failed.');
    } finally {
        await cookies.cleanUp();
    }

    if (info._type === 'playlist') info = info.entries?.[0];
    if (!info) throw new MusicError('No results found.');
    if (info.is_live) throw new MusicError('Live streams are not supported.');

    return {
        title: info.title,
        url: info.webpage_url,
        duration: info.duration_string,
        thumbnail: info.thumbnail,
        info,
    };
}

// Streams a track from findTrack as raw 48 kHz stereo audio, so its volume can change while it plays.
// `started` resolves with true once there is audio to play, or false if there won't be any.
// `done` resolves with an error message if it failed, or null.
async function streamTrack(track) {
    const ytDlp = await getYtDlp();
    const cookies = await prepareCookies();

    // Reusing the lookup result makes the song start sooner. yt-dlp looks it up again if it expired.
    const downloader = spawn(ytDlp, [
        ...COMMON_ARGS, ...cookies.args,
        '--quiet', '--load-info-json', '-', '--output', '-',
    ], { windowsHide: true });
    const decoder = spawn(ffmpegPath, [
        '-loglevel', 'error',
        '-i', 'pipe:0',
        '-vn',
        '-ar', '48000', '-ac', '2',
        '-f', 's16le', 'pipe:1',
    ], { windowsHide: true });
    const buffer = new PassThrough({ highWaterMark: AUDIO_BUFFER_BYTES });

    let stopped = false;
    const stop = () => {
        stopped = true;
        downloader.stdout.destroy();
        downloader.kill();
        buffer.destroy();
        decoder.kill();
        decoder.stdout.destroy();
    };

    // Pipes break when a song is skipped. Real failures show up in the exit codes.
    for (const pipe of [downloader.stdin, downloader.stdout, buffer, decoder.stdin, decoder.stdout]) {
        pipe.on('error', () => {});
    }

    const finished = (child) => new Promise(resolve => {
        let stderr = '';
        child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-10000); });
        child.once('error', err => resolve({ code: -1, stderr: String(err) }));
        child.once('close', code => resolve({ code, stderr }));
    });
    const downloaded = finished(downloader);
    downloaded.then(cookies.cleanUp);
    const done = Promise.all([downloaded, finished(decoder)]).then(([download, decode]) => {
        if (stopped || (download.code === 0 && decode.code === 0)) return null;
        console.error(`Failed to stream ${track.url}:`, download.stderr, decode.stderr);
        return readError(download.stderr) ?? 'the audio could not be read';
    });

    const started = new Promise(resolve => {
        // 'readable' also fires at the end of an empty stream
        decoder.stdout.once('readable', () => resolve(decoder.stdout.readableLength > 0));
        decoder.stdout.once('close', () => resolve(false));
    });

    downloader.stdin.end(JSON.stringify(track.info));
    downloader.stdout.pipe(buffer).pipe(decoder.stdin);

    return { stream: decoder.stdout, stop, started, done };
}

module.exports = { COOKIES_FILE, MusicError, getYtDlp, testCookies, findTrack, streamTrack };
