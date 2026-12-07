import { useState } from "react";
import { Box } from "ink";
import { html, useApp, useMeta, useTabs, TabBar, useKeys, Lines } from "../core.js";
import { ResourceList } from "../widgets.js";
import { repoLines } from "../../render/items.js";
import { c, langColor } from "../theme.js";
import chalk from "chalk";

const PERIODS = [
    { key: "day", label: "Today", days: 1 },
    { key: "week", label: "This week", days: 7 },
    { key: "month", label: "This month", days: 30 },
    { key: "year", label: "This year", days: 365 },
];
const LANGS = [null, "javascript", "typescript", "python", "go", "rust", "java", "c++", "c", "ruby", "swift", "kotlin", "zig", "shell"];
const LABEL = { javascript: "JavaScript", typescript: "TypeScript", python: "Python", go: "Go", rust: "Rust", java: "Java", "c++": "C++", c: "C", ruby: "Ruby", swift: "Swift", kotlin: "Kotlin", zig: "Zig", shell: "Shell" };

const since = days => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);

// "Trending" approximated with the search API: most starred repos created recently.
export default function Explore({ width, height }) {
    const { navigate } = useApp();
    const [period, , periodIdx] = useTabs(PERIODS, "week");
    const [lang, setLang] = useState(0);
    useKeys(input => {
        if (input === "a") { setLang(l => (l + 1) % LANGS.length); return true; }
        if (input === "A") { setLang(l => (l - 1 + LANGS.length) % LANGS.length); return true; }
    });
    useMeta({ title: "Explore", url: "https://github.com/trending", hints: [["⇥", "period"], ["a/A", "language"], ["⏎", "open"]] });

    const days = PERIODS[periodIdx].days;
    const q = `created:>${since(days)}` + (LANGS[lang] ? ` language:${LANGS[lang]}` : "");
    const cacheKey = "trending:" + q;
    const langLine = " " + c.muted("Language: ") + LANGS.map((l, i) => {
        const name = l ? LABEL[l] : "All";
        const dot = l ? chalk.hex(langColor(LABEL[l]))("●") + " " : "";
        return i === lang ? c.bold(c.fg("[" + dot + name + "]")) : c.subtle(name);
    }).join(" ");
    return html`<${Box} flexDirection="column" width=${width} height=${height}>
        <${Lines} width=${width} lines=${["", " " + c.bold(c.fg("🔥 Trending repositories")) + c.muted("  — the most starred projects created recently"), langLine, ""]} />
        <${TabBar} tabs=${PERIODS} active=${periodIdx} width=${width} />
        <${ResourceList} key=${cacheKey} cacheKey=${cacheKey} width=${width} height=${height - 6}
            fetchPage=${(page, cl) => cl.get("/search/repositories", { query: { q, sort: "stars", order: "desc", per_page: 30, page } }).then(r => ({ items: r.items, total: r.total_count }))}
            renderItem=${repoLines} onSelect=${r => navigate("repo", { owner: r.owner.login, repo: r.name })} />
    <//>`;
}
