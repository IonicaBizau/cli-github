import { imageToLines as render } from "./image.js";

// Avatars are cropped to a circle by default.
export const imageToLines = (src, cols, rows, { round = true } = {}) => render(src, cols, rows, { round });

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
