import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { Box, Text, useInput } from "ink";
import htm from "htm";
import { c, colors } from "./theme.js";
import { pad, trunc, stringWidth } from "../util.js";

export const html = htm.bind(React.createElement);

// App wide context: { client, me, width, height, navigate, back, notify, layer, lock, setMeta }
// layer is "view" unless an overlay or text input holds the keyboard (see lock()).
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

// Key handler for views. App dispatches each key to every registered handler;
// returning true marks the key as consumed so global shortcuts skip it.
// Handlers don't run while an overlay or a text input owns the keyboard.
export function useKeys(handler, active = true) {
    const { registerKeys } = useApp();
    const ref = useRef(handler);
    ref.current = handler;
    useEffect(() => {
        if (!active) return;
        return registerKeys((input, key) => ref.current(input, key));
    }, [active]); // eslint-disable-line
}

// Declares the title / url / key hints that the header and footer show for the current view.
export function useMeta(meta, deps = []) {
    const { setMeta } = useApp();
    useEffect(() => { setMeta(meta); }, deps); // eslint-disable-line
}

// Cached async data loading. `key` identifies the data; null key skips loading.
export function useData(key, fn) {
    const { client } = useApp();
    const [state, setState] = useState({ loading: !!key, data: null, error: null });
    const [nonce, setNonce] = useState(0);
    const force = useRef(false);
    useEffect(() => {
        if (!key) return;
        let alive = true;
        setState(s => ({ ...s, loading: true, error: null }));
        client.cached(key, fn, { force: force.current })
            .then(data => alive && setState({ loading: false, data, error: null }))
            .catch(error => alive && setState({ loading: false, data: null, error }));
        force.current = false;
        return () => { alive = false; };
    }, [key, nonce]); // eslint-disable-line
    const reload = useCallback(() => { force.current = true; setNonce(n => n + 1); }, []);
    return { ...state, reload, setData: data => setState(s => ({ ...s, data })) };
}

// Global refresh hook: views register their reload function for the "r" key.
export function useRefresh(reload) {
    const { refreshRef } = useApp();
    const fn = useRef(reload);
    fn.current = reload;
    useEffect(() => {
        const handler = () => fn.current();
        refreshRef.current = handler;
        return () => { if (refreshRef.current === handler) refreshRef.current = null; };
    }, []); // eslint-disable-line
}

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
export function Spinner({ label = "Loading" }) {
    const [i, setI] = useState(0);
    useEffect(() => {
        const t = setInterval(() => setI(x => (x + 1) % FRAMES.length), 80);
        return () => clearInterval(t);
    }, []);
    return html`<${Text}>${c.accent(FRAMES[i])} ${c.muted(label + "…")}<//>`;
}

export function Loading({ label, height }) {
    return html`<${Box} height=${height} alignItems="center" justifyContent="center" flexGrow=${1}>
        <${Spinner} label=${label} />
    <//>`;
}

export function ErrorView({ error, height }) {
    const msg = error?.status === 404 ? "Not found." : error?.message || String(error);
    return html`<${Box} height=${height} flexDirection="column" alignItems="center" justifyContent="center" flexGrow=${1}>
        <${Text}>${c.red("✕ ")}${c.fg(msg)}<//>
        <${Text}>${c.muted("Press r to retry, esc to go back.")}<//>
    <//>`;
}

// Renders pre-built lines. Each line must already fit the width.
export function Lines({ lines, width }) {
    return html`<${Box} flexDirection="column" width=${width}>
        ${lines.map((l, i) => html`<${Text} key=${i} wrap="truncate">${l || " "}<//>`)}
    <//>`;
}

function scrollbar(height, total, offset) {
    if (total <= height) return Array(height).fill(" ");
    const size = Math.max(1, Math.round(height * height / total));
    const pos = Math.round((height - size) * offset / Math.max(1, total - height));
    return Array.from({ length: height }, (_, i) => i >= pos && i < pos + size ? c.muted("┃") : c.border("│"));
}

// Scrollable block of lines (README, file contents, diffs...).
export function ScrollView({ lines, height, width, active = true, onKey }) {
    const [offset, setOffset] = useState(0);
    const max = Math.max(0, lines.length - height);
    useEffect(() => { if (offset > max) setOffset(max); }, [max]); // eslint-disable-line
    useKeys((input, key) => {
        if (onKey && onKey(input, key) === true) return true;
        const page = Math.max(1, height - 2);
        if (key.downArrow || input === "j") setOffset(o => Math.min(max, o + 1));
        else if (key.upArrow || input === "k") setOffset(o => Math.max(0, o - 1));
        else if (key.pageDown || input === " " || (key.ctrl && input === "d")) setOffset(o => Math.min(max, o + page));
        else if (key.pageUp || (key.ctrl && input === "u")) setOffset(o => Math.max(0, o - page));
        else if (input === "g" || key.home) setOffset(0);
        else if (input === "G" || key.end) setOffset(max);
    }, active);
    const visible = lines.slice(offset, offset + height);
    const bar = scrollbar(height, lines.length, offset);
    const inner = width - 2;
    const out = Array.from({ length: height }, (_, i) => pad(visible[i] ?? "", inner) + " " + bar[i]);
    return html`<${Lines} lines=${out} width=${width} />`;
}

// Selectable list. renderItem(item, { selected, width, index }) returns an array of `itemHeight` lines.
export function List({ items, height, width, renderItem, itemHeight = 1, onSelect, onKey, active = true, empty = "Nothing here.", initial = 0, onChange }) {
    const [sel, setSel] = useState(Math.min(initial, Math.max(0, items.length - 1)));
    const topRef = useRef(0);
    const perPage = Math.max(1, Math.floor(height / itemHeight));
    useEffect(() => { if (sel >= items.length) setSel(Math.max(0, items.length - 1)); }, [items.length]); // eslint-disable-line
    useEffect(() => { onChange && onChange(items[sel], sel); }, [sel, items]); // eslint-disable-line

    let t = topRef.current;
    if (sel < t) t = sel;
    if (sel >= t + perPage) t = sel - perPage + 1;
    t = Math.max(0, Math.min(t, Math.max(0, items.length - perPage)));
    topRef.current = t;

    useKeys((input, key) => {
        if (onKey && onKey(input, key, items[sel], sel) === true) return true;
        if (!items.length) return;
        const move = d => setSel(s => Math.max(0, Math.min(items.length - 1, s + d)));
        if (key.downArrow || input === "j") move(1);
        else if (key.upArrow || input === "k") move(-1);
        else if (key.pageDown || input === " " || (key.ctrl && input === "d")) move(perPage);
        else if (key.pageUp || (key.ctrl && input === "u")) move(-perPage);
        else if (input === "g" || key.home) setSel(0);
        else if (input === "G" || key.end) setSel(items.length - 1);
        else if (key.return && onSelect) onSelect(items[sel], sel);
    }, active);

    if (!items.length) {
        return html`<${Box} height=${height} width=${width} alignItems="center" justifyContent="center"><${Text}>${c.muted(empty)}<//><//>`;
    }
    const inner = width - 2;
    const lines = [];
    items.slice(t, t + perPage).forEach((item, i) => {
        const index = t + i;
        const selected = index === sel;
        const rendered = renderItem(item, { selected, width: inner - 2, index });
        for (let k = 0; k < itemHeight; k++) {
            const marker = selected ? (k === 0 ? c.accent("▌ ") : c.accent("▌ ")) : "  ";
            const body = pad(rendered[k] ?? "", inner - 2);
            lines.push(marker + (selected ? c.sel(body) : body));
        }
    });
    const bar = scrollbar(height, items.length * itemHeight, t * itemHeight);
    const out = Array.from({ length: height }, (_, i) => pad(lines[i] ?? "", inner) + " " + bar[i]);
    return html`<${Lines} lines=${out} width=${width} />`;
}

// Tab bar. tabs: [{ key, label, count }]
export function useTabs(tabs, initial) {
    const [active, setActive] = useState(Math.max(0, tabs.findIndex(t => t.key === initial)));
    useKeys((input, key) => {
        if (key.tab && !key.shift || key.rightArrow || input === "l" || input === "]") setActive(a => (a + 1) % tabs.length);
        else if (key.tab && key.shift || key.leftArrow || input === "h" || input === "[") setActive(a => (a - 1 + tabs.length) % tabs.length);
        else if (/^[1-9]$/.test(input) && Number(input) <= tabs.length) setActive(Number(input) - 1);
    });
    return [tabs[active]?.key, setActive, active];
}

export function TabBar({ tabs, active, width }) {
    let line = "";
    tabs.forEach((t, i) => {
        const count = hasCount(t) ? " " + c.subtle(String(t.count)) : "";
        const label = ` ${t.label}${count} `;
        line += i === active ? chalkTabActive(label) : c.muted(label);
        line += " ";
    });
    const under = tabs.map((t, i) => {
        const count = hasCount(t) ? " " + String(t.count) : "";
        const w = stringWidth(` ${t.label}${count} `);
        return (i === active ? c.orange("━".repeat(w)) : c.border("─".repeat(w))) + c.border("─");
    }).join("");
    return html`<${Lines} width=${width} lines=${[trunc(line, width), trunc(under + c.border("─".repeat(Math.max(0, width - stringWidth(under)))), width)]} />`;
}
const chalkTabActive = s => c.bold(c.fg(s));
const hasCount = t => t.count !== undefined && t.count !== null && t.count !== 0 && t.count !== "0";

// Single line text input.
export function TextInput({ value, onChange, onSubmit, onCancel, placeholder = "", mask, width = 40, focus = true }) {
    const { lock } = useApp();
    useEffect(() => focus ? lock() : undefined, [focus]); // eslint-disable-line
    useInput((input, key) => {
        if (key.escape) return onCancel && onCancel();
        if (key.return) return onSubmit && onSubmit(value);
        if (key.backspace || key.delete) return onChange(value.slice(0, -1));
        if (key.ctrl && input === "u") return onChange("");
        if (key.ctrl && input === "w") return onChange(value.replace(/\S+\s*$/, ""));
        if (key.tab || key.upArrow || key.downArrow || key.leftArrow || key.rightArrow || key.ctrl || key.meta) return;
        if (input) onChange(value + input.replace(/[\r\n]/g, ""));
    }, { isActive: focus });
    const shown = mask ? mask.repeat(value.length) : value;
    const visible = shown.length > width - 2 ? "…" + shown.slice(-(width - 3)) : shown;
    const body = value ? c.fg(visible) : c.subtle(placeholder);
    return html`<${Text}>${body}${focus ? c.accent("▏") : ""}<//>`;
}

export function Badge({ text, color = colors.accent }) {
    return html`<${Text}>${c.hex(color)("[" + text + "]")}<//>`;
}
