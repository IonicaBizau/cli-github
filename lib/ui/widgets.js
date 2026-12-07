import React, { useEffect, useRef, useState } from "react";
import { Box, Text } from "ink";
import { html, useApp, List, Loading, ErrorView, Lines, useRefresh } from "./core.js";
import { fetchAvatar } from "../render/avatar.js";
import { c } from "./theme.js";

const pageCache = new Map();

// A List backed by a paginated endpoint. fetchPage(page) resolves to an array
// (or { items, total, more }). More pages are fetched as the selection nears the end.
export function ResourceList({ cacheKey, fetchPage, perPage = 30, height, width, renderItem, itemHeight = 2, onSelect, onKey, onChange, active = true, empty, onTotal }) {
    const { client } = useApp();
    const cached = pageCache.get(cacheKey);
    const [state, setState] = useState(cached || { items: [], page: 0, done: false, loading: true, error: null });
    const loadingRef = useRef(null);
    const stateRef = useRef(state);
    stateRef.current = state;

    const keyRef = useRef(cacheKey);
    keyRef.current = cacheKey;

    const load = async (page, reset) => {
        if (loadingRef.current === cacheKey) return;
        const key = cacheKey;
        loadingRef.current = key;
        setState(s => ({ ...s, loading: true, error: null }));
        try {
            let res = await fetchPage(page, client);
            if (keyRef.current !== key) return;
            let total, more;
            if (res && !Array.isArray(res)) { total = res.total; more = res.more; res = res.items; }
            if (total !== undefined && onTotal) onTotal(total);
            setState(s => {
                const items = reset ? res : s.items.concat(res);
                const next = { items, page, done: more === undefined ? res.length < perPage : !more, loading: false, error: null };
                pageCache.set(key, next);
                return next;
            });
        } catch (error) {
            if (keyRef.current === key) setState(s => ({ ...s, loading: false, error }));
        } finally {
            if (loadingRef.current === key) loadingRef.current = null;
        }
    };

    useEffect(() => {
        const hit = pageCache.get(cacheKey);
        if (hit) setState(hit);
        else { setState({ items: [], page: 0, done: false, loading: true, error: null }); load(1, true); }
    }, [cacheKey]); // eslint-disable-line

    const reload = () => { pageCache.delete(cacheKey); load(1, true); };
    useRefresh(reload);

    if (state.error && !state.items.length) return html`<${ErrorView} error=${state.error} height=${height} />`;
    if (state.loading && !state.items.length) return html`<${Loading} height=${height} />`;

    const listHeight = height - 1;
    const status = state.loading ? c.muted(" loading more…")
        : state.error ? c.red(" " + state.error.message)
        : c.subtle(` ${state.items.length}${state.done ? "" : "+"} item${state.items.length === 1 && state.done ? "" : "s"}`);
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${List}
            items=${state.items} height=${listHeight} width=${width} itemHeight=${itemHeight}
            renderItem=${renderItem} onSelect=${onSelect} onKey=${onKey} active=${active} empty=${empty}
            onChange=${(item, i) => {
                onChange && onChange(item, i);
                const s = stateRef.current;
                if (!s.done && !s.loading && i >= s.items.length - 4) load(s.page + 1);
            }}
        />
        <${Text} wrap="truncate">${status}<//>
    <//>`;
}

export function invalidatePages(prefix) {
    for (const k of pageCache.keys()) if (k.startsWith(prefix)) pageCache.delete(k);
}

export function Avatar({ url, cols = 16, rows = 8 }) {
    const [lines, setLines] = useState(null);
    useEffect(() => {
        let alive = true;
        if (!url) return;
        fetchAvatar(url, cols, rows).then(l => alive && setLines(l)).catch(() => alive && setLines([]));
        return () => { alive = false; };
    }, [url, cols, rows]);
    const out = lines && lines.length ? lines : Array.from({ length: rows }, (_, i) => i === Math.floor(rows / 2) ? c.subtle(" ".repeat(Math.floor(cols / 2) - 1) + "◌") : "");
    return html`<${Lines} lines=${out} width=${cols} />`;
}
