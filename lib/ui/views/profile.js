import { useEffect, useState } from "react";
import { Box } from "ink";
import { html, useApp, useMeta, useTabs, TabBar, useData, ScrollView, Loading, ErrorView, Lines, useKeys, useRefresh } from "../core.js";
import { ResourceList, Avatar, invalidatePages } from "../widgets.js";
import { eventLines, describeEvent, repoLines, userLine } from "../../render/items.js";
import { renderHeatmap } from "../../render/heatmap.js";
import { renderMarkdown } from "../../render/markdown.js";
import { c, langColor } from "../theme.js";
import { num, wrap, trunc, emojify, formatDate, spread } from "../../util.js";
import chalk from "chalk";

const OVERVIEW_QUERY = `query($login: String!, $isUser: Boolean!) {
  repositoryOwner(login: $login) {
    ... on ProfileOwner {
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes { ... on Repository { name description stargazerCount forkCount owner { login } primaryLanguage { name } } }
      }
    }
  }
  user(login: $login) @include(if: $isUser) {
    contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel weekday } } } }
  }
}`;

async function loadOverview(client, user) {
    const isUser = user.type === "User";
    const [gql, readme] = await Promise.all([
        client.graphql(OVERVIEW_QUERY, { login: user.login, isUser }).catch(() => null),
        (isUser
            ? client.get(`/repos/${user.login}/${user.login}/readme`, { accept: "application/vnd.github.raw", raw: true })
            : client.get(`/repos/${user.login}/.github/contents/profile/README.md`, { accept: "application/vnd.github.raw", raw: true })
        ).catch(() => null),
    ]);
    return { pinned: gql?.repositoryOwner?.pinnedItems?.nodes || [], calendar: gql?.user?.contributionsCollection?.contributionCalendar, readme };
}

function Overview({ user, width, height }) {
    const { client, navigate } = useApp();
    const d = useData("overview:" + user.login, () => loadOverview(client, user));
    useRefresh(d.reload);
    const [focus, setFocus] = useState(-1);
    useKeys((input, key) => {
        const n = d.data?.pinned.length || 0;
        if (!n) return;
        if (input === ".") { setFocus(f => (f + 1) % n); return true; }
        if (key.return && focus >= 0) {
            const r = d.data.pinned[focus];
            navigate("repo", { owner: r.owner.login, repo: r.name });
            return true;
        }
    });
    if (d.loading) return html`<${Loading} height=${height} />`;
    if (d.error) return html`<${ErrorView} error=${d.error} height=${height} />`;
    const w = width - 2;
    const lines = [""];
    if (d.data.pinned.length) {
        lines.push(c.bold("  📌 Pinned") + c.subtle("   (. to cycle, ⏎ to open)"), "");
        const colW = Math.floor((w - 4) / 2);
        const cards = d.data.pinned.map((r, i) => {
            const sel = i === focus;
            const title = (sel ? c.orange("▸ ") : "  ") + c.bold(c.accent(r.name));
            const desc = wrap(c.muted(emojify((r.description || "").trim())), colW - 4, { trim: true }).slice(0, 2);
            while (desc.length < 2) desc.push("");
            const meta = "  " + (r.primaryLanguage ? chalk.hex(langColor(r.primaryLanguage.name))("● ") + c.muted(r.primaryLanguage.name) + "  " : "")
                + c.yellow("★ " + num(r.stargazerCount)) + "  " + c.muted("⑂ " + num(r.forkCount));
            return [title, ...desc.map(x => "  " + x), meta, ""];
        });
        for (let i = 0; i < cards.length; i += 2) {
            const a = cards[i], b = cards[i + 1] || [];
            for (let k = 0; k < a.length; k++) lines.push("  " + spread(trunc(a[k], colW), "", colW) + "  " + trunc(b[k] || "", colW));
        }
    }
    if (d.data.calendar) {
        lines.push(...renderHeatmap(d.data.calendar, w - 2).map(l => "  " + l), "");
    }
    if (d.data.readme) {
        lines.push(c.border("  " + "─".repeat(w - 4)), "");
        lines.push(...renderMarkdown(d.data.readme, w - 4).map(l => "  " + l));
    }
    if (lines.length <= 1) lines.push(c.muted("  Nothing to show."));
    return html`<${ScrollView} lines=${lines} width=${width} height=${height} />`;
}

function Header({ user, following, width }) {
    const avW = 16, avH = 8;
    const w = width - avW - 3;
    const badges = [];
    if (user.type === "Organization") badges.push(c.purple("[org]"));
    if (user.site_admin) badges.push(c.purple("[staff]"));
    if (following === true) badges.push(c.green("[following]"));
    if (user.hireable) badges.push(c.green("[available for hire]"));
    const info = [];
    if (user.company) info.push(c.muted("🏢 ") + c.fg(user.company));
    if (user.location) info.push(c.muted("📍 ") + c.fg(user.location));
    if (user.blog) info.push(c.muted("🔗 ") + c.accent(user.blog));
    if (user.twitter_username) info.push(c.muted("𝕏 ") + c.accent("@" + user.twitter_username));
    const lines = [
        c.bold(c.fg(user.name || user.login)) + "  " + c.muted("@" + user.login) + "  " + badges.join(" "),
        ...(user.bio ? wrap(c.fg(emojify(user.bio.trim())), w, { trim: true }).slice(0, 2) : user.description ? wrap(c.fg(user.description.trim()), w, { trim: true }).slice(0, 2) : []),
        info.join(c.subtle("  ·  ")),
        c.subtle("Joined " + formatDate(user.created_at)) + (user.email ? c.subtle("  ·  📧 ") + c.muted(user.email) : ""),
        "",
        (user.type === "User"
            ? c.bold(num(user.followers)) + c.muted(" followers  ") + c.bold(num(user.following)) + c.muted(" following  ")
            : "") + c.bold(num(user.public_repos)) + c.muted(" public repos  ") + c.bold(num(user.public_gists)) + c.muted(" gists"),
    ];
    return html`<${Box} height=${avH} width=${width}>
        <${Box} width=${avW + 2} paddingLeft=${1}><${Avatar} url=${user.avatar_url} cols=${avW} rows=${avH} /><//>
        <${Box} flexDirection="column" width=${w} paddingLeft=${1} justifyContent="center">
            <${Lines} lines=${lines.map(l => trunc(l, w))} width=${w} />
        <//>
    <//>`;
}

export default function Profile({ login, width, height, tab: initialTab }) {
    const { client, navigate, me, notify, readOnly } = useApp();
    const u = useData("user:" + login, () => client.get(`/users/${encodeURIComponent(login)}`));
    const user = u.data;
    const isOrg = user?.type === "Organization";
    const tabs = [
        { key: "overview", label: "Overview" },
        { key: "repos", label: "Repositories", count: user ? num(user.public_repos) : null },
        ...(isOrg ? [{ key: "members", label: "People" }] : [
            { key: "stars", label: "Stars" },
            { key: "followers", label: "Followers", count: user ? num(user.followers) : null },
            { key: "following", label: "Following", count: user ? num(user.following) : null },
            { key: "orgs", label: "Organizations" },
        ]),
        { key: "activity", label: "Activity" },
    ];
    const [tab, , activeIdx] = useTabs(tabs, initialTab || "overview");
    const [following, setFollowing] = useState(null);
    const canFollow = !readOnly && user && user.type === "User" && user.login !== me.login;

    useEffect(() => {
        if (!canFollow) return;
        client.get(`/user/following/${user.login}`).then(() => setFollowing(true)).catch(() => setFollowing(false));
    }, [user?.login]); // eslint-disable-line

    useMeta({
        title: "@" + login, url: user?.html_url || `https://github.com/${login}`,
        hints: [["⏎", "open"], ["⇥", "tabs"], ...(canFollow ? [["f", following ? "unfollow" : "follow"]] : [])],
    }, [login, user?.html_url, canFollow, following]);

    useKeys(input => {
        if (input === "f" && canFollow && following !== null) {
            const next = !following;
            setFollowing(next);
            (next ? client.put(`/user/following/${user.login}`) : client.del(`/user/following/${user.login}`))
                .then(() => { notify(next ? `Following @${user.login}` : `Unfollowed @${user.login}`, "success"); client.invalidate("user:" + user.login); invalidatePages("followers:" + user.login); })
                .catch(err => { setFollowing(!next); notify(err.message, "error"); });
            return true;
        }
    });

    if (u.loading) return html`<${Loading} height=${height} label=${"Loading @" + login} />`;
    if (u.error) return html`<${ErrorView} error=${u.error} height=${height} />`;

    const bodyH = height - 8 - 2;
    const openRepo = r => navigate("repo", { owner: r.owner.login, repo: r.name });
    const openUser = x => navigate("profile", { login: x.login });
    const openEvent = e => { const t = describeEvent(e).target; if (t) navigate(t.view, t.props); };
    const common = { width, height: bodyH };
    let body;
    switch (tab) {
        case "overview": body = html`<${Overview} key="ov" user=${user} ...${common} />`; break;
        case "repos": body = html`<${ResourceList} key="repos" cacheKey=${"repos:" + login} ...${common} renderItem=${(r, o) => repoLines(r, { ...o, showOwner: false })} onSelect=${openRepo}
            fetchPage=${(page, cl) => cl.get(isOrg ? `/orgs/${login}/repos` : `/users/${login}/repos`, { query: { per_page: 30, page, sort: isOrg ? "pushed" : "pushed" } })} />`; break;
        case "stars": body = html`<${ResourceList} key="stars" cacheKey=${"stars:" + login} ...${common} renderItem=${repoLines} onSelect=${openRepo}
            fetchPage=${(page, cl) => cl.get(`/users/${login}/starred`, { query: { per_page: 30, page } })} />`; break;
        case "followers": body = html`<${ResourceList} key="followers" cacheKey=${"followers:" + login} ...${common} itemHeight=${1} perPage=${100} renderItem=${userLine} onSelect=${openUser}
            fetchPage=${(page, cl) => cl.get(`/users/${login}/followers`, { query: { per_page: 100, page } })} />`; break;
        case "following": body = html`<${ResourceList} key="following" cacheKey=${"following:" + login} ...${common} itemHeight=${1} perPage=${100} renderItem=${userLine} onSelect=${openUser}
            fetchPage=${(page, cl) => cl.get(`/users/${login}/following`, { query: { per_page: 100, page } })} />`; break;
        case "orgs": body = html`<${ResourceList} key="orgs" cacheKey=${"orgs:" + login} ...${common} itemHeight=${1} perPage=${100} empty="No public organizations."
            renderItem=${(o, opts) => userLine({ ...o, type: "Organization", name: o.description }, opts)} onSelect=${openUser}
            fetchPage=${(page, cl) => cl.get(`/users/${login}/orgs`, { query: { per_page: 100, page } })} />`; break;
        case "members": body = html`<${ResourceList} key="members" cacheKey=${"members:" + login} ...${common} itemHeight=${1} perPage=${100} renderItem=${userLine} onSelect=${openUser}
            fetchPage=${(page, cl) => cl.get(`/orgs/${login}/members`, { query: { per_page: 100, page } })} />`; break;
        default: body = html`<${ResourceList} key="activity" cacheKey=${"events:" + login} ...${common} renderItem=${eventLines} onSelect=${openEvent} empty="No recent public activity."
            fetchPage=${(page, cl) => cl.get(`/users/${login}/events/public`, { query: { per_page: 30, page } })} />`;
    }
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Header} user=${user} following=${following} width=${width} />
        <${TabBar} tabs=${tabs} active=${activeIdx} width=${width} />
        ${body}
    <//>`;
}
