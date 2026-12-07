import { useEffect, useState } from "react";
import { Box } from "ink";
import chalk from "chalk";
import { html, useApp, useMeta, useTabs, TabBar, useData, ScrollView, Loading, ErrorView, Lines, List, useKeys, useRefresh } from "../core.js";
import { ResourceList } from "../widgets.js";
import { issueLines, userLine } from "../../render/items.js";
import { renderMarkdown } from "../../render/markdown.js";
import { c, langColor } from "../theme.js";
import { num, trunc, emojify, timeAgo, spread, bytes, pad, copyToClipboard, routeFromUrl } from "../../util.js";
import { enc } from "../../api.js";

function languageBar(langs, width) {
    const entries = Object.entries(langs || {});
    const total = entries.reduce((a, [, v]) => a + v, 0);
    if (!total) return [];
    let bar = "", used = 0;
    entries.forEach(([name, v], i) => {
        const w = i === entries.length - 1 ? width - used : Math.round(v / total * width);
        if (w > 0) { bar += chalk.hex(langColor(name))("▆".repeat(w)); used += w; }
    });
    const legend = entries.slice(0, 6).map(([name, v]) =>
        chalk.hex(langColor(name))("● ") + c.fg(name) + " " + c.muted((v / total * 100).toFixed(1) + "%")).join("   ");
    return [bar, trunc(legend, width)];
}

function Header({ repo, langs, starred, width }) {
    const w = width - 4;
    const vis = repo.private ? c.orange("[private]") : c.muted("[public]");
    const extra = [
        repo.fork && repo.parent ? c.subtle("forked from ") + c.accent(repo.parent.full_name) : "",
        repo.archived ? c.yellow("[archived]") : "",
        repo.is_template ? c.subtle("[template]") : "",
    ].filter(Boolean).join("  ");
    const stats = [
        (starred ? c.yellow("★ starred ") : c.yellow("★ ")) + c.bold(num(repo.stargazers_count)),
        c.muted("⑂ ") + c.bold(num(repo.forks_count)),
        c.muted("◎ ") + c.bold(num(repo.subscribers_count)),
        c.green("◉ ") + c.bold(num(repo.open_issues_count)) + c.muted(" open"),
        repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? c.muted("§ " + repo.license.spdx_id) : "",
        c.muted("⎇ " + repo.default_branch),
        c.subtle("updated " + timeAgo(repo.pushed_at)),
    ].filter(Boolean).join(c.subtle("  ·  "));
    const lines = [
        c.muted(repo.owner.login + " / ") + c.bold(c.accent(repo.name)) + "  " + vis + (extra ? "  " + extra : ""),
        repo.description ? c.fg(emojify(repo.description)) : c.subtle("No description provided."),
        stats,
        [repo.homepage ? c.accent("🔗 " + repo.homepage) : "", ...(repo.topics || []).slice(0, 8).map(t => chalk.bgHex("#0d2847").hex("#58a6ff")(` ${t} `))].filter(Boolean).join(" "),
        ...languageBar(langs, w),
    ];
    return html`<${Box} paddingLeft=${2} paddingTop=${1} height=${lines.length + 1}><${Lines} lines=${lines.map(l => trunc(l, w))} width=${w} /><//>`;
}

function Readme({ owner, repo, width, height }) {
    const { client } = useApp();
    const d = useData(`readme:${owner}/${repo}`, () =>
        client.get(`/repos/${owner}/${repo}/readme`, { accept: "application/vnd.github.raw", raw: true }).catch(e => { if (e.status === 404) return null; throw e; }));
    useRefresh(d.reload);
    if (d.loading) return html`<${Loading} height=${height} label="Fetching README" />`;
    if (d.error) return html`<${ErrorView} error=${d.error} height=${height} />`;
    const lines = d.data ? ["", ...renderMarkdown(d.data, width - 6).map(l => "  " + l)] : ["", c.muted("  This repository has no README.")];
    return html`<${ScrollView} lines=${lines} width=${width} height=${height} />`;
}

function fileIcon(e) {
    if (e.type === "dir") return c.accent("▸");
    if (e.type === "submodule") return c.purple("◈");
    if (e.type === "symlink") return c.cyan("→");
    const ext = e.name.split(".").pop().toLowerCase();
    const colorFor = { js: "#f1e05a", mjs: "#f1e05a", ts: "#3178c6", tsx: "#3178c6", py: "#3572A5", go: "#00ADD8", rs: "#dea584", rb: "#701516", md: "#58a6ff", json: "#cbcb41", yml: "#cb171e", yaml: "#cb171e", css: "#563d7c", html: "#e34c26", sh: "#89e051", java: "#b07219", c: "#555555", cpp: "#f34b7d", lock: "#6e7681" };
    return chalk.hex(colorFor[ext] || "#8b949e")("•");
}

function Code({ owner, repo, branch, width, height, initialPath = "" }) {
    const { client, navigate } = useApp();
    const [path, setPath] = useState(initialPath);
    const [lastCommit, setLastCommit] = useState(null);
    const d = useData(`tree:${owner}/${repo}:${branch}:${path}`, () => client.get(`/repos/${owner}/${repo}/contents/${enc(path)}`, { query: { ref: branch } }));
    useRefresh(d.reload);
    useEffect(() => {
        let alive = true;
        setLastCommit(null);
        client.cached(`lastcommit:${owner}/${repo}:${branch}:${path}`, () => client.get(`/repos/${owner}/${repo}/commits`, { query: { sha: branch, path: path || undefined, per_page: 1 } }))
            .then(r => alive && setLastCommit(r[0] || null)).catch(() => {});
        return () => { alive = false; };
    }, [path]); // eslint-disable-line

    const up = () => setPath(p => p.split("/").slice(0, -1).join("/"));
    const items = Array.isArray(d.data) ? [...(path ? [{ name: "..", type: "up" }] : []), ...[...d.data].sort((a, b) => (a.type === "dir" ? 0 : 1) - (b.type === "dir" ? 0 : 1) || a.name.localeCompare(b.name))] : [];

    const crumb = c.muted("⎇ " + branch + "  ") + c.accent(repo) + (path ? c.muted(" / ") + path.split("/").map(p => c.fg(p)).join(c.muted(" / ")) : "");
    const commitLine = lastCommit
        ? c.muted(lastCommit.author?.login || lastCommit.commit.author.name) + " " + c.fg(trunc(emojify(lastCommit.commit.message.split("\n")[0]), width - 40)) + " " + c.subtle(lastCommit.sha.slice(0, 7) + " · " + timeAgo(lastCommit.commit.author.date))
        : c.subtle("…");

    let body;
    if (d.loading) body = html`<${Loading} height=${height - 2} />`;
    else if (d.error) body = html`<${ErrorView} error=${d.error} height=${height - 2} />`;
    else body = html`<${ListWrap} key=${path} items=${items} width=${width} height=${height - 2}
        onBack=${path ? up : null}
        onSelect=${e => {
            if (e.type === "up") up();
            else if (e.type === "dir") setPath(e.path);
            else if (e.type === "file" || e.type === "symlink") navigate("file", { owner, repo, path: e.path, ref: branch, size: e.size });
            else if (e.type === "submodule") { const t = routeFromUrl(e.submodule_git_url || e.html_url); if (t) navigate(t.view, t.props); }
        }} />`;

    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Lines} width=${width} lines=${[" " + trunc(crumb, width - 2), " " + trunc(commitLine, width - 2)]} />
        ${body}
    <//>`;
}

function ListWrap({ items, width, height, onSelect, onBack }) {
    return html`<${List} items=${items} width=${width} height=${height} onSelect=${onSelect} initial=${onBack && items.length > 1 ? 1 : 0}
        onKey=${(input, key) => { if ((key.backspace || key.delete) && onBack) { onBack(); return true; } }}
        renderItem=${(e, { width: w }) => {
            if (e.type === "up") return [c.muted("  ..")];
            const name = e.type === "dir" ? c.accent(c.bold(e.name + "/")) : c.fg(e.name);
            return [spread(fileIcon(e) + " " + name, e.type === "file" ? c.subtle(bytes(e.size)) : "", w)];
        }} />`;
}

function Releases({ owner, repo, width, height }) {
    const [open, setOpen] = useState(null);
    if (open) {
        const lines = ["", "  " + c.bold(c.orange(open.tag_name)) + "  " + c.fg(open.name || "") + "  " + c.subtle(timeAgo(open.published_at)), "",
            ...renderMarkdown(open.body || "_No release notes._", width - 6).map(l => "  " + l), "",
            ...(open.assets || []).map(a => "  " + c.accent("📦 " + a.name) + c.subtle(`  ${bytes(a.size)} · ${num(a.download_count)} downloads`))];
        return html`<${ScrollView} lines=${lines} width=${width} height=${height}
            onKey=${(input, key) => { if (key.backspace || key.delete || key.escape) { setOpen(null); return true; } }} />`;
    }
    return html`<${ResourceList} cacheKey=${`releases:${owner}/${repo}`} width=${width} height=${height} empty="No releases."
        fetchPage=${(page, cl) => cl.get(`/repos/${owner}/${repo}/releases`, { query: { per_page: 30, page } })}
        onSelect=${setOpen}
        renderItem=${(r, { width: w }) => [
            spread(c.orange("◆  " + r.tag_name) + "  " + c.bold(c.fg(r.name || "")) + (r.prerelease ? c.yellow("  [pre-release]") : "") + (r.draft ? c.subtle("  [draft]") : ""), c.subtle(timeAgo(r.published_at || r.created_at)), w),
            "    " + c.muted(trunc((r.body || "").replace(/\s+/g, " "), w - 6)),
        ]} />`;
}

export function commitLines(cm, { width }) {
    const msg = emojify(cm.commit.message.split("\n")[0]);
    const author = cm.author?.login || cm.commit.author?.name;
    return [
        spread(c.accent(cm.sha.slice(0, 7)) + "  " + c.fg(msg), c.subtle(timeAgo(cm.commit.author?.date)), width),
        "         " + c.muted(author) + (cm.commit.verification?.verified ? c.green("  ✓ verified") : ""),
    ];
}

export default function Repo({ owner, repo: name, width, height, tab: initialTab, path }) {
    const { client, navigate, notify, readOnly } = useApp();
    const r = useData(`repo:${owner}/${name}`, () => client.get(`/repos/${owner}/${name}`));
    const langs = useData(`langs:${owner}/${name}`, () => client.get(`/repos/${owner}/${name}/languages`));
    const repo = r.data;
    const [starred, setStarred] = useState(null);
    useEffect(() => {
        if (readOnly) return;
        client.get(`/user/starred/${owner}/${name}`).then(() => setStarred(true)).catch(() => setStarred(false));
    }, [owner, name]); // eslint-disable-line

    const tabs = [
        { key: "readme", label: "README" },
        { key: "code", label: "Code" },
        { key: "issues", label: "Issues" },
        { key: "pulls", label: "Pull requests" },
        { key: "commits", label: "Commits" },
        { key: "releases", label: "Releases" },
        { key: "contributors", label: "Contributors" },
    ];
    const [tab, , activeIdx] = useTabs(tabs, initialTab || (path !== undefined ? "code" : "readme"));
    const [issueState, setIssueState] = useState("open");

    useMeta({
        title: `${owner}/${name}`, url: repo?.html_url || `https://github.com/${owner}/${name}`,
        hints: [["⏎", "open"], ["⇥", "tabs"], ...(readOnly ? [] : [["s", starred ? "unstar" : "star"]]), ["c", "copy clone cmd"],
            ...(readOnly || !repo?.has_issues ? [] : [["N", "new issue"]]),
            ...(tab === "issues" || tab === "pulls" ? [["t", "open/closed"]] : [])],
    }, [owner, name, repo?.html_url, repo?.has_issues, starred, tab]);

    useKeys(input => {
        if (input === "s" && starred !== null) {
            const next = !starred;
            setStarred(next);
            (next ? client.put(`/user/starred/${owner}/${name}`) : client.del(`/user/starred/${owner}/${name}`))
                .then(() => { notify(next ? `Starred ${owner}/${name} ★` : `Unstarred ${owner}/${name}`, "success"); client.invalidate(`repo:${owner}/${name}`); r.reload(); })
                .catch(err => { setStarred(!next); notify(err.message, "error"); });
            return true;
        }
        if (input === "N" && repo) {
            if (readOnly) notify("Not available in view-as mode", "error");
            else if (!repo.has_issues) notify("Issues are disabled for this repository", "error");
            else navigate("new-issue", { owner, repo: name });
            return true;
        }
        if (input === "c" && repo) {
            const cmd = `git clone ${repo.ssh_url}`;
            copyToClipboard(cmd).then(ok => notify(ok ? `Copied: ${cmd}` : cmd, ok ? "success" : "info"));
            return true;
        }
        if (input === "t" && (tab === "issues" || tab === "pulls")) {
            setIssueState(s => s === "open" ? "closed" : s === "closed" ? "all" : "open");
            return true;
        }
    });

    if (r.loading) return html`<${Loading} height=${height} label=${`Loading ${owner}/${name}`} />`;
    if (r.error) return html`<${ErrorView} error=${r.error} height=${height} />`;

    const headerH = 5 + (langs.data && Object.keys(langs.data).length ? 2 : 0);
    const bodyH = height - headerH - 2;
    const common = { width, height: bodyH };
    const openIssue = it => navigate("issue", { owner, repo: name, number: it.number });

    let body;
    switch (tab) {
        case "readme": body = html`<${Readme} key="readme" owner=${owner} repo=${name} ...${common} />`; break;
        case "code": body = html`<${Code} key="code" owner=${owner} repo=${name} branch=${repo.default_branch} initialPath=${path || ""} ...${common} />`; break;
        case "issues": body = html`<${ResourceList} key=${"issues" + issueState} cacheKey=${`issues:${owner}/${name}:${issueState}`} ...${common}
            empty=${`No ${issueState === "all" ? "" : issueState + " "}issues.`} renderItem=${(it, o) => issueLines(it, { ...o, showRepo: false })} onSelect=${openIssue}
            fetchPage=${async (page, cl) => {
                // This endpoint also returns pull requests; filter them out but page on the raw count.
                const raw = await cl.get(`/repos/${owner}/${name}/issues`, { query: { state: issueState, per_page: 30, page } });
                return { items: raw.filter(i => !i.pull_request), more: raw.length === 30 };
            }} />`; break;
        case "pulls": body = html`<${ResourceList} key=${"pulls" + issueState} cacheKey=${`pulls:${owner}/${name}:${issueState}`} ...${common}
            empty=${`No ${issueState === "all" ? "" : issueState + " "}pull requests.`} renderItem=${(it, o) => issueLines({ ...it, pull_request: { merged_at: it.merged_at } }, { ...o, showRepo: false })} onSelect=${openIssue}
            fetchPage=${(page, cl) => cl.get(`/repos/${owner}/${name}/pulls`, { query: { state: issueState, per_page: 30, page, sort: "updated", direction: "desc" } })} />`; break;
        case "commits": body = html`<${ResourceList} key="commits" cacheKey=${`commits:${owner}/${name}`} ...${common} renderItem=${commitLines}
            onSelect=${cm => navigate("commit", { owner, repo: name, sha: cm.sha })}
            fetchPage=${(page, cl) => cl.get(`/repos/${owner}/${name}/commits`, { query: { per_page: 30, page } })} />`; break;
        case "releases": body = html`<${Releases} key="releases" owner=${owner} repo=${name} ...${common} />`; break;
        default: body = html`<${ResourceList} key="contributors" cacheKey=${`contributors:${owner}/${name}`} ...${common} itemHeight=${1} perPage=${100}
            onSelect=${u => u.login && navigate("profile", { login: u.login })}
            renderItem=${(u, { width: w, index }) => {
                const max = 30;
                return [spread(c.subtle(pad(String(index + 1), 4, "right") + "  ") + c.bold(c.accent(u.login || u.name || "anonymous")), c.green("▆".repeat(Math.max(1, Math.min(max, Math.round(Math.log2(u.contributions + 1) * 2))))) + " " + c.muted(num(u.contributions) + " commits"), w)];
            }}
            fetchPage=${(page, cl) => cl.get(`/repos/${owner}/${name}/contributors`, { query: { per_page: 100, page } })} />`;
    }

    const tabsWithState = tabs.map(t => (t.key === "issues" || t.key === "pulls") && t.key === tab && issueState !== "open" ? { ...t, label: `${t.label} (${issueState})` } : t);
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Header} repo=${repo} langs=${langs.data} starred=${starred} width=${width} />
        <${TabBar} tabs=${tabsWithState} active=${activeIdx} width=${width} />
        ${body}
    <//>`;
}
