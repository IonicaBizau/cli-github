import { Box } from "ink";
import { html, useApp, useMeta, useData, ScrollView, Loading, ErrorView, useRefresh } from "../core.js";
import { renderDiff } from "../../render/code.js";
import { c } from "../theme.js";
import { timeAgo, emojify, trunc, wrap } from "../../util.js";

export default function Commit({ owner, repo, sha, width, height }) {
    const { client } = useApp();
    const d = useData(`commit:${owner}/${repo}@${sha}`, async () => {
        const [meta, diff] = await Promise.all([
            client.get(`/repos/${owner}/${repo}/commits/${sha}`),
            client.get(`/repos/${owner}/${repo}/commits/${sha}`, { accept: "application/vnd.github.diff", raw: true }),
        ]);
        return { meta, diff };
    });
    useRefresh(d.reload);
    useMeta({ title: `${repo}@${sha.slice(0, 7)}`, url: `https://github.com/${owner}/${repo}/commit/${sha}`, hints: [["j/k", "scroll"]] }, [sha]);
    if (d.loading) return html`<${Loading} height=${height} label="Fetching commit" />`;
    if (d.error) return html`<${ErrorView} error=${d.error} height=${height} />`;
    const { meta, diff } = d.data;
    const w = width - 4;
    const [subject, ...rest] = meta.commit.message.split("\n");
    const lines = [
        "",
        "  " + c.bold(c.fg(emojify(subject))),
        ...rest.join("\n").trim().split("\n").filter(Boolean).flatMap(l => wrap(c.muted(emojify(l)), w)).map(l => "  " + l),
        "",
        "  " + c.bold(c.fg(meta.author?.login || meta.commit.author.name)) + c.muted(" committed " + timeAgo(meta.commit.author.date))
            + (meta.commit.verification?.verified ? c.green("  ✓ Verified") : "")
            + c.subtle("  ·  ") + c.accent(meta.sha.slice(0, 12))
            + c.subtle("  ·  ") + c.green("+" + meta.stats.additions) + " " + c.red("−" + meta.stats.deletions)
            + c.muted(` in ${meta.files.length} file${meta.files.length === 1 ? "" : "s"}`),
        "",
        ...renderDiff(diff.length > 2e6 ? diff.slice(0, 2e6) : diff, width - 2).map(l => trunc(l, width - 2)),
    ];
    return html`<${Box} width=${width} height=${height}><${ScrollView} lines=${lines} width=${width} height=${height} /><//>`;
}
