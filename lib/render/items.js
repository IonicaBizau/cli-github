// One place for how GitHub resources look in lists.
import chalk from "chalk";
import { c, langColor, colors } from "../ui/theme.js";
import { timeAgo, num, spread, emojify, trunc, pad } from "../util.js";

const sep = c.subtle(" · ");

export function repoLines(r, { width, showOwner = true }) {
    const name = showOwner ? c.muted(r.owner?.login + "/") + c.bold(c.accent(r.name)) : c.bold(c.accent(r.name));
    const tags = [
        r.private ? c.orange(" private") : "",
        r.fork ? c.subtle(" fork") : "",
        r.archived ? c.yellow(" archived") : "",
        r.is_template ? c.subtle(" template") : "",
    ].join("");
    const right = c.yellow("★ " + num(r.stargazers_count)) + "  " + c.muted("⑂ " + num(r.forks_count));
    const meta = [];
    if (r.language) meta.push(chalk.hex(langColor(r.language))("●") + " " + c.muted(r.language));
    if (r.pushed_at || r.updated_at) meta.push(c.subtle("updated " + timeAgo(r.pushed_at || r.updated_at)));
    const desc = r.description ? c.fg(emojify(r.description)) : c.subtle("No description");
    return [
        spread(name + tags, right, width),
        spread("  " + trunc(desc, Math.max(10, width - 40)), meta.join(sep), width),
    ];
}

export function stateIcon(item) {
    const isPR = !!(item.pull_request || item.merged_at !== undefined || item.head);
    const merged = item.merged_at || item.pull_request?.merged_at;
    if (isPR) {
        if (merged) return c.purple("↳");
        if (item.state === "closed") return c.red("⨯");
        if (item.draft) return c.subtle("◌");
        return c.green("⇡");
    }
    if (item.state === "closed") return item.state_reason === "not_planned" ? c.subtle("⊘") : c.purple("✓");
    return c.green("◉");
}

export function labelChip(l) {
    const bg = "#" + (l.color || "30363d");
    const r = parseInt(bg.slice(1, 3), 16), g = parseInt(bg.slice(3, 5), 16), b = parseInt(bg.slice(5, 7), 16);
    const fg = (r * 299 + g * 587 + b * 114) / 1000 > 140 ? "#000000" : "#ffffff";
    return chalk.bgHex(bg).hex(fg)(` ${l.name} `);
}

export function issueLines(it, { width, showRepo = true }) {
    const repo = it.repository_url ? it.repository_url.replace(/.*\/repos\//, "") : it.base?.repo?.full_name || "";
    const title = c.bold(c.fg(emojify(it.title)));
    const labels = (it.labels || []).slice(0, 3).map(labelChip).join(" ");
    const comments = it.comments ? c.muted("💬 " + it.comments) : "";
    const first = stateIcon(it) + " " + title + (labels ? "  " + labels : "");
    const meta = [
        showRepo && repo ? c.accent(repo) : "",
        c.muted("#" + it.number),
        c.subtle(`opened ${timeAgo(it.created_at)} by `) + c.muted(it.user?.login || "?"),
        it.updated_at ? c.subtle("updated " + timeAgo(it.updated_at)) : "",
    ].filter(Boolean).join(sep);
    return [spread(first, comments, width), "  " + meta];
}

export function userLine(u, { width }) {
    const name = c.bold(c.accent(u.login));
    const extra = u.type === "Organization" ? c.subtle(" org") : "";
    return [spread(name + extra + (u.name ? "  " + c.muted(u.name) : ""), u.site_admin ? c.purple("staff") : "", width)];
}

// ---------- Events (activity feed) ----------
const ICONS = {
    WatchEvent: [c.yellow, "★"], ForkEvent: [c.muted, "⑂"], CreateEvent: [c.green, "✚"], DeleteEvent: [c.red, "✕"],
    PushEvent: [c.accent, "↑"], PullRequestEvent: [c.purple, "⇡"], IssuesEvent: [c.green, "◉"],
    IssueCommentEvent: [c.muted, "💬"], PullRequestReviewEvent: [c.purple, "◎"], PullRequestReviewCommentEvent: [c.muted, "💬"],
    ReleaseEvent: [c.orange, "◆"], PublicEvent: [c.green, "🌍"], MemberEvent: [c.cyan, "👥"], GollumEvent: [c.muted, "📖"],
    CommitCommentEvent: [c.muted, "💬"], DiscussionEvent: [c.cyan, "»"], SponsorshipEvent: [c.pink, "♡"],
};

export function describeEvent(e) {
    const actor = c.bold(c.fg(e.actor?.display_login || e.actor?.login));
    const repo = c.accent(e.repo?.name);
    const p = e.payload || {};
    const route = { view: "repo", props: { owner: e.repo?.name.split("/")[0], repo: e.repo?.name.split("/")[1] } };
    let text, detail = "", target = route;
    const issueRoute = n => ({ view: "issue", props: { ...route.props, number: n } });
    switch (e.type) {
        case "WatchEvent": text = `${actor} starred ${repo}`; break;
        case "ForkEvent": text = `${actor} forked ${repo}`; if (p.forkee) { detail = "→ " + p.forkee.full_name; target = { view: "repo", props: { owner: p.forkee.owner.login, repo: p.forkee.name } }; } break;
        case "CreateEvent": text = p.ref_type === "repository" ? `${actor} created repository ${repo}` : `${actor} created ${p.ref_type} ${c.cyan(p.ref)} in ${repo}`; detail = p.description || ""; break;
        case "DeleteEvent": text = `${actor} deleted ${p.ref_type} ${c.cyan(p.ref)} in ${repo}`; break;
        case "PushEvent": {
            const n = p.size ?? p.commits?.length;
            const branch = (p.ref || "").replace("refs/heads/", "");
            text = `${actor} pushed ${n ? n + " commit" + (n === 1 ? "" : "s") + " " : ""}to ${c.cyan(branch)} in ${repo}`;
            detail = p.commits?.[p.commits.length - 1]?.message?.split("\n")[0] || "";
            if (p.head) target = { view: "commit", props: { ...route.props, sha: p.head } };
            break;
        }
        case "PullRequestEvent": {
            const pr = p.pull_request || {};
            const action = p.action === "closed" && pr.merged ? "merged" : p.action;
            text = `${actor} ${action} pull request ${c.muted("#" + (pr.number || p.number))} in ${repo}`;
            detail = pr.title || ""; target = issueRoute(pr.number || p.number); break;
        }
        case "IssuesEvent": text = `${actor} ${p.action} issue ${c.muted("#" + p.issue?.number)} in ${repo}`; detail = p.issue?.title || ""; target = issueRoute(p.issue?.number); break;
        case "IssueCommentEvent": text = `${actor} commented on ${c.muted("#" + p.issue?.number)} in ${repo}`; detail = p.issue?.title || ""; target = issueRoute(p.issue?.number); break;
        case "PullRequestReviewEvent": text = `${actor} reviewed ${c.muted("#" + p.pull_request?.number)} in ${repo}`; detail = p.pull_request?.title || ""; target = issueRoute(p.pull_request?.number); break;
        case "PullRequestReviewCommentEvent": text = `${actor} commented on PR ${c.muted("#" + p.pull_request?.number)} in ${repo}`; detail = p.pull_request?.title || ""; target = issueRoute(p.pull_request?.number); break;
        case "ReleaseEvent": text = `${actor} released ${c.orange(p.release?.tag_name || "")} of ${repo}`; detail = p.release?.name || ""; target = { view: "repo", props: { ...route.props, tab: "releases" } }; break;
        case "PublicEvent": text = `${actor} made ${repo} public`; break;
        case "MemberEvent": text = `${actor} ${p.action} ${c.bold(p.member?.login)} as collaborator on ${repo}`; break;
        case "GollumEvent": text = `${actor} updated the wiki of ${repo}`; break;
        case "CommitCommentEvent": text = `${actor} commented on a commit in ${repo}`; break;
        case "DiscussionEvent": text = `${actor} ${p.action} a discussion in ${repo}`; detail = p.discussion?.title || ""; break;
        default: text = `${actor} ${e.type.replace(/Event$/, "")} ${repo}`;
    }
    const [color, glyph] = ICONS[e.type] || [c.muted, "•"];
    return { icon: color(glyph), text, detail: emojify(detail), target };
}

export function eventLines(e, { width }) {
    const d = describeEvent(e);
    return [
        spread(pad(d.icon, 2) + " " + d.text, c.subtle(timeAgo(e.created_at)), width),
        "   " + c.muted(trunc(d.detail, width - 4)),
    ];
}
