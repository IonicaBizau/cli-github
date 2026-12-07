import { useState } from "react";
import { Box } from "ink";
import { html, useApp, useMeta, useData, ScrollView, Loading, ErrorView, Lines, useKeys, useRefresh } from "../core.js";
import { renderCodeFile } from "../../render/code.js";
import { renderMarkdown } from "../../render/markdown.js";
import { c } from "../theme.js";
import { bytes, trunc, copyToClipboard } from "../../util.js";
import { enc } from "../../api.js";

const MAX = 1024 * 1024;

export default function File({ owner, repo, path, ref, size, width, height }) {
    const { client, notify } = useApp();
    const isMd = /\.(md|markdown|mdx)$/i.test(path);
    const [rendered, setRendered] = useState(isMd);
    const tooBig = size > MAX;
    const d = useData(tooBig ? null : `file:${owner}/${repo}:${ref}:${path}`, async () => {
        const buf = await client.get(`/repos/${owner}/${repo}/contents/${enc(path)}`, { query: { ref }, accept: "application/vnd.github.raw", raw: "buffer" });
        const binary = buf.subarray(0, 8000).includes(0);
        return { binary, text: binary ? "" : buf.toString("utf8"), size: buf.length };
    });
    useRefresh(d.reload);
    const url = `https://github.com/${owner}/${repo}/blob/${ref}/${path}`;
    useMeta({
        title: path.split("/").pop(), url,
        hints: [["j/k", "scroll"], ["g/G", "top/bottom"], ...(isMd ? [["m", rendered ? "raw" : "rendered"]] : []), ["c", "copy contents"]],
    }, [path, rendered]);
    useKeys(input => {
        if (input === "m" && isMd) { setRendered(r => !r); return true; }
        if (input === "c" && d.data?.text) {
            copyToClipboard(d.data.text).then(ok => notify(ok ? "Copied file contents" : "No clipboard tool found", ok ? "success" : "error"));
            return true;
        }
    });

    const header = " " + c.accent(`${owner}/${repo}`) + c.muted(" ⎇ " + ref + " / ") + c.bold(c.fg(path))
        + (d.data ? c.subtle("  ·  " + bytes(d.data.size) + "  ·  " + d.data.text.split("\n").length + " lines") : "");
    let body;
    if (tooBig) body = html`<${Box} height=${height - 2} alignItems="center" justifyContent="center"><${Lines} lines=${[c.muted(`This file is ${bytes(size)}. Press o to view it on GitHub.`)]} width=${60} /><//>`;
    else if (d.loading) body = html`<${Loading} height=${height - 2} label="Fetching file" />`;
    else if (d.error) body = html`<${ErrorView} error=${d.error} height=${height - 2} />`;
    else if (d.data.binary) body = html`<${Box} height=${height - 2} alignItems="center" justifyContent="center"><${Lines} lines=${[c.muted("Binary file not shown. Press o to view it on GitHub.")]} width=${60} /><//>`;
    else {
        const lines = rendered && isMd
            ? ["", ...renderMarkdown(d.data.text, width - 6).map(l => "  " + l)]
            : renderCodeFile(d.data.text, path, width).map(l => trunc(l, width - 2));
        body = html`<${ScrollView} key=${String(rendered)} lines=${lines} width=${width} height=${height - 2} />`;
    }
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Lines} width=${width} lines=${[trunc(header, width), c.border("─".repeat(width))]} />
        ${body}
    <//>`;
}
