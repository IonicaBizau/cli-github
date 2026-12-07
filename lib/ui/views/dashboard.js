import { Box, Text } from "ink";
import { html, useApp, useMeta, useTabs, TabBar, useData, ScrollView, Loading, ErrorView, Lines, useRefresh } from "../core.js";
import { ResourceList, Avatar } from "../widgets.js";
import { eventLines, describeEvent, repoLines } from "../../render/items.js";
import { renderHeatmap, currentStreak, CONTRIBUTIONS_QUERY } from "../../render/heatmap.js";
import { c } from "../theme.js";
import { num, wrap, trunc, pad, emojify } from "../../util.js";

const TABS = [
    { key: "feed", label: "Feed" },
    { key: "mine", label: "Your activity" },
    { key: "repos", label: "Repositories" },
    { key: "stars", label: "Stars" },
    { key: "contrib", label: "Contributions" },
];

export const CONTRIB_STATS_QUERY = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      totalCommitContributions totalIssueContributions totalPullRequestContributions totalPullRequestReviewContributions
      totalRepositoriesWithContributedCommits
      commitContributionsByRepository(maxRepositories: 8) { repository { nameWithOwner } contributions { totalCount } }
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel weekday } } }
    }
  }
}`;

export function ContributionsPanel({ login, width, height, active }) {
    const { client } = useApp();
    const d = useData("contrib:" + login, () => client.graphql(CONTRIB_STATS_QUERY, { login }));
    useRefresh(d.reload);
    if (d.loading) return html`<${Loading} height=${height} label="Counting contributions" />`;
    if (d.error) return html`<${ErrorView} error=${d.error} height=${height} />`;
    const cc = d.data.user.contributionsCollection;
    const cal = cc.contributionCalendar;
    const lines = ["", ...renderHeatmap(cal, width - 2), ""];
    const days = cal.weeks.flatMap(w => w.contributionDays);
    const best = days.reduce((a, b) => b.contributionCount > a.contributionCount ? b : a, days[0]);
    let longest = 0, run = 0;
    for (const day of days) { run = day.contributionCount ? run + 1 : 0; longest = Math.max(longest, run); }
    const stat = (label, value, color = c.fg) => pad(c.muted(label), 32) + color(c.bold(String(value)));
    lines.push(c.bold("  Highlights"), "");
    lines.push("  " + stat("Commits", num(cc.totalCommitContributions), c.accent));
    lines.push("  " + stat("Pull requests", num(cc.totalPullRequestContributions), c.purple));
    lines.push("  " + stat("Issues", num(cc.totalIssueContributions), c.green));
    lines.push("  " + stat("Code reviews", num(cc.totalPullRequestReviewContributions), c.orange));
    lines.push("  " + stat("Repositories contributed to", num(cc.totalRepositoriesWithContributedCommits)));
    lines.push("  " + stat("Current streak", currentStreak(cal) + " days", c.orange));
    lines.push("  " + stat("Longest streak", longest + " days", c.orange));
    if (best) lines.push("  " + stat("Busiest day", `${best.contributionCount} on ${best.date}`, c.green));
    const repos = cc.commitContributionsByRepository || [];
    if (repos.length) {
        const max = Math.max(...repos.map(r => r.contributions.totalCount));
        lines.push("", c.bold("  Commits by repository"), "");
        const barW = Math.max(10, width - 50);
        for (const r of repos) {
            const n = r.contributions.totalCount;
            const bar = "█".repeat(Math.max(1, Math.round(n / max * barW)));
            lines.push("  " + pad(c.accent(r.repository.nameWithOwner), 36) + " " + c.green(bar) + " " + c.muted(n));
        }
    }
    return html`<${ScrollView} lines=${lines} width=${width} height=${height} active=${active} />`;
}

function Sidebar({ me, width, height }) {
    const { client } = useApp();
    const cal = useData("contrib-cal:" + me.login, () => client.graphql(CONTRIBUTIONS_QUERY, { login: me.login }));
    const streak = cal.data ? currentStreak(cal.data.user.contributionsCollection.contributionCalendar) : null;
    const total = cal.data?.user.contributionsCollection.contributionCalendar.totalContributions;
    const avW = Math.min(20, width - 4);
    const lines = [
        "",
        c.bold(c.fg(trunc(me.name || me.login, width - 2))),
        c.muted("@" + me.login),
        "",
        ...(me.bio ? wrap(c.fg(emojify(me.bio.trim())), width - 2, { trim: true }).slice(0, 4).concat([""]) : []),
        c.fg(c.bold(num(me.followers))) + c.muted(" followers · ") + c.fg(c.bold(num(me.following))) + c.muted(" following"),
        c.fg(c.bold(num(me.public_repos + (me.total_private_repos || 0)))) + c.muted(" repositories"),
        ...(total !== undefined ? [c.green(c.bold(num(total)))+ c.muted(" contributions this year")] : []),
        ...(streak ? [c.orange(`🔥 ${streak}-day streak`)] : []),
        "",
        c.subtle("Tip: press ") + c.accent("?") + c.subtle(" for keys"),
    ];
    return html`<${Box} flexDirection="column" width=${width} height=${height} paddingLeft=${1}>
        <${Box} justifyContent="center" width=${width - 2}><${Avatar} url=${me.avatar_url} cols=${avW} rows=${Math.round(avW / 2)} /><//>
        <${Lines} lines=${lines} width=${width - 2} />
    <//>`;
}

export default function Dashboard({ width, height, tab: initialTab }) {
    const { me, navigate, readOnly } = useApp();
    const [tab, , activeIdx] = useTabs(TABS, initialTab || "feed");
    useMeta({ title: "Dashboard", url: "https://github.com", hints: [["⏎", "open"], ["⇥", "switch tab"]] });

    const sidebar = width >= 110;
    const sideW = sidebar ? 32 : 0;
    const mainW = width - sideW - (sidebar ? 1 : 0);
    const bodyH = height - 2;

    const openEvent = e => { const t = describeEvent(e).target; if (t) navigate(t.view, t.props); };
    const openRepo = r => navigate("repo", { owner: r.owner.login, repo: r.name });

    let body;
    if (tab === "feed") {
        body = html`<${ResourceList} key="feed" cacheKey=${"received:" + me.login} width=${mainW} height=${bodyH}
            fetchPage=${(page, cl) => cl.get(`/users/${me.login}/received_events`, { query: { per_page: 30, page } })}
            renderItem=${eventLines} onSelect=${openEvent} empty="Your feed is quiet. Follow people to see their activity." />`;
    } else if (tab === "mine") {
        body = html`<${ResourceList} key="mine" cacheKey=${"events:" + me.login} width=${mainW} height=${bodyH}
            fetchPage=${(page, cl) => cl.get(`/users/${me.login}/events`, { query: { per_page: 30, page } })}
            renderItem=${eventLines} onSelect=${openEvent} />`;
    } else if (tab === "repos") {
        body = html`<${ResourceList} key="repos" cacheKey=${readOnly ? "repos:" + me.login : "my-repos"} width=${mainW} height=${bodyH}
            fetchPage=${(page, cl) => readOnly
                ? cl.get(`/users/${me.login}/repos`, { query: { per_page: 30, page, sort: "pushed" } })
                : cl.get(`/user/repos`, { query: { per_page: 30, page, sort: "pushed", affiliation: "owner,collaborator,organization_member" } })}
            renderItem=${repoLines} onSelect=${openRepo} />`;
    } else if (tab === "stars") {
        body = html`<${ResourceList} key="stars" cacheKey=${readOnly ? "stars:" + me.login : "my-stars"} width=${mainW} height=${bodyH}
            fetchPage=${(page, cl) => cl.get(readOnly ? `/users/${me.login}/starred` : `/user/starred`, { query: { per_page: 30, page } })}
            renderItem=${repoLines} onSelect=${openRepo} />`;
    } else {
        body = html`<${ContributionsPanel} login=${me.login} width=${mainW} height=${bodyH} />`;
    }

    return html`<${Box} width=${width} height=${height}>
        ${sidebar && html`<${Sidebar} me=${me} width=${sideW} height=${height} />`}
        ${sidebar && html`<${Box} width=${1} height=${height}><${Lines} width=${1} lines=${Array(height).fill(c.border("│"))} /><//>`}
        <${Box} flexDirection="column" width=${mainW} height=${height}>
            <${TabBar} tabs=${TABS} active=${activeIdx} width=${mainW} />
            ${body}
        <//>
    <//>`;
}
