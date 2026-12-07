import React, { useCallback, useEffect, useRef, useState } from "react";
import { Box, Text, useApp as useInkApp, useInput, useStdout } from "ink";
import { html, AppContext, TextInput, Lines, Spinner } from "./core.js";
import { c, LOGO } from "./theme.js";
import { pad, trunc, stringWidth, openUrl, copyToClipboard, parseTarget, loadEmojis } from "../util.js";
import { logout } from "../auth.js";

import Dashboard from "./views/dashboard.js";
import Profile from "./views/profile.js";
import Repo from "./views/repo.js";
import File from "./views/file.js";
import Issue from "./views/issue.js";
import Commit from "./views/commit.js";
import Search from "./views/search.js";
import Explore from "./views/explore.js";
import Notifications from "./views/notifications.js";
import Inbox from "./views/inbox.js";
import CreateRepo from "./views/create-repo.js";
import NewIssue from "./views/new-issue.js";
import Login from "./views/login.js";

const VIEWS = { dashboard: Dashboard, profile: Profile, repo: Repo, file: File, issue: Issue, commit: Commit, search: Search, explore: Explore, notifications: Notifications, inbox: Inbox, create: CreateRepo, "new-issue": NewIssue };

const NAV = [
    ["d", "Dashboard", "dashboard", {}],
    ["e", "Explore", "explore", {}],
    ["n", "Notifications", "notifications", {}],
    ["i", "Issues", "inbox", { kind: "issues" }],
    ["p", "Pulls", "inbox", { kind: "pulls" }],
];

const HELP = [
    ["Navigation", [
        ["↑ ↓  j k", "move / scroll"], ["⏎", "open"], ["esc  ⌫", "back"], ["< >", "back / forward in history"],
        ["⇥  ← →  h l  [ ]", "switch tabs"], ["1-9", "jump to tab"], ["g G", "top / bottom"], ["space  ctrl+d/u", "page down / up"],
    ]],
    ["Go to", [
        ["d", "dashboard"], ["e", "explore trending repos"], ["n", "notifications"], ["i", "your issues"], ["p", "your pull requests"],
        ["u", "your profile"], ["/", "search GitHub"], [":", "go to user, owner/repo or owner/repo#123"],
    ]],
    ["Actions", [
        ["o", "open in browser"], ["y", "copy URL"], ["r", "refresh"], ["C", "create a repository"],
        ["s", "star / unstar (repo)"], ["f", "follow / unfollow (profile)"], ["c", "copy clone command (repo)"],
        ["N", "new issue (repo, issue)"], ["c", "comment (issue, pull request)"],
        ["m / M", "mark read / all read (notifications)"], ["L", "log out"], ["q", "quit"],
    ]],
    ["File viewer", [
        ["m", "preview / source (Markdown, SVG, CSV)"], ["← →  h l", "scroll a CSV sideways"],
        ["space", "play / pause (GIF, video)"], [", .", "previous / next frame"],
    ]],
];

function useSize() {
    const { stdout } = useStdout();
    const [size, setSize] = useState({ width: stdout.columns || 100, height: stdout.rows || 30 });
    useEffect(() => {
        const on = () => setSize({ width: stdout.columns, height: stdout.rows });
        stdout.on("resize", on);
        return () => stdout.off("resize", on);
    }, [stdout]);
    return size;
}

function Header({ me, meta, rate, width, route, unread }) {
    const left = c.bold(c.fg(" ◉ GitHub ")) + c.border("│ ");
    const nav = NAV.map(([k, label, view, props]) => {
        const activeNav = route.view === view && (view !== "inbox" || route.props.kind === props.kind);
        const badge = view === "notifications" && unread ? c.accent("•") : "";
        return activeNav ? c.bold(c.accent(`${label}`)) + badge : c.muted(label) + badge;
    }).join(c.subtle("  "));
    const rateText = rate.remaining !== null ? (rate.remaining < 100 ? c.red : c.subtle)(`⚡${rate.remaining}`) + " " : "";
    const right = rateText + c.accent("@" + me.login) + " ";
    const line1 = left + nav;
    const gap = width - stringWidth(line1) - stringWidth(right);
    const top = gap > 1 ? line1 + " ".repeat(gap) + right : trunc(line1, width);
    const crumb = " " + c.subtle("› ") + c.fg(meta.title || "");
    return html`<${Lines} width=${width} lines=${[c.bgHex("#161b22")(pad(top, width)), trunc(crumb, width)]} />`;
}

function Footer({ meta, flash, width, canBack }) {
    if (flash) {
        const color = flash.type === "error" ? c.red : flash.type === "success" ? c.green : c.accent;
        const icon = flash.type === "error" ? "✕ " : flash.type === "success" ? "✓ " : "• ";
        return html`<${Lines} width=${width} lines=${[c.bgHex("#161b22")(pad(" " + color(icon + flash.message), width))]} />`;
    }
    const seen = new Set();
    const hints = [...(meta.hints || []), ...(canBack ? [["esc", "back"]] : []), ["o", "browser"], ["/", "search"], [":", "go to"], ["?", "help"], ["q", "quit"]]
        .filter(([k]) => !seen.has(k) && seen.add(k));
    let line = " ";
    for (const [k, label] of hints) {
        const part = c.accent(k) + " " + c.muted(label) + "   ";
        if (stringWidth(line + part) > width) break;
        line += part;
    }
    return html`<${Lines} width=${width} lines=${[c.bgHex("#161b22")(pad(line, width))]} />`;
}

function Help({ width, height, onClose }) {
    useInput(() => onClose());
    const section = ([title, keys]) => [c.bold(c.orange(title)), ...keys.map(([k, d]) => "  " + c.accent(pad(k, 18)) + c.fg(d)), ""];
    const twoCols = width >= 110;
    const colW = twoCols ? Math.floor((width - 12) / 2) : width - 8;
    let lines;
    if (twoCols) {
        const left = [...section(HELP[0]), ...section(HELP[1])];
        const right = [...section(HELP[2]), ...section(HELP[3])];
        lines = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => pad(left[i] || "", colW) + (right[i] || ""));
    } else {
        lines = HELP.flatMap(section);
    }
    lines = [c.bold(c.fg("Keyboard shortcuts")) + c.subtle("   — press any key to close"), "", ...lines];
    const w = twoCols ? colW * 2 : colW;
    return html`<${Box} width=${width} height=${height} alignItems="center" justifyContent="center">
        <${Box} borderStyle="round" borderColor="#58a6ff" paddingX=${2} flexDirection="column" width=${w + 6}>
            <${Lines} lines=${lines.slice(0, height - 2)} width=${w} />
        <//>
    <//>`;
}

function GoTo({ width, height, onSubmit, onClose }) {
    const [value, setValue] = useState("");
    const [error, setError] = useState(null);
    const w = Math.min(70, width - 4);
    return html`<${Box} width=${width} height=${height} alignItems="center" justifyContent="center" flexDirection="column">
        <${Box} borderStyle="round" borderColor="#58a6ff" paddingX=${1} flexDirection="column" width=${w}>
            <${Text}>${c.bold(c.fg("Go to"))} ${c.subtle("— user, owner/repo, owner/repo#123 or a GitHub URL")}<//>
            <${Box}>
                <${Text}>${c.accent("❯ ")}<//>
                <${TextInput} value=${value} onChange=${setValue} width=${w - 6} placeholder="torvalds  ·  facebook/react  ·  nodejs/node#1"
                    onCancel=${onClose}
                    onSubmit=${v => { const t = parseTarget(v); if (t) onSubmit(t); else setError("Couldn't understand that. Try user or owner/repo."); }} />
            <//>
            ${error ? html`<${Text}>${c.red(error)}<//>` : null}
        <//>
    <//>`;
}

function Main({ session, onLogout, start }) {
    const { client, user: me, readOnly = false } = session;
    const { exit } = useInkApp();
    const { width, height } = useSize();
    const [history, setHistory] = useState(() => {
        const stack = [{ view: "dashboard", props: {}, id: 0 }];
        if (start) stack.push({ ...start, id: -1 });
        return { stack, index: stack.length - 1 };
    });
    const [meta, setMetaState] = useState({});
    const [flash, setFlash] = useState(null);
    const [overlay, setOverlay] = useState(null);
    const [locks, setLocks] = useState(0);
    const [rate, setRate] = useState({ ...client.rate });
    const [unread, setUnread] = useState(false);
    const keyHandlers = useRef(new Set());
    const refreshRef = useRef(null);
    const nextId = useRef(1);
    const flashTimer = useRef(null);

    useEffect(() => client.onRate(r => setRate(r)), [client]);
    const [, setEmojiReady] = useState(false);
    useEffect(() => { loadEmojis(client).then(() => setEmojiReady(true)); }, [client]);
    useEffect(() => {
        if (readOnly) return;
        const check = () => client.get("/notifications", { query: { per_page: 1 } }).then(r => setUnread(r.length > 0)).catch(() => {});
        check();
        const t = setInterval(check, 60000);
        return () => clearInterval(t);
    }, [client]);

    const route = history.stack[history.index];

    const navigate = useCallback((view, props = {}, { replace } = {}) => {
        setHistory(h => {
            const entry = { view, props, id: nextId.current++ };
            if (replace) {
                const stack = h.stack.slice();
                stack[h.index] = entry;
                return { stack, index: h.index };
            }
            const stack = h.stack.slice(0, h.index + 1).concat(entry).slice(-100);
            return { stack, index: stack.length - 1 };
        });
        setMetaState({});
    }, []);
    const back = useCallback(() => setHistory(h => h.index > 0 ? { ...h, index: h.index - 1 } : h), []);
    const forward = useCallback(() => setHistory(h => h.index < h.stack.length - 1 ? { ...h, index: h.index + 1 } : h), []);
    const notify = useCallback((message, type = "info") => {
        setFlash({ message, type });
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(null), 3500);
    }, []);
    const lock = useCallback(() => {
        setLocks(n => n + 1);
        let done = false;
        return () => { if (!done) { done = true; setLocks(n => n - 1); } };
    }, []);
    const registerKeys = useCallback(fn => {
        keyHandlers.current.add(fn);
        return () => keyHandlers.current.delete(fn);
    }, []);
    const setMeta = useCallback(m => setMetaState(m), []);

    const layer = overlay || locks > 0 ? "locked" : "view";

    useInput((input, key) => {
        if (layer !== "view") return;
        let consumed = false;
        for (const fn of [...keyHandlers.current]) {
            if (fn(input, key) === true) consumed = true;
        }
        if (consumed) return;
        if (input === "q") return exit();
        if (key.escape || key.backspace || key.delete || input === "<") return back();
        if (input === ">") return forward();
        if (input === "?") return setOverlay("help");
        if (input === ":") return setOverlay("goto");
        if (input === "/") return navigate("search");
        if (input === "u") return navigate("profile", { login: me.login });
        if (readOnly && (input === "C" || input === "n" || input === "i" || input === "p")) return notify("Not available in view-as mode", "error");
        if (input === "C") return navigate("create");
        if (input === "L") { logout(); return onLogout(); }
        if (input === "r") { if (refreshRef.current) { client.invalidate(); refreshRef.current(); notify("Refreshing…"); } return; }
        if (input === "o") { if (meta.url) { openUrl(meta.url); notify("Opened " + meta.url); } return; }
        if (input === "y") {
            if (meta.url) copyToClipboard(meta.url).then(ok => notify(ok ? "Copied " + meta.url : meta.url, ok ? "success" : "info"));
            return;
        }
        const nav = NAV.find(([k]) => k === input);
        if (nav) navigate(nav[2], nav[3]);
    });

    const ctx = { client, me, readOnly, width, navigate, back, forward, notify, layer, lock, registerKeys, setMeta, refreshRef };
    const bodyH = Math.max(5, height - 1 - 3);
    const View = VIEWS[route.view] || Dashboard;

    let body;
    if (overlay === "help") body = html`<${Help} width=${width} height=${bodyH} onClose=${() => setOverlay(null)} />`;
    else if (overlay === "goto") body = html`<${GoTo} width=${width} height=${bodyH} onClose=${() => setOverlay(null)} onSubmit=${t => { setOverlay(null); navigate(t.view, t.props); }} />`;

    return html`<${AppContext.Provider} value=${ctx}>
        <${Box} flexDirection="column" width=${width} height=${height - 1}>
            <${Header} me=${me} meta=${meta} rate=${rate} width=${width} route=${route} unread=${unread} />
            <${Box} height=${bodyH} width=${width} flexDirection="column" overflow="hidden">
                ${body || null}
                <${Box} display=${body ? "none" : "flex"} flexDirection="column" height=${bodyH} width=${width}>
                    <${View} key=${route.id} ...${route.props} width=${width} height=${bodyH} />
                <//>
            <//>
            <${Footer} meta=${meta} flash=${flash} width=${width} canBack=${history.index > 0} />
        <//>
    <//>`;
}

export function Splash({ message = "Signing in" }) {
    const { width, height } = useSize();
    return html`<${Box} width=${width} height=${height - 1} flexDirection="column" alignItems="center" justifyContent="center">
        <${Lines} lines=${[...LOGO.map(l => c.fg(l)), "", c.bold(c.fg("CLI GitHub")), ""]} width=${14} />
        <${Spinner} label=${message} />
    <//>`;
}

export default function App({ initial, initialError, start }) {
    const { width, height } = useSize();
    const [session, setSession] = useState(initial);
    if (!session) {
        return html`<${Login} width=${width} height=${height - 1} reason=${initialError} onLogin=${setSession} />`;
    }
    return html`<${Main} session=${session} start=${start} onLogout=${() => setSession(null)} />`;
}
