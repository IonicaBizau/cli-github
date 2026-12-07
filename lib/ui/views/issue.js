import { useEffect, useState } from "react";
import { Box, useInput } from "ink";
import chalk from "chalk";
import { html, useApp, useMeta, useTabs, TabBar, useData, ScrollView, Loading, ErrorView, Lines, useRefresh, useKeys } from "../core.js";
import { ResourceList, invalidatePages } from "../widgets.js";
import { Composer } from "../compose.js";
import { renderMarkdown } from "../../render/markdown.js";
import { renderDiff } from "../../render/code.js";
import { labelChip, stateIcon } from "../../render/items.js";
import { commitLines } from "./repo.js";
import { c } from "../theme.js";
import { timeAgo, emojify, trunc, num, spread } from "../../util.js";

const REACTIONS = { "+1": "👍", "-1": "👎", laugh: "😄", hooray: "🎉", confused: "😕", heart: "💗", rocket: "🚀", eyes: "👀" };
function reactions(r) {
    if (!r) return "";
    return Object.entries(REACTIONS).filter(([k]) => r[k] > 0).map(([k, e]) => `${e} ${r[k]}`).join("  ");
}

function stateBadge(issue, pr) {
    if (pr?.merged) return chalk.bgHex("#8957e5").hex("#ffffff").bold(" ↳ Merged ");
    if (issue.state === "closed") return pr ? chalk.bgHex("#da3633").hex("#ffffff").bold(" ⨯ Closed ")
        : chalk.bgHex("#8957e5").hex("#ffffff").bold(" ✓ Closed ");
    if (pr?.draft) return chalk.bgHex("#6e7681").hex("#ffffff").bold(" ◌ Draft ");
    return chalk.bgHex("#238636").hex("#ffffff").bold(pr ? " ⇡ Open " : " ◉ Open ");
}

// One comment rendered as a card.
function card(author, date, body, width, { assoc, react, accent = c.border } = {}) {
    const inner = width - 4;
    const head = c.bold(c.fg(author)) + c.subtle(" commented " + timeAgo(date)) + (assoc && assoc !== "NONE" ? "  " + c.muted(`[${assoc.toLowerCase()}]`) : "");
    const out = [accent("╭─ ") + trunc(head, inner - 2)];
    const md = renderMarkdown(body || "_No description provided._", inner - 1);
    for (const l of md) out.push(accent("│ ") + " " + l);
    const rx = reactions(react);
    if (rx) out.push(accent("│ ") + " " + rx);
    out.push(accent("╰" + "─".repeat(Math.min(inner, 30))), "");
    return out;
}

function timelineEvent(ev) {
    const who = c.bold(c.fg(ev.actor?.login || "someone"));
    const t = c.subtle(" " + timeAgo(ev.created_at));
    switch (ev.event) {
        case "labeled": return c.muted("  ◆  ") + who + c.muted(" added ") + labelChip(ev.label) + t;
        case "unlabeled": return c.muted("  ◆  ") + who + c.muted(" removed ") + labelChip(ev.label) + t;
        case "closed": return c.purple("  ✓  ") + who + c.muted(" closed this") + t;
        case "reopened": return c.green("  ◉  ") + who + c.muted(" reopened this") + t;
        case "merged": return c.purple("  ↳  ") + who + c.muted(" merged this") + t;
        case "assigned": return c.muted("  👤 ") + who + c.muted(" assigned ") + c.fg(ev.assignee?.login || "") + t;
        case "renamed": return c.muted("  ✎  ") + who + c.muted(" renamed this to ") + c.fg(ev.rename?.to || "") + t;
        case "referenced": return c.muted("  →  ") + who + c.muted(" referenced this in a commit") + t;
        case "cross-referenced": return c.muted("  →  ") + who + c.muted(" mentioned this in ") + c.accent(ev.source?.issue?.repository?.full_name + "#" + ev.source?.issue?.number) + t;
        case "milestoned": return c.muted("  ⚑  ") + who + c.muted(" added to milestone ") + c.fg(ev.milestone?.title || "") + t;
        case "review_requested": return c.muted("  ◎  ") + who + c.muted(" requested a review from ") + c.fg(ev.requested_reviewer?.login || ev.requested_team?.name || "") + t;
        case "head_ref_force_pushed": return c.muted("  ↑  ") + who + c.muted(" force-pushed") + t;
        case "locked": return c.muted("  🔒 ") + who + c.muted(" locked the conversation") + t;
        default: return null;
    }
}

async function loadConversation(client, owner, repo, number) {
    const issue = await client.get(`/repos/${owner}/${repo}/issues/${number}`);
    const [pr, timeline] = await Promise.all([
        issue.pull_request ? client.get(`/repos/${owner}/${repo}/pulls/${number}`) : null,
        client.get(`/repos/${owner}/${repo}/issues/${number}/timeline`, { query: { per_page: 100 } }).catch(() => []),
    ]);
    return { issue, pr, timeline };
}

function Conversation({ data, width, height, startAtEnd = false }) {
    const { issue, pr, timeline } = data;
    const w = width - 4;
    const lines = [""];
    lines.push(...card(issue.user.login, issue.created_at, issue.body, w, { assoc: issue.author_association, react: issue.reactions, accent: c.accent }).map(l => "  " + l));
    for (const ev of timeline) {
        if (ev.event === "commented") {
            lines.push(...card(ev.user?.login || ev.actor?.login, ev.created_at, ev.body, w, { assoc: ev.author_association, react: ev.reactions }).map(l => "  " + l));
        } else if (ev.event === "reviewed") {
            const st = { approved: c.green("✓ approved these changes"), changes_requested: c.red("✕ requested changes"), commented: c.muted("reviewed") }[ev.state] || c.muted(ev.state);
            lines.push("  " + c.purple("  ◎  ") + c.bold(c.fg(ev.user?.login || "")) + " " + st + c.subtle(" " + timeAgo(ev.submitted_at)));
            if (ev.body) lines.push(...renderMarkdown(ev.body, w - 8).map(l => "        " + l));
            lines.push("");
        } else if (ev.event === "committed") {
            lines.push("  " + c.muted("  ●  ") + c.accent((ev.sha || "").slice(0, 7)) + " " + c.fg(trunc(emojify((ev.message || "").split("\n")[0]), w - 16)));
        } else {
            const l = timelineEvent(ev);
            if (l) lines.push("  " + l, "");
        }
    }
    if (pr && pr.state === "open") {
        const ms = pr.mergeable_state;
        const msg = pr.mergeable === false ? c.red("✕ This branch has conflicts that must be resolved")
            : ms === "clean" ? c.green("✓ This branch has no conflicts and can be merged")
            : ms === "blocked" ? c.orange("△ Merging is blocked (required reviews or checks)")
            : ms === "unstable" ? c.orange("△ Some checks are failing")
            : c.muted("… Merge status: " + (ms || "unknown"));
        lines.push("  " + msg, "");
    }
    return html`<${ScrollView} lines=${lines} width=${width} height=${height} startAtEnd=${startAtEnd} />`;
}

// Comment box under the conversation. While it is open it owns the keyboard.
function CommentBox({ owner, repo, number, draft, setDraft, onClose, onPosted, width, height }) {
    const { client, lock, notify } = useApp();
    const [preview, setPreview] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    useEffect(() => lock(), []); // eslint-disable-line
    const post = async () => {
        if (!draft.trim()) { setError("Write something first."); return; }
        setBusy(true); setError(null);
        try {
            await client.post(`/repos/${owner}/${repo}/issues/${number}/comments`, { body: draft });
            notify("Comment posted", "success");
            onPosted();
        } catch (e) {
            setError(e.status === 403 && /locked/i.test(e.message) ? "This conversation is locked." : e.message);
            setBusy(false);
        }
    };
    useInput((input, key) => {
        if (busy) return;
        if (key.escape) return onClose();
        if (key.ctrl && input === "s") return post();
        if (key.ctrl && input === "p") setPreview(p => !p);
    });
    return html`<${Box} paddingLeft=${1}><${Composer} label="Add a comment" value=${draft} onChange=${setDraft} preview=${preview} busy=${busy} error=${error}
        width=${width - 2} height=${height} placeholder="Leave a comment. Markdown is supported."
        hints="ctrl+s comment  ·  ctrl+p preview  ·  esc close, keeps draft" /><//>`;
}

function FilesChanged({ owner, repo, number, width, height }) {
    const { client } = useApp();
    const d = useData(`diff:${owner}/${repo}#${number}`, () => client.get(`/repos/${owner}/${repo}/pulls/${number}`, { accept: "application/vnd.github.diff", raw: true }));
    useRefresh(d.reload);
    if (d.loading) return html`<${Loading} height=${height} label="Fetching diff" />`;
    if (d.error) return html`<${ErrorView} error=${d.error} height=${height} />`;
    const lines = renderDiff(d.data.length > 2e6 ? d.data.slice(0, 2e6) : d.data, width - 2).map(l => trunc(l, width - 2));
    return html`<${ScrollView} lines=${lines} width=${width} height=${height} />`;
}

export default function Issue({ owner, repo, number, width, height }) {
    const { client, navigate, notify, readOnly } = useApp();
    const d = useData(`conv:${owner}/${repo}#${number}`, () => loadConversation(client, owner, repo, number));
    const [composing, setComposing] = useState(false);
    const [draft, setDraft] = useState("");
    const [posted, setPosted] = useState(0);
    useRefresh(d.reload);
    const isPR = !!d.data?.pr;
    const tabs = isPR
        ? [{ key: "conv", label: "Conversation", count: d.data.issue.comments }, { key: "files", label: "Files changed", count: d.data.pr.changed_files }, { key: "commits", label: "Commits", count: d.data.pr.commits }]
        : [{ key: "conv", label: "Conversation", count: d.data?.issue.comments }];
    const [tab, setTab, activeIdx] = useTabs(tabs, "conv");
    useMeta({
        title: `${owner}/${repo}#${number}`, url: d.data?.issue.html_url || `https://github.com/${owner}/${repo}/issues/${number}`,
        hints: [["j/k", "scroll"], ...(isPR ? [["⇥", "tabs"]] : []), ...(readOnly ? [] : [["c", "comment"], ["N", "new issue"]])],
    }, [owner, repo, number, d.data?.issue.html_url, isPR]);
    useKeys(input => {
        if (input !== "c" && input !== "N") return;
        if (readOnly) { notify("Not available in view-as mode", "error"); return true; }
        if (input === "N") { navigate("new-issue", { owner, repo }); return true; }
        if (!d.data) return true;
        setTab(0);
        setComposing(true);
        return true;
    });

    if (d.loading) return html`<${Loading} height=${height} label=${`Loading #${number}`} />`;
    if (d.error) return html`<${ErrorView} error=${d.error} height=${height} />`;
    const { issue, pr } = d.data;
    const w = width - 4;
    const head = [
        c.bold(c.fg(emojify(issue.title))) + "  " + c.muted("#" + issue.number),
        stateBadge(issue, pr) + "  " + c.bold(c.fg(issue.user.login)) + c.muted(pr
            ? ` ${pr.merged ? "merged" : issue.state === "closed" ? "proposed" : "wants to merge"} ${num(pr.commits)} commit${pr.commits === 1 ? "" : "s"} into `
            : ` opened this ${timeAgo(issue.created_at)} · ${issue.comments} comments`)
            + (pr ? c.cyan(pr.base.ref) + c.muted(" from ") + c.cyan(pr.head.label) : ""),
        [
            pr ? c.green("+" + num(pr.additions)) + " " + c.red("−" + num(pr.deletions)) + c.muted(` in ${pr.changed_files} file${pr.changed_files === 1 ? "" : "s"}`) : "",
            (issue.labels || []).map(labelChip).join(" "),
            issue.assignees?.length ? c.muted("👤 ") + c.fg(issue.assignees.map(a => a.login).join(", ")) : "",
            issue.milestone ? c.muted("⚑ ") + c.fg(issue.milestone.title) : "",
        ].filter(Boolean).join(c.subtle("  ·  ")) || c.subtle(c.accent(`${owner}/${repo}`)),
    ];
    const bodyH = height - head.length - 1 - 2;
    const composeH = composing ? Math.max(6, Math.min(14, Math.floor(bodyH / 2))) : 0;
    let body;
    if (tab === "files") body = html`<${FilesChanged} key="files" owner=${owner} repo=${repo} number=${number} width=${width} height=${bodyH} />`;
    else if (tab === "commits") body = html`<${ResourceList} key="commits" cacheKey=${`prcommits:${owner}/${repo}#${number}`} width=${width} height=${bodyH} perPage=${100}
        renderItem=${commitLines} onSelect=${cm => navigate("commit", { owner, repo, sha: cm.sha })}
        fetchPage=${(page, cl) => cl.get(`/repos/${owner}/${repo}/pulls/${number}/commits`, { query: { per_page: 100, page } })} />`;
    else body = html`<${Box} flexDirection="column">
        <${Conversation} key=${`conv${composing ? "-c" : ""}${posted}`} data=${d.data} width=${width} height=${bodyH - composeH} startAtEnd=${composing || posted > 0} />
        ${composing ? html`<${CommentBox} owner=${owner} repo=${repo} number=${number} draft=${draft} setDraft=${setDraft} width=${width} height=${composeH}
            onClose=${() => setComposing(false)}
            onPosted=${() => {
                setDraft(""); setComposing(false); setPosted(p => p + 1);
                invalidatePages(`issues:${owner}/${repo}:`); invalidatePages(`pulls:${owner}/${repo}:`);
                d.reload();
            }} />` : null}
    <//>`;
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Box} paddingLeft=${2} paddingTop=${1}><${Lines} lines=${head.map(l => trunc(l, w))} width=${w} /><//>
        <${TabBar} tabs=${tabs} active=${activeIdx} width=${width} />
        ${body}
    <//>`;
}
