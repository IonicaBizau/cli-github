import { useState } from "react";
import { Box, Text, useInput } from "ink";
import { html, useApp, useMeta, TabBar, TextInput, useKeys, Lines } from "../core.js";
import { ResourceList } from "../widgets.js";
import { repoLines, issueLines, userLine } from "../../render/items.js";
import { c } from "../theme.js";
import { num, trunc } from "../../util.js";

const TYPES = [
    { key: "repositories", label: "Repositories" },
    { key: "users", label: "Users" },
    { key: "issues", label: "Issues & PRs" },
    { key: "code", label: "Code" },
];

const EXAMPLES = {
    repositories: "e.g. terminal ui language:rust stars:>500",
    users: "e.g. location:berlin followers:>1000",
    issues: "e.g. is:open label:\"good first issue\" language:go",
    code: "e.g. useEffect repo:facebook/react",
};

export default function Search({ width, height, query: initialQuery = "", type: initialType = "repositories" }) {
    const { navigate, back } = useApp();
    const [type, setType] = useState(Math.max(0, TYPES.findIndex(t => t.key === initialType)));
    const [draft, setDraft] = useState(initialQuery);
    const [query, setQuery] = useState(initialQuery);
    const [editing, setEditing] = useState(!initialQuery);
    const [total, setTotal] = useState(null);
    const kind = TYPES[type].key;
    useMeta({
        title: "Search", url: `https://github.com/search?q=${encodeURIComponent(query)}&type=${kind}`,
        hints: editing ? [["⏎", "search"], ["esc", "cancel"], ["⇥", "type"]] : [["/", "edit query"], ["⇥", "type"], ["⏎", "open"]],
    }, [query, kind, editing]);

    useKeys((input, key) => {
        if (input === "/") { setEditing(true); return true; }
        if (key.tab) { setType(t => (t + (key.shift ? TYPES.length - 1 : 1)) % TYPES.length); setTotal(null); return true; }
    }, !editing);

    const tabs = TYPES.map((t, i) => ({ ...t, count: i === type && total !== null && query ? num(total) : null }));
    const prompt = c.accent(" 🔍 ");
    const searchBox = html`<${Box} width=${width} borderStyle="round" borderColor=${editing ? "#58a6ff" : "#30363d"} paddingLeft=${0}>
        <${Text}>${prompt}<//>
        ${editing
            ? html`<${SearchInput} value=${draft} onChange=${setDraft} width=${width - 8}
                onTab=${() => { setType(t => (t + 1) % TYPES.length); setTotal(null); }}
                onSubmit=${v => { if (v.trim()) { setQuery(v.trim()); setTotal(null); setEditing(false); } }}
                onCancel=${() => { if (query) { setDraft(query); setEditing(false); } else back(); }}
                placeholder=${EXAMPLES[kind]} />`
            : html`<${Text}>${c.fg(trunc(query, width - 8))}<//>`}
    <//>`;

    const bodyH = height - 3 - 2;
    let body;
    if (!query) {
        const help = ["", c.muted("  Type a query and press ⏎. Tab switches what to search for."), "",
            c.bold("  Search qualifiers"),
            "  " + c.accent("language:go") + c.muted("  ") + c.accent("stars:>1000") + c.muted("  ") + c.accent("topic:cli") + c.muted("  ") + c.accent("user:torvalds") + c.muted("  ") + c.accent("org:github"),
            "  " + c.accent("is:open is:pr") + c.muted("  ") + c.accent("author:@me") + c.muted("  ") + c.accent("label:bug") + c.muted("  ") + c.accent("created:>2025-01-01"),
            "  " + c.accent("location:tokyo") + c.muted("  ") + c.accent("followers:>500") + c.muted("  ") + c.accent("repo:owner/name") + c.muted("  ") + c.accent("path:src extension:ts"),
        ];
        body = html`<${Lines} lines=${help} width=${width} />`;
    } else {
        const cacheKey = `search:${kind}:${query}`;
        const common = { key: cacheKey, cacheKey, width, height: bodyH, active: !editing, onTotal: setTotal, empty: "No results." };
        const fetch = path => (page, cl) => cl.get(`/search/${path}`, { query: { q: query, per_page: 30, page } }).then(r => ({ items: r.items, total: r.total_count }));
        if (kind === "repositories") body = html`<${ResourceList} ...${common} fetchPage=${fetch("repositories")} renderItem=${repoLines}
            onSelect=${r => navigate("repo", { owner: r.owner.login, repo: r.name })} />`;
        else if (kind === "users") body = html`<${ResourceList} ...${common} itemHeight=${1} fetchPage=${fetch("users")} renderItem=${userLine}
            onSelect=${u => navigate("profile", { login: u.login })} />`;
        else if (kind === "issues") body = html`<${ResourceList} ...${common} fetchPage=${(page, cl) => cl.get(`/search/issues`, { query: { q: query, per_page: 30, page, advanced_search: "true" } }).then(r => ({ items: r.items, total: r.total_count }))}
            renderItem=${issueLines} onSelect=${it => { const [o, r] = it.repository_url.split("/").slice(-2); navigate("issue", { owner: o, repo: r, number: it.number }); }} />`;
        else body = html`<${ResourceList} ...${common} fetchPage=${fetch("code")}
            renderItem=${(f, { width: w }) => [c.accent(f.repository.full_name) + c.muted(" / ") + c.bold(c.fg(f.path)), "  " + c.subtle(trunc(f.html_url, w - 2))]}
            onSelect=${f => navigate("file", { owner: f.repository.owner.login, repo: f.repository.name, path: f.path, ref: f.url.match(/ref=([^&]+)/)?.[1] || "HEAD" })} />`;
    }

    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        ${searchBox}
        <${TabBar} tabs=${tabs} active=${type} width=${width} />
        ${body}
    <//>`;
}

// Tab inside the search box switches the search type.
function SearchInput({ onTab, ...props }) {
    useInput((input, key) => { if (key.tab) onTab(); });
    return html`<${TextInput} ...${props} />`;
}
