import { Box } from "ink";
import { html, useApp, useMeta, useTabs, TabBar } from "../core.js";
import { ResourceList } from "../widgets.js";
import { issueLines } from "../../render/items.js";

// Issues and pull requests that involve you, backed by the search API.
const KINDS = {
    issues: {
        title: "Your issues",
        tabs: [
            { key: "assigned", label: "Assigned", q: "is:open is:issue assignee:@me" },
            { key: "created", label: "Created", q: "is:open is:issue author:@me" },
            { key: "mentioned", label: "Mentioned", q: "is:open is:issue mentions:@me" },
            { key: "closed", label: "Recently closed", q: "is:closed is:issue involves:@me" },
        ],
    },
    pulls: {
        title: "Your pull requests",
        tabs: [
            { key: "created", label: "Created", q: "is:open is:pr author:@me" },
            { key: "review", label: "Review requests", q: "is:open is:pr review-requested:@me" },
            { key: "assigned", label: "Assigned", q: "is:open is:pr assignee:@me" },
            { key: "mentioned", label: "Mentioned", q: "is:open is:pr mentions:@me" },
            { key: "merged", label: "Recently merged", q: "is:merged is:pr author:@me" },
        ],
    },
};

export default function Inbox({ kind = "issues", width, height }) {
    const { navigate } = useApp();
    const def = KINDS[kind];
    const [tab, , idx] = useTabs(def.tabs, def.tabs[0].key);
    const q = def.tabs[idx].q;
    useMeta({ title: def.title, url: `https://github.com/${kind}`, hints: [["⏎", "open"], ["⇥", "filter"]] }, [kind]);
    const cacheKey = `inbox:${kind}:${tab}`;
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${TabBar} tabs=${def.tabs} active=${idx} width=${width} />
        <${ResourceList} key=${cacheKey} cacheKey=${cacheKey} width=${width} height=${height - 2} empty="Nothing here. 🎉"
            fetchPage=${(page, cl) => cl.get("/search/issues", { query: { q, sort: "updated", order: "desc", per_page: 30, page, advanced_search: "true" } }).then(r => ({ items: r.items, total: r.total_count }))}
            renderItem=${issueLines}
            onSelect=${it => { const [o, r] = it.repository_url.split("/").slice(-2); navigate("issue", { owner: o, repo: r, number: it.number }); }} />
    <//>`;
}
