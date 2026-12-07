import { useEffect, useMemo, useRef, useState } from "react";
import { Box } from "ink";
import sliceAnsi from "slice-ansi";
import { html, useApp, useMeta, useData, ScrollView, Loading, ErrorView, Lines, useKeys, useRefresh } from "../core.js";
import { renderCodeFile } from "../../render/code.js";
import { renderMarkdown } from "../../render/markdown.js";
import { renderTable } from "../../render/table.js";
import { mediaKind, decodeAny, decodeWithFfmpeg, rasterizeSvg, hasFfmpeg, fitCells, imageToLines } from "../../render/image.js";
import { c } from "../theme.js";
import { bytes, trunc, pad, stringWidth, copyToClipboard } from "../../util.js";
import { enc } from "../../api.js";

const MAX_TEXT = 1024 * 1024;
const MAX_MEDIA = 50 * 1024 * 1024;

// Views that have both a rendered preview and the raw source, toggled with "m".
const TOGGLES = { md: "rendered", svg: "image", csv: "table", tsv: "table" };

export default function File({ owner, repo, path, ref, size, width, height }) {
    const { client, notify } = useApp();
    const kind = /\.(md|markdown|mdx)$/i.test(path) ? "md" : mediaKind(path);
    const isBinaryMedia = kind === "image" || kind === "video";
    const [rendered, setRendered] = useState(!!TOGGLES[kind]);
    const [svgFailed, setSvgFailed] = useState(false);
    const tooBig = size > (isBinaryMedia || kind === "svg" ? MAX_MEDIA : MAX_TEXT);
    const d = useData(tooBig ? null : `file:${owner}/${repo}:${ref}:${path}`, async () => {
        const buf = await client.get(`/repos/${owner}/${repo}/contents/${enc(path)}`, { query: { ref }, accept: "application/vnd.github.raw", raw: "buffer" });
        const binary = buf.subarray(0, 8000).includes(0);
        return { buf, binary, text: binary ? "" : buf.toString("utf8"), size: buf.length };
    });
    useRefresh(d.reload);
    const url = `https://github.com/${owner}/${repo}/blob/${ref}/${path}`;
    const canToggle = TOGGLES[kind] && !(kind === "svg" && svgFailed);
    const showMedia = isBinaryMedia || (kind === "svg" && rendered && !svgFailed);
    useMeta({
        title: path.split("/").pop(), url,
        hints: [
            ...(showMedia ? [] : [["j/k", "scroll"], ["g/G", "top/bottom"]]),
            ...((kind === "csv" || kind === "tsv") && rendered ? [["←/→", "scroll sideways"]] : []),
            ...(kind === "video" || /\.gif$/i.test(path) ? [["space", "play/pause"]] : []),
            ...(canToggle ? [["m", rendered ? "source" : TOGGLES[kind]]] : []),
            ...(isBinaryMedia ? [] : [["c", "copy contents"]]),
        ],
    }, [path, rendered, canToggle, showMedia]);
    useKeys(input => {
        if (input === "m" && canToggle) { setRendered(r => !r); return true; }
        if (input === "c" && d.data?.text && !isBinaryMedia) {
            copyToClipboard(d.data.text).then(ok => notify(ok ? "Copied file contents" : "No clipboard tool found", ok ? "success" : "error"));
            return true;
        }
    });

    const [info, setInfo] = useState("");
    const textInfo = d.data && !d.data.binary && !showMedia ? "  ·  " + d.data.text.split("\n").length + " lines" : "";
    const header = " " + c.accent(`${owner}/${repo}`) + c.muted(" ⎇ " + ref + " / ") + c.bold(c.fg(path))
        + (d.data ? c.subtle("  ·  " + bytes(d.data.size) + textInfo + (showMedia && info ? "  ·  " + info : "")) : "");
    const bodyH = height - 2;
    const message = text => html`<${Box} height=${bodyH} alignItems="center" justifyContent="center"><${Lines} lines=${[c.muted(text)]} width=${Math.min(width, stringWidth(text) + 2)} /><//>`;
    let body;
    if (tooBig) body = message(`This file is ${bytes(size)}. Press o to view it on GitHub.`);
    else if (d.loading) body = html`<${Loading} height=${bodyH} label="Fetching file" />`;
    else if (d.error) body = html`<${ErrorView} error=${d.error} height=${bodyH} />`;
    else if (showMedia) body = html`<${MediaView} key=${kind + ":" + path} kind=${kind} buf=${d.data.buf} width=${width} height=${bodyH} onInfo=${setInfo} onSvgFail=${() => setSvgFailed(true)} />`;
    else if (d.data.binary) body = message("Binary file not shown. Press o to view it on GitHub.");
    else if ((kind === "csv" || kind === "tsv") && rendered) body = html`<${TableView} text=${d.data.text} delimiter=${kind === "tsv" ? "\t" : ","} width=${width} height=${bodyH} />`;
    else {
        const lines = rendered && kind === "md"
            ? ["", ...renderMarkdown(d.data.text, width - 6).map(l => "  " + l)]
            : renderCodeFile(d.data.text, path, width).map(l => trunc(l, width - 2));
        body = html`<${ScrollView} key=${String(rendered)} lines=${lines} width=${width} height=${bodyH} />`;
    }
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Lines} width=${width} lines=${[trunc(header, width), c.border("─".repeat(width))]} />
        ${body}
    <//>`;
}

// CSV / TSV as a table with fixed row numbers and sideways scrolling.
function TableView({ text, delimiter, width, height }) {
    const table = useMemo(() => renderTable(text, delimiter), [text, delimiter]);
    const [x, setX] = useState(0);
    const gw = stringWidth(table.gutter[0] || "");
    const avail = Math.max(1, width - 2 - gw);
    const full = useMemo(() => Math.max(0, ...table.body.map(stringWidth)), [table]);
    const maxX = Math.max(0, full - avail);
    useKeys((input, key) => {
        const step = Math.max(4, Math.floor(avail / 3));
        if (key.rightArrow || input === "l") { setX(v => Math.min(maxX, v + step)); return true; }
        if (key.leftArrow || input === "h") { setX(v => Math.max(0, v - step)); return true; }
        if (input === "0") { setX(0); return true; }
        if (input === "$") { setX(maxX); return true; }
    });
    const status = c.subtle(` ${table.rows} rows × ${table.cols} columns${table.truncated ? " (first rows only)" : ""}`
        + (maxX ? `  ·  columns ${x + 1}–${Math.min(full, x + avail)} of ${full}` : ""));
    const lines = table.body.map((b, i) => table.gutter[i] + sliceAnsi(b, x, x + avail));
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${ScrollView} lines=${lines} width=${width} height=${height - 1} />
        <${Lines} width=${width} lines=${[trunc(status, width)]} />
    <//>`;
}

const VIDEO_FPS = 10;
const VIDEO_SECONDS = 60;

// Images, animated GIFs, SVGs and videos, drawn with half-block characters.
function MediaView({ kind, buf, width, height, onInfo, onSvgFail }) {
    const [state, setState] = useState({ loading: true, error: null, media: null });
    const [decoded, setDecoded] = useState(0);
    const [frame, setFrame] = useState(0);
    const [playing, setPlaying] = useState(true);
    const decoding = useRef(false);
    const cols = Math.max(1, width - 2), rows = Math.max(1, height - 1);

    useEffect(() => {
        let alive = true, job = null, tick = null;
        (async () => {
            if (kind === "video") {
                if (!hasFfmpeg()) throw new Error("Install ffmpeg to play videos here, or press o to watch it on GitHub.");
                const media = { width: 0, height: 0, frames: [] };
                decoding.current = true;
                job = decodeWithFfmpeg(buf, {
                    maxW: cols, maxH: rows * 2, fps: VIDEO_FPS, seconds: VIDEO_SECONDS,
                    onFrame: image => {
                        media.width = image.width; media.height = image.height;
                        media.frames.push({ image, delay: 1000 / VIDEO_FPS });
                        if (media.frames.length === 1 && alive) setState({ loading: false, error: null, media });
                    },
                });
                tick = setInterval(() => alive && setDecoded(media.frames.length), 250);
                await job.done;
                decoding.current = false;
                if (!media.frames.length) throw new Error("This video has no frames ffmpeg could decode.");
                if (alive) { setDecoded(media.frames.length); setState({ loading: false, error: null, media }); }
            } else {
                const media = kind === "svg" ? await rasterizeSvg(buf, Math.max(cols * 2, 512)) : await decodeAny(buf);
                if (!media) return onSvgFail();
                if (alive) setState({ loading: false, error: null, media });
            }
        })().catch(error => { decoding.current = false; alive && setState({ loading: false, error, media: null }); })
            .finally(() => clearInterval(tick));
        return () => { alive = false; job?.cancel(); clearInterval(tick); };
    }, [buf, kind]); // eslint-disable-line

    const media = state.media;
    const count = media ? media.frames.length : 0;
    const animated = kind === "video" || count > 1;

    useEffect(() => {
        if (!media || !animated || !playing) return;
        const current = media.frames[frame];
        const t = setTimeout(() => {
            if (frame + 1 < media.frames.length) setFrame(frame + 1);
            else if (!decoding.current) setFrame(0);
            else setFrame(f => f); // wait for the decoder to catch up
        }, current ? current.delay : 50);
        return () => clearTimeout(t);
    }, [media, frame, playing, animated, decoded]);

    useKeys(input => {
        if (!animated) return;
        if (input === " ") { setPlaying(p => !p); return true; }
        if (input === ".") { setPlaying(false); setFrame(f => (f + 1) % Math.max(1, media.frames.length)); return true; }
        if (input === ",") { setPlaying(false); setFrame(f => (f - 1 + media.frames.length) % Math.max(1, media.frames.length)); return true; }
    }, !!media);

    // Rendering a frame is the slow part: keep the lines per frame for the current size.
    const cache = useRef({ key: "", lines: new Map() });
    const box = media ? fitCells(media.width, media.height, cols, rows) : null;
    const sizeKey = box ? `${box.cols}x${box.rows}` : "";
    if (cache.current.key !== sizeKey) cache.current = { key: sizeKey, lines: new Map() };

    const status = !media ? "" : [
        kind === "video" ? "video" : kind === "svg" ? "SVG" : `${media.width}×${media.height}`,
        animated ? `${playing ? "▶" : "❚❚"} frame ${Math.min(frame, count - 1) + 1}/${count}${kind === "video" && decoding.current ? "…" : ""}` : "",
    ].filter(Boolean).join("  ·  ");
    useEffect(() => { onInfo(status); }, [status]); // eslint-disable-line
    useEffect(() => () => onInfo(""), []); // eslint-disable-line

    if (state.loading) return html`<${Loading} height=${height} label=${kind === "video" ? "Decoding video" : "Rendering image"} />`;
    if (state.error) return html`<${Box} height=${height} alignItems="center" justifyContent="center"><${Lines} lines=${[c.muted(state.error.message || String(state.error))]} width=${Math.min(width, 90)} /><//>`;

    const i = Math.min(frame, count - 1);
    let lines = cache.current.lines.get(i);
    if (!lines) {
        lines = imageToLines(media.frames[i].image, box.cols, box.rows);
        cache.current.lines.set(i, lines);
        if (cache.current.lines.size > 120) cache.current.lines.delete(cache.current.lines.keys().next().value);
    }
    const left = " ".repeat(Math.max(0, Math.floor((width - box.cols) / 2)));
    const top = Math.max(0, Math.floor((height - box.rows) / 2));
    const out = Array.from({ length: height }, (_, r) => r >= top && r < top + box.rows ? left + lines[r - top] : "");
    return html`<${Lines} lines=${out.map(l => l || pad("", 1))} width=${width} />`;
}
