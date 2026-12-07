import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import chalk from "chalk";

function decode(buf) {
    if (buf[0] === 0x89 && buf[1] === 0x50) {
        const png = PNG.sync.read(buf);
        return { width: png.width, height: png.height, data: png.data };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
        return jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
    }
    throw new Error("Unsupported image format");
}

const hex = (r, g, b) => "#" + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, "0")).join("");

// Averages the pixels in a box so downscaling looks smooth.
function sample(img, x0, y0, x1, y1) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = Math.floor(y0); y < Math.max(Math.floor(y0) + 1, Math.floor(y1)); y++) {
        for (let x = Math.floor(x0); x < Math.max(Math.floor(x0) + 1, Math.floor(x1)); x++) {
            const i = (Math.min(y, img.height - 1) * img.width + Math.min(x, img.width - 1)) * 4;
            const alpha = img.data[i + 3] / 255;
            r += img.data[i] * alpha; g += img.data[i + 1] * alpha; b += img.data[i + 2] * alpha; a += alpha; n++;
        }
    }
    if (a / n < 0.1) return null;
    return [r / a, g / a, b / a];
}

// Renders an image using "▀" half blocks: each character cell holds two pixels.
export function imageToLines(buf, cols, rows, { round = true } = {}) {
    const img = decode(buf);
    const pxH = rows * 2;
    const sx = img.width / cols, sy = img.height / pxH;
    const lines = [];
    const inCircle = (x, y) => {
        if (!round) return true;
        const cx = (cols - 1) / 2, cy = (pxH - 1) / 2;
        const dx = (x - cx) / (cols / 2), dy = (y - cy) / (pxH / 2);
        return dx * dx + dy * dy <= 1.02;
    };
    for (let row = 0; row < rows; row++) {
        let line = "";
        for (let col = 0; col < cols; col++) {
            const ty = row * 2, by = row * 2 + 1;
            const top = inCircle(col, ty) ? sample(img, col * sx, ty * sy, (col + 1) * sx, (ty + 1) * sy) : null;
            const bot = inCircle(col, by) ? sample(img, col * sx, by * sy, (col + 1) * sx, (by + 1) * sy) : null;
            if (top && bot) line += chalk.hex(hex(...top)).bgHex(hex(...bot))("▀");
            else if (top) line += chalk.hex(hex(...top))("▀");
            else if (bot) line += chalk.hex(hex(...bot))("▄");
            else line += " ";
        }
        lines.push(line);
    }
    return lines;
}

const cache = new Map();
export async function fetchAvatar(url, cols, rows) {
    const key = `${url}@${cols}x${rows}`;
    if (cache.has(key)) return cache.get(key);
    const p = (async () => {
        const sep = url.includes("?") ? "&" : "?";
        const res = await fetch(`${url}${sep}s=${Math.max(cols, rows * 2) * 2}`);
        if (!res.ok) throw new Error("avatar " + res.status);
        return imageToLines(Buffer.from(await res.arrayBuffer()), cols, rows);
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    return p;
}
