const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');

// Bundled because the server may not have any fonts installed
GlobalFonts.registerFromPath(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'), 'Wheel');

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

// Returns a PNG of a wheel with one slice per name, stopped with the pointer on names[winnerIndex]
function drawRouletteWheel(names, winnerIndex) {
    const canvas = createCanvas(SIZE, SIZE);
    const ctx = canvas.getContext('2d');
    const slice = (Math.PI * 2) / names.length;
    // The pointer is on the right, at angle 0
    const rotation = -(winnerIndex + 0.5) * slice;

    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, RADIUS + 14, 0, Math.PI * 2);
    ctx.fill();

    names.forEach((name, index) => {
        const start = rotation + index * slice;

        slicePath(ctx, start, start + slice);
        ctx.fillStyle = sliceColor(index, names.length);
        ctx.fill();
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.save();
        ctx.translate(CENTER, CENTER);
        ctx.rotate(start + slice / 2);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitName(ctx, name, slice), TEXT_END, 0);
        ctx.restore();
    });

    if (names.length > 1) {
        slicePath(ctx, -slice / 2, slice / 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.stroke();
    }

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

    return canvas.toBuffer('image/png');
}

module.exports = drawRouletteWheel;
