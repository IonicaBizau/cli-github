import { spawn } from "node:child_process";
import stringWidth from "string-width";
import cliTruncate from "cli-truncate";
import wrapAnsi from "wrap-ansi";

export { stringWidth };

export function trunc(str, width) {
    str = String(str ?? "");
    if (width <= 0) return "";
    return stringWidth(str) > width ? cliTruncate(str, width) : str;
}

export function pad(str, width, align = "left") {
    str = trunc(str, width);
    const gap = Math.max(0, width - stringWidth(str));
    if (align === "right") return " ".repeat(gap) + str;
    if (align === "center") return " ".repeat(Math.floor(gap / 2)) + str + " ".repeat(Math.ceil(gap / 2));
    return str + " ".repeat(gap);
}

// trim: drop the spaces left at the start of wrapped lines (prose); keep them for code.
export function wrap(str, width, { trim = false } = {}) {
    if (width <= 0) return [];
    return wrapAnsi(String(str ?? ""), width, { hard: true, trim }).split("\n");
}

// Joins a left and right part on a single line of the given width.
export function spread(left, right, width) {
    const rw = stringWidth(right);
    return pad(left, Math.max(0, width - rw - 1)) + " " + right;
}

export function timeAgo(date) {
    if (!date) return "";
    const s = Math.round((Date.now() - new Date(date).getTime()) / 1000);
    const units = [["y", 31536000], ["mo", 2592000], ["w", 604800], ["d", 86400], ["h", 3600], ["m", 60]];
    if (s < 45) return "just now";
    for (const [u, n] of units) {
        if (s >= n) return `${Math.floor(s / n)}${u} ago`;
    }
    return `${s}s ago`;
}

export function formatDate(date) {
    return new Date(date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function num(n) {
    n = Number(n || 0);
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "m";
    if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "k";
    return String(n);
}

export function bytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(1) + " MB";
}

// A few common emoji shortcodes, used in commit messages and issue titles.
const EMOJI = {
    tada: "🎉", arrow_up: "⬆️", arrow_down: "⬇️", bug: "🐛", sparkles: "✨", rocket: "🚀", fire: "🔥",
    memo: "📝", white_check_mark: "✅", heavy_check_mark: "✔️", wrench: "🔧", art: "🎨", zap: "⚡",
    lock: "🔒", recycle: "♻️", boom: "💥", construction: "🚧", star: "⭐", "+1": "👍", thumbsup: "👍",
    heart: "❤️", warning: "⚠️", package: "📦", books: "📚", lipstick: "💄", bookmark: "🔖",
    pencil: "📝", pencil2: "✏️", truck: "🚚", fixed: "🔧", heavy_plus_sign: "➕", heavy_minus_sign: "➖",
    green_heart: "💚", rotating_light: "🚨", ambulance: "🚑", tada_: "🎉", wastebasket: "🗑️", eyes: "👀",
    bulb: "💡", beers: "🍻", see_no_evil: "🙈", sunglasses: "😎", smile: "😄", wave: "👋", coffee: "☕",
};
// The full shortcode table comes from GET /emojis: unicode emoji URLs encode their code points.
export async function loadEmojis(client) {
    try {
        const all = await client.get("/emojis");
        for (const [name, url] of Object.entries(all)) {
            const m = url.match(/\/unicode\/([0-9a-f-]+)\.png/);
            if (m) EMOJI[name] = String.fromCodePoint(...m[1].split("-").map(h => parseInt(h, 16)));
        }
    } catch {}
}

export function emojify(str) {
    return String(str ?? "").replace(/:([a-z0-9_+-]+):/g, (m, k) => EMOJI[k] || m);
}

export function openUrl(url) {
    const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
    const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
    try {
        spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
        return true;
    } catch {
        return false;
    }
}

export function copyToClipboard(text) {
    const candidates = process.platform === "darwin" ? [["pbcopy", []]]
        : process.platform === "win32" ? [["clip", []]]
        : [["wl-copy", []], ["xclip", ["-selection", "clipboard"]], ["xsel", ["--clipboard", "--input"]]];
    return new Promise(resolve => {
        const tryNext = i => {
            if (i >= candidates.length) return resolve(false);
            const [cmd, args] = candidates[i];
            const p = spawn(cmd, args, { stdio: ["pipe", "ignore", "ignore"] });
            p.on("error", () => tryNext(i + 1));
            p.on("close", code => code === 0 ? resolve(true) : tryNext(i + 1));
            p.stdin.end(text);
        };
        tryNext(0);
    });
}

// Parses "https://api.github.com/repos/o/r/issues/12" or html urls into a route.
export function routeFromUrl(url) {
    if (!url) return null;
    let m = url.match(/\/repos\/([^/]+)\/([^/]+)\/(?:issues|pulls)\/(\d+)/)
        || url.match(/github\.com\/([^/]+)\/([^/]+)\/(?:issues|pull)\/(\d+)/);
    if (m) return { view: "issue", props: { owner: m[1], repo: m[2], number: Number(m[3]) } };
    m = url.match(/\/repos\/([^/]+)\/([^/]+)\/releases/) || url.match(/github\.com\/([^/]+)\/([^/]+)\/releases/);
    if (m) return { view: "repo", props: { owner: m[1], repo: m[2], tab: "releases" } };
    m = url.match(/\/repos\/([^/]+)\/([^/]+)\/commits\/([0-9a-f]+)/) || url.match(/github\.com\/([^/]+)\/([^/]+)\/commit\/([0-9a-f]+)/);
    if (m) return { view: "commit", props: { owner: m[1], repo: m[2], sha: m[3] } };
    m = url.match(/\/repos\/([^/]+)\/([^/?#]+)/) || url.match(/github\.com\/([^/]+)\/([^/?#]+)/);
    if (m) return { view: "repo", props: { owner: m[1], repo: m[2] } };
    m = url.match(/\/users\/([^/?#]+)/) || url.match(/github\.com\/([^/?#]+)\/?$/);
    if (m) return { view: "profile", props: { login: m[1] } };
    return null;
}

// "user", "owner/repo", "owner/repo#12", or a github.com URL.
export function parseTarget(input) {
    input = String(input || "").trim().replace(/^@/, "");
    if (!input) return null;
    if (/github\.com/.test(input)) return routeFromUrl(input);
    let m = input.match(/^([\w.-]+)\/([\w.-]+)#(\d+)$/);
    if (m) return { view: "issue", props: { owner: m[1], repo: m[2], number: Number(m[3]) } };
    m = input.match(/^([\w.-]+)\/([\w.-]+)$/);
    if (m) return { view: "repo", props: { owner: m[1], repo: m[2].replace(/\.git$/, "") } };
    m = input.match(/^[\w-]+$/);
    if (m) return { view: "profile", props: { login: input } };
    return null;
}
