import { spawn, spawnSync } from "node:child_process";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import omggif from "omggif";
import chalk from "chalk";

// A decoded image is { width, height, data } where data holds RGBA bytes.
// An animation is { width, height, frames: [{ image, delay }] } with delays in ms.

const IMAGE_EXT = ["png", "jpg", "jpeg", "gif", "bmp", "webp", "ico", "tif", "tiff", "avif"];
const VIDEO_EXT = ["mp4", "m4v", "mov", "webm", "mkv", "avi", "ogv", "wmv", "flv", "mpg", "mpeg", "3gp"];

// What kind of preview a file gets, from its name: "image", "svg", "video", "csv", "tsv" or null.
export function mediaKind(path) {
    const ext = String(path).toLowerCase().split(".").pop();
    if (ext === "svg") return "svg";
    if (ext === "csv" || ext === "tsv") return ext;
    if (IMAGE_EXT.includes(ext)) return "image";
    if (VIDEO_EXT.includes(ext)) return "video";
    return null;
}

const isPng = b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpeg = b => b[0] === 0xff && b[1] === 0xd8;
const isGif = b => b.subarray(0, 3).toString("latin1") === "GIF";
const isBmp = b => b[0] === 0x42 && b[1] === 0x4d;

export function decode(buf) {
    if (isPng(buf)) {
        const png = PNG.sync.read(buf);
        return { width: png.width, height: png.height, data: png.data };
    }
    if (isJpeg(buf)) return jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
    if (isBmp(buf)) return decodeBmp(buf);
    if (isGif(buf)) return decodeGif(buf).frames[0].image;
    throw new Error("Unsupported image format");
}

// Uncompressed 24 and 32 bit BMP files (the common ones).
function decodeBmp(buf) {
    const offset = buf.readUInt32LE(10);
    const width = buf.readInt32LE(18);
    let height = buf.readInt32LE(22);
    const bpp = buf.readUInt16LE(28);
    const compression = buf.readUInt32LE(30);
    if ((bpp !== 24 && bpp !== 32) || (compression !== 0 && compression !== 3)) throw new Error("Unsupported BMP format");
    const topDown = height < 0;
    height = Math.abs(height);
    const stride = Math.ceil(width * bpp / 32) * 4;
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        const row = offset + (topDown ? y : height - 1 - y) * stride;
        for (let x = 0; x < width; x++) {
            const s = row + x * (bpp / 8), d = (y * width + x) * 4;
            data[d] = buf[s + 2]; data[d + 1] = buf[s + 1]; data[d + 2] = buf[s];
            data[d + 3] = bpp === 32 && compression === 3 ? buf[s + 3] : 255;
        }
    }
    return { width, height, data };
}

const MAX_GIF_FRAMES = 500;

// Composes every GIF frame onto a full canvas, honoring the disposal methods.
export function decodeGif(buf) {
    const reader = new omggif.GifReader(new Uint8Array(buf));
    const { width, height } = reader;
    const size = width * height * 4;
    const canvas = new Uint8Array(size);
    const frames = [];
    const count = Math.min(reader.numFrames(), MAX_GIF_FRAMES);
    for (let i = 0; i < count; i++) {
        const info = reader.frameInfo(i);
        const saved = info.disposal === 3 ? canvas.slice() : null;
        reader.decodeAndBlitFrameRGBA(i, canvas);
        frames.push({ image: { width, height, data: canvas.slice() }, delay: Math.max(20, (info.delay || 10) * 10) });
        if (info.disposal === 2) {
            for (let y = info.y; y < Math.min(height, info.y + info.height); y++) {
                canvas.fill(0, (y * width + info.x) * 4, (y * width + Math.min(width, info.x + info.width)) * 4);
            }
        } else if (saved) {
            canvas.set(saved);
        }
    }
    return { width, height, frames };
}

let ffmpegChecked = null;
export function hasFfmpeg() {
    if (ffmpegChecked === null) {
        try { ffmpegChecked = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0; }
        catch { ffmpegChecked = false; }
    }
    return ffmpegChecked;
}

// Reads a stream of PAM images (what ffmpeg writes with -c:v pam) and calls onFrame for each.
function pamReader(onFrame) {
    let pending = Buffer.alloc(0);
    return chunk => {
        pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
        for (;;) {
            const end = pending.indexOf("ENDHDR\n");
            if (end < 0) return;
            const header = pending.subarray(0, end).toString("latin1");
            const width = Number(header.match(/WIDTH (\d+)/)?.[1]);
            const height = Number(header.match(/HEIGHT (\d+)/)?.[1]);
            const depth = Number(header.match(/DEPTH (\d+)/)?.[1] || 4);
            const start = end + 7, len = width * height * depth;
            if (pending.length < start + len) return;
            const raw = pending.subarray(start, start + len);
            let data;
            if (depth === 4) data = Uint8Array.from(raw);
            else {
                data = new Uint8Array(width * height * 4);
                for (let i = 0, j = 0; i < len; i += depth, j += 4) {
                    data[j] = raw[i]; data[j + 1] = raw[i + (depth > 2 ? 1 : 0)]; data[j + 2] = raw[i + (depth > 2 ? 2 : 0)]; data[j + 3] = 255;
                }
            }
            onFrame({ width, height, data });
            pending = pending.subarray(start + len);
        }
    };
}

// Decodes a video (or any image ffmpeg knows) into frames that fit `maxW` x `maxH` pixels.
// Frames arrive through onFrame as they are decoded. Returns { done, cancel }.
export function decodeWithFfmpeg(buf, { maxW, maxH, fps = 10, seconds = 60, single = false, onFrame }) {
    const file = join(tmpdir(), `cli-github-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    let proc = null, cancelled = false;
    const done = (async () => {
        await writeFile(file, buf);
        try {
            if (cancelled) return;
            const vf = [
                ...(single ? [] : [`fps=${fps}`]),
                `scale=w='min(${maxW},iw)':h='min(${maxH},ih)':force_original_aspect_ratio=decrease`,
                "format=rgba",
            ].join(",");
            const args = ["-v", "error", "-nostdin", "-i", file, ...(single ? ["-frames:v", "1"] : ["-t", String(seconds)]),
                "-an", "-vf", vf, "-f", "image2pipe", "-c:v", "pam", "pipe:1"];
            await new Promise((resolve, reject) => {
                proc = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
                let err = "";
                proc.stdout.on("data", pamReader(onFrame));
                proc.stderr.on("data", d => { err += d; });
                proc.on("error", reject);
                proc.on("close", code => code === 0 || cancelled ? resolve() : reject(new Error(err.trim().split("\n").pop() || `ffmpeg exited with ${code}`)));
            });
        } finally {
            unlink(file).catch(() => {});
        }
    })();
    return { done, cancel: () => { cancelled = true; proc?.kill(); } };
}

// Decodes any image: GIFs keep all their frames; formats without a JS decoder go through ffmpeg.
export async function decodeAny(buf) {
    if (isGif(buf)) return decodeGif(buf);
    try {
        const image = decode(buf);
        return { width: image.width, height: image.height, frames: [{ image, delay: 0 }] };
    } catch (e) {
        if (!hasFfmpeg()) throw new Error("Unsupported image format. Install ffmpeg to preview it.");
        let image = null;
        await decodeWithFfmpeg(buf, { maxW: 1024, maxH: 1024, single: true, onFrame: f => { image = image || f; } }).done;
        if (!image) throw new Error("Could not decode this image");
        return { width: image.width, height: image.height, frames: [{ image, delay: 0 }] };
    }
}

// Rasterizes an SVG. Returns null when the optional SVG renderer is not available.
export async function rasterizeSvg(buf, widthPx) {
    let Resvg;
    try { ({ Resvg } = await import("@resvg/resvg-js")); } catch { return null; }
    const svg = new Resvg(buf, { fitTo: { mode: "width", value: Math.max(16, Math.round(widthPx)) }, font: { loadSystemFonts: true } });
    const out = svg.render();
    const image = { width: out.width, height: out.height, data: new Uint8Array(out.pixels) };
    return { width: image.width, height: image.height, frames: [{ image, delay: 0 }] };
}

// The largest cols x rows box keeping the image's aspect ratio. Each cell holds 1 x 2 pixels.
export function fitCells(imgW, imgH, maxCols, maxRows) {
    const scale = Math.min(maxCols / imgW, (maxRows * 2) / imgH);
    return {
        cols: Math.max(1, Math.min(maxCols, Math.round(imgW * scale))),
        rows: Math.max(1, Math.min(maxRows, Math.round(imgH * scale / 2))),
    };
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

// Renders an image (a buffer or a decoded image) using "▀" half blocks: each cell holds two pixels.
export function imageToLines(src, cols, rows, { round = false } = {}) {
    const img = Buffer.isBuffer(src) ? decode(src) : src;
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
