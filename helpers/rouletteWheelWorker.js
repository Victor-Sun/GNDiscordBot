// Worker thread started by rouletteWheel.js. Posts back a GIF as a Uint8Array.
const { parentPort, workerData } = require('worker_threads');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');

// Bundled because the server may not have any fonts installed
GlobalFonts.registerFromPath(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'), 'Wheel');

// The wheel is drawn at SIZE and scaled down to GIF_SIZE
const GIF_SIZE = 480;
const FRAME_MS = 50;
const TURNS = 4;
const HOLD_MS = 60 * 1000;

const SIZE = 800;
const CENTER = SIZE / 2;
const RADIUS = 350;
const HUB_RADIUS = 60;
const MIN_TEXT_START = HUB_RADIUS + 20;
const TEXT_END = RADIUS - 20;
const MAX_FONT_SIZE = 38;
const MIN_FONT_SIZE = 12;
// Longer names are cut off rather than shrunk below this
const MIN_SHRUNK_FONT_SIZE = 18;

const RED = '#b3131b';
const BLACK = '#1b1b1b';
const GREEN = '#0b7a3b';
const GOLD = '#e8b923';
// Discord's dark theme. GIFs can't have smooth transparent edges.
const BACKGROUND = '#313338';

function sliceColor(index, count) {
    // With an odd number of slices the last one would match the first, so it gets the green
    if (count % 2 === 1 && index === count - 1) return GREEN;
    return index % 2 === 0 ? RED : BLACK;
}

function slicePath(ctx, start, end) {
    ctx.beginPath();
    // A lone slice is a full circle, without a line to the center
    if (end - start < Math.PI * 2) ctx.moveTo(CENTER, CENTER);
    ctx.arc(CENTER, CENTER, RADIUS, start, end);
    ctx.closePath();
}

// Shrinks the font until the name fits its slice, then cuts off what still doesn't.
// Leaves ctx.font set to the size it chose.
function fitName(ctx, name, slice) {
    let size = Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, Math.floor(slice * RADIUS * 0.6)));
    const setFont = () => { ctx.font = `${size}px Wheel, sans-serif`; };
    // Slices get narrower toward the hub, so big text has to stop further out
    const maxWidth = () => TEXT_END - Math.min(RADIUS / 2, Math.max(MIN_TEXT_START, size / slice));
    const fits = text => ctx.measureText(text).width <= maxWidth();

    setFont();
    while (!fits(name) && size > MIN_SHRUNK_FONT_SIZE) {
        size--;
        setFont();
    }
    if (fits(name)) return name;

    const characters = [...name];
    while (characters.length > 1 && !fits(`${characters.join('')}…`)) {
        characters.pop();
    }
    return `${characters.join('')}…`;
}

// Draws the wheel with the middle of the first slice at angle 0
function drawWheel(names) {
    const canvas = createCanvas(SIZE, SIZE);
    const ctx = canvas.getContext('2d');
    const slice = (Math.PI * 2) / names.length;

    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, RADIUS + 14, 0, Math.PI * 2);
    ctx.fill();

    names.forEach((name, index) => {
        const middle = index * slice;

        slicePath(ctx, middle - slice / 2, middle + slice / 2);
        ctx.fillStyle = sliceColor(index, names.length);
        ctx.fill();
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.save();
        ctx.translate(CENTER, CENTER);
        ctx.rotate(middle);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitName(ctx, name, slice), TEXT_END, 0);
        ctx.restore();
    });

    return canvas;
}

// Draws one frame and returns its pixels. `highlight` is the angle of the slice to outline, if any.
function drawFrame(ctx, wheel, angle, slice, highlight) {
    ctx.setTransform(GIF_SIZE / SIZE, 0, 0, GIF_SIZE / SIZE, 0, 0);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, SIZE, SIZE);

    ctx.save();
    ctx.translate(CENTER, CENTER);
    ctx.rotate(angle);
    ctx.translate(-CENTER, -CENTER);
    ctx.drawImage(wheel, 0, 0);
    if (highlight !== undefined) {
        slicePath(ctx, highlight - slice / 2, highlight + slice / 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 8;
        ctx.lineJoin = 'round';
        ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, HUB_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = BLACK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(CENTER + RADIUS - 8, CENTER);
    ctx.lineTo(SIZE - 4, CENTER - 24);
    ctx.lineTo(SIZE - 4, CENTER + 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    return ctx.getImageData(0, 0, GIF_SIZE, GIF_SIZE).data;
}

function drawSpin({ names, winnerIndex, spinMs }) {
    const wheel = drawWheel(names);
    const ctx = createCanvas(GIF_SIZE, GIF_SIZE).getContext('2d');
    const slice = (Math.PI * 2) / names.length;
    const winnerAngle = winnerIndex * slice;
    // Stop a little off center, but never so far that it's unclear who was picked
    const offCenter = (Math.random() - 0.5) * Math.min(slice * 0.6, 0.4);
    const endAngle = TURNS * Math.PI * 2 - winnerAngle + offCenter;
    const startAngle = Math.random() * Math.PI * 2;

    const lastFrame = drawFrame(ctx, wheel, endAngle, slice, winnerAngle);
    const palette = quantize(lastFrame, 64);
    const gif = GIFEncoder();
    const addFrame = (pixels, delay) => gif.writeFrame(applyPalette(pixels, palette), GIF_SIZE, GIF_SIZE, {
        palette: gif.bytesView().length === 0 ? palette : undefined,
        delay,
        repeat: -1, // Play once
    });

    const frameCount = Math.round(spinMs / FRAME_MS);
    for (let frame = 0; frame < frameCount; frame++) {
        const slowedDown = 1 - (1 - frame / frameCount) ** 3;
        const angle = startAngle + (endAngle - startAngle) * slowedDown;
        addFrame(drawFrame(ctx, wheel, angle, slice), FRAME_MS);
    }
    // The long delay matters only in apps that loop every GIF
    addFrame(lastFrame, HOLD_MS);

    gif.finish();
    return gif.bytes();
}

parentPort.postMessage(drawSpin(workerData));
