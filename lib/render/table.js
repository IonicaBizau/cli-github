import { c } from "../ui/theme.js";
import { pad, stringWidth, trunc } from "../util.js";

// RFC 4180 style parser: quoted fields may hold delimiters, newlines and "" escapes.
export function parseDelimited(text, delimiter = ",", maxRows = Infinity) {
    const rows = [];
    let row = [], field = "", quoted = false, i = 0;
    text = text.replace(/^﻿/, "");
    while (i < text.length && rows.length < maxRows) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
                quoted = false;
            } else field += ch;
            i++;
            continue;
        }
        if (ch === '"' && field === "") quoted = true;
        else if (ch === delimiter) { row.push(field); field = ""; }
        else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && text[i + 1] === "\n") i++;
            row.push(field); rows.push(row); row = []; field = "";
        } else field += ch;
        i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
}

const NUMERIC = /^\s*[-+]?(\d[\d,_]*)?(\.\d+)?([eE][-+]?\d+)?%?\s*$/;
const isNumeric = s => s !== "" && NUMERIC.test(s) && /\d/.test(s);

const MAX_ROWS = 10000;
const MAX_COL = 40;

// Renders CSV / TSV text as an aligned table. Returns { gutter, body, rows, cols, truncated }:
// gutter holds the row numbers, body the table lines (which may be wider than the screen).
export function renderTable(text, delimiter = ",") {
    const rows = parseDelimited(text, delimiter, MAX_ROWS + 1);
    const truncated = rows.length > MAX_ROWS;
    if (truncated) rows.length = MAX_ROWS;
    const ncols = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const cells = rows.map(r => Array.from({ length: ncols }, (_, i) => String(r[i] ?? "").replace(/\r?\n/g, "⏎").replace(/\t/g, " ")));
    const numeric = Array.from({ length: ncols }, (_, i) => {
        const vals = cells.slice(1).map(r => r[i]).filter(Boolean);
        return vals.length > 0 && vals.filter(isNumeric).length / vals.length > 0.8;
    });
    const widths = Array.from({ length: ncols }, (_, i) => Math.min(MAX_COL, Math.max(1, ...cells.map(r => stringWidth(r[i])))));
    const sep = c.border(" │ ");
    const line = (r, style) => r.map((v, i) => style(pad(trunc(v, widths[i]), widths[i], numeric[i] ? "right" : "left"))).join(sep);
    const gw = String(Math.max(1, cells.length - 1)).length;
    const gutter = [], body = [];
    cells.forEach((r, i) => {
        if (i === 0) {
            gutter.push(" ".repeat(gw));
            body.push(line(r, v => c.bold(c.accent(v))));
            gutter.push(c.border("─".repeat(gw)));
            body.push(c.border(widths.map(w => "─".repeat(w)).join("─┼─")));
        } else {
            gutter.push(c.subtle(pad(String(i), gw, "right")));
            body.push(line(r, v => c.fg(v)));
        }
    });
    return { gutter: gutter.map(g => g + c.border(" │ ")), body, rows: Math.max(0, cells.length - 1), cols: ncols, truncated };
}
