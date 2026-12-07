import { marked } from "marked";
import { c, colors } from "../ui/theme.js";
import { wrap, pad, stringWidth, emojify, trunc } from "../util.js";
import { highlightCode } from "./code.js";
import chalk from "chalk";

const decode = s => String(s ?? "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

const stripHtml = s => decode(String(s ?? "")
    .replace(/<img[^>]*alt=["']([^"']*)["'][^>]*>/gi, (m, alt) => alt ? `[${alt}]` : "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|h\d|li|ul|ol|table|tr|details|summary)[^>]*>/gi, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, ""));

function inline(tokens = []) {
    let out = "";
    for (const t of tokens) {
        switch (t.type) {
            case "strong": out += chalk.bold(inline(t.tokens)); break;
            case "em": out += chalk.italic(inline(t.tokens)); break;
            case "del": out += chalk.strikethrough(inline(t.tokens)); break;
            case "codespan": out += c.code(` ${decode(t.text)} `); break;
            case "br": out += "\n"; break;
            case "link": {
                const text = inline(t.tokens);
                const plain = text.replace(/\x1b\[[0-9;]*m/g, "");
                out += c.accent.underline(text || t.href);
                if (t.href && plain !== t.href && !t.href.startsWith("#")) out += c.subtle(` ‹${t.href}›`);
                break;
            }
            case "image": out += c.purple(`▣ ${t.text || "image"}`); break;
            case "html": out += stripHtml(t.raw).replace(/\n+/g, " "); break;
            case "escape": out += t.text; break;
            case "text": out += t.tokens ? inline(t.tokens) : emojify(decode(t.text)); break;
            default: out += decode(t.raw || "");
        }
    }
    return out;
}

function renderTable(t, width) {
    const cells = [t.header.map(h => inline(h.tokens)), ...t.rows.map(r => r.map(cell => inline(cell.tokens)))];
    const cols = t.header.length;
    const natural = Array.from({ length: cols }, (_, i) => Math.max(3, ...cells.map(r => stringWidth(r[i] || ""))));
    const avail = width - (cols * 3 + 1);
    let widths = natural;
    const total = natural.reduce((a, b) => a + b, 0);
    if (total > avail) {
        widths = natural.map(w => Math.max(3, Math.floor(w / total * avail)));
    }
    const line = (l, m, r) => c.border(l + widths.map(w => "─".repeat(w + 2)).join(m) + r);
    const row = (r, head) => c.border("│") + r.map((cell, i) => " " + pad(head ? chalk.bold(cell) : cell, widths[i], t.align[i] === "right" ? "right" : t.align[i] === "center" ? "center" : "left") + " ").join(c.border("│")) + c.border("│");
    const out = [line("┌", "┬", "┐"), row(cells[0], true), line("├", "┼", "┤")];
    for (const r of cells.slice(1)) out.push(row(r));
    out.push(line("└", "┴", "┘"));
    return out;
}

function blocks(tokens, width, ctx = {}) {
    const out = [];
    const push = lines => out.push(...lines);
    const gap = () => { if (out.length && out[out.length - 1] !== "") out.push(""); };

    for (const t of tokens) {
        switch (t.type) {
            case "space": break;
            case "heading": {
                gap();
                const text = inline(t.tokens);
                const styles = [null,
                    s => chalk.bold(c.accent(s)),
                    s => chalk.bold(c.accent(s)),
                    s => chalk.bold(c.cyan(s)),
                    s => chalk.bold(s),
                    s => chalk.bold(c.muted(s)),
                    s => c.muted(s)];
                const prefix = t.depth <= 2 ? "" : c.subtle("#".repeat(t.depth) + " ");
                push(wrap(prefix + styles[t.depth](text), width));
                if (t.depth <= 2) push([c.border((t.depth === 1 ? "━" : "─").repeat(Math.min(width, Math.max(stringWidth(text), 20))))]);
                out.push("");
                break;
            }
            case "paragraph": {
                const text = inline(t.tokens).replace(/\n{2,}/g, "\n").trim();
                if (text) { push(wrap(text, width, { trim: true })); out.push(""); }
                break;
            }
            case "text": {
                push(wrap(t.tokens ? inline(t.tokens) : emojify(decode(t.text)), width, { trim: true }));
                break;
            }
            case "code": {
                const lines = highlightCode(t.text, t.lang).split("\n");
                const inner = width - 4;
                const label = t.lang ? c.subtle(` ${t.lang} `) : "";
                out.push(c.border("╭" + "─".repeat(Math.max(0, width - 2 - stringWidth(label) - 1))) + label + c.border("─╮"));
                for (const l of lines) {
                    for (const w of wrap(l, inner)) out.push(c.border("│ ") + pad(w, inner) + c.border(" │"));
                }
                out.push(c.border("╰" + "─".repeat(Math.max(0, width - 2)) + "╯"));
                out.push("");
                break;
            }
            case "blockquote": {
                const inner = blocks(t.tokens, width - 2, ctx);
                while (inner.length && inner[inner.length - 1] === "") inner.pop();
                push(inner.map(l => c.border("▌ ") + c.muted(l)));
                out.push("");
                break;
            }
            case "list": {
                t.items.forEach((item, i) => {
                    let bullet = t.ordered ? `${(Number(t.start) || 1) + i}.` : ["•", "◦", "▸"][(ctx.depth || 0) % 3];
                    if (item.task) bullet = item.checked ? c.green("✓") : c.muted("☐");
                    const indent = stringWidth(bullet) + 1;
                    const inner = blocks(item.tokens, width - indent, { ...ctx, depth: (ctx.depth || 0) + 1 })
                        .filter((l, idx, arr) => !(l === "" && (idx === arr.length - 1)));
                    inner.forEach((l, j) => out.push((j === 0 ? c.accent(bullet) + " " : " ".repeat(indent)) + l));
                });
                if (!ctx.depth) out.push("");
                break;
            }
            case "table": push(renderTable(t, width)); out.push(""); break;
            case "hr": push([c.border("─".repeat(width))]); out.push(""); break;
            case "html": {
                const text = stripHtml(t.raw).split("\n").map(s => s.trim()).filter(Boolean);
                if (text.length) { push(text.flatMap(s => wrap(s, width))); out.push(""); }
                break;
            }
            default:
                if (t.raw?.trim()) push(wrap(decode(t.raw), width));
        }
    }
    return out;
}

export function renderMarkdown(src, width) {
    width = Math.max(20, width);
    let tokens;
    try {
        tokens = marked.lexer(String(src ?? "").replace(/\r\n/g, "\n"), { gfm: true });
    } catch {
        return wrap(src, width);
    }
    const out = blocks(tokens, width);
    // Collapse runs of blank lines.
    const res = [];
    for (const l of out) {
        if (l.trim() === "" && res.length && res[res.length - 1].trim() === "") continue;
        res.push(trunc(l, width));
    }
    while (res.length && res[res.length - 1].trim() === "") res.pop();
    return res;
}
