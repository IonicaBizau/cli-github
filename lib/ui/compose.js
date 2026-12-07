import { Box, Text } from "ink";
import { html, TextArea, Lines, Spinner } from "./core.js";
import { renderMarkdown } from "../render/markdown.js";
import { c } from "./theme.js";
import { pad, trunc, stringWidth } from "../util.js";

// A framed Markdown editor with a preview mode. The parent owns the keys that submit or cancel.
export function Composer({ label, value, onChange, focus = true, preview = false, busy = false, error = null, width, height, placeholder, hints }) {
    const inner = width - 4;
    const border = focus ? c.accent : c.border;
    const tab = (name, on) => on ? c.bold(c.bgHex("#30363d")(c.fg(` ${name} `))) : c.muted(` ${name} `);
    const mode = tab("Write", !preview) + tab("Preview", preview);
    const title = " " + c.bold(c.fg(label)) + "  " + mode + " ";
    const top = border("╭─") + title + border("─".repeat(Math.max(0, width - 3 - stringWidth(title))) + "╮");
    const bottom = border("╰" + "─".repeat(width - 2) + "╯");
    const bodyH = Math.max(1, height - 3);
    let body;
    if (preview) {
        const md = value.trim() ? renderMarkdown(value, inner) : [c.subtle("Nothing to preview.")];
        body = html`<${Lines} width=${inner} lines=${Array.from({ length: bodyH }, (_, i) => md[i] || "")} />`;
    } else {
        body = html`<${TextArea} value=${value} onChange=${onChange} focus=${focus} disabled=${busy} width=${inner} height=${bodyH} placeholder=${placeholder} />`;
    }
    const side = html`<${Lines} width=${1} lines=${Array(bodyH).fill(border("│"))} />`;
    const status = busy ? null : error ? c.red("✕ " + error) : c.subtle(hints || "ctrl+s submit  ·  ctrl+p preview  ·  esc cancel");
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Lines} width=${width} lines=${[top]} />
        <${Box} height=${bodyH}>${side}<${Text}> <//>${body}<${Text}> <//>${side}<//>
        <${Lines} width=${width} lines=${[bottom]} />
        <${Box} paddingLeft=${1} height=${1}>${busy ? html`<${Spinner} label="Posting" />` : html`<${Text}>${trunc(status, width - 2)}<//>`}<//>
    <//>`;
}
