import { useState } from "react";
import { Box } from "ink";
import { html, useApp, useMeta, useTabs, TabBar } from "../core.js";
import { ResourceList, invalidatePages } from "../widgets.js";
import { c } from "../theme.js";
import { timeAgo, spread, trunc, emojify, routeFromUrl } from "../../util.js";

const TABS = [
    { key: "unread", label: "Unread" },
    { key: "participating", label: "Participating" },
    { key: "all", label: "All" },
];

const TYPE_ICON = {
    Issue: c.green("◉"), PullRequest: c.purple("⇡"), Release: c.orange("◆"), Commit: c.accent("●"),
    Discussion: c.cyan("»"), CheckSuite: c.red("✕"), RepositoryVulnerabilityAlert: c.red("△"), RepositoryDependabotAlertsThread: c.red("△"),
};
const REASON = {
    assign: "assigned", author: "author", comment: "commented", invitation: "invited", manual: "subscribed",
    mention: "mentioned", review_requested: "review requested", security_alert: "security", state_change: "state change",
    subscribed: "watching", team_mention: "team mention", ci_activity: "CI", approval_requested: "approval requested",
};

export default function Notifications({ width, height }) {
    const { navigate, client, notify } = useApp();
    const [tab, , idx] = useTabs(TABS, "unread");
    const [read, setRead] = useState(() => new Set());
    useMeta({ title: "Notifications", url: "https://github.com/notifications", hints: [["⏎", "open"], ["m", "mark read"], ["M", "mark all read"], ["⇥", "filter"]] });

    const markRead = n => {
        if (!n.unread || read.has(n.id)) return;
        setRead(s => new Set(s).add(n.id));
        client.patch(`/notifications/threads/${n.id}`).catch(() => {});
    };
    const open = n => {
        markRead(n);
        const target = routeFromUrl(n.subject.url) || routeFromUrl(n.repository.url);
        if (target) navigate(target.view, target.props);
    };
    const query = { unread: { all: false }, participating: { participating: true, all: true }, all: { all: true } }[tab];
    const cacheKey = "notifications:" + tab;

    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${TabBar} tabs=${TABS} active=${idx} width=${width} />
        <${ResourceList} key=${cacheKey} cacheKey=${cacheKey} width=${width} height=${height - 2} perPage=${50}
            empty="✨ All caught up! No notifications."
            fetchPage=${(page, cl) => cl.get("/notifications", { query: { ...query, per_page: 50, page } })}
            onSelect=${open}
            onKey=${(input, key, n) => {
                if (input === "m" && n) { markRead(n); notify("Marked as read", "success"); return true; }
                if (input === "M") {
                    client.put("/notifications", { read: true }).then(() => { invalidatePages("notifications:"); notify("All notifications marked as read", "success"); }).catch(e => notify(e.message, "error"));
                    return true;
                }
            }}
            renderItem=${(n, { width: w }) => {
                const unread = n.unread && !read.has(n.id);
                const dot = unread ? c.accent("● ") : "  ";
                const icon = TYPE_ICON[n.subject.type] || c.muted("•");
                const title = unread ? c.bold(c.fg(emojify(n.subject.title))) : c.muted(emojify(n.subject.title));
                return [
                    spread(dot + icon + " " + title, c.subtle(timeAgo(n.updated_at)), w),
                    "     " + c.accent(n.repository.full_name) + c.subtle("  ·  " + (REASON[n.reason] || n.reason)),
                ];
            }} />
    <//>`;
}
