import { useEffect, useState } from "react";
import { Box, Text, useInput } from "ink";
import { html, useApp, useMeta, TextInput, Lines } from "../core.js";
import { Composer } from "../compose.js";
import { invalidatePages } from "../widgets.js";
import { c } from "../theme.js";

export default function NewIssue({ owner, repo, width, height }) {
    const { client, navigate, back, notify, lock } = useApp();
    const [title, setTitle] = useState("");
    const [body, setBody] = useState("");
    const [focus, setFocus] = useState("title");
    const [preview, setPreview] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [armed, setArmed] = useState(false);
    // The form owns the keyboard (also in preview mode), so "q" or "n" type text instead of navigating.
    useEffect(() => lock(), []); // eslint-disable-line
    useMeta({
        title: `${owner}/${repo} · New issue`, url: `https://github.com/${owner}/${repo}/issues/new`,
        hints: [["⇥", "title / body"], ["ctrl+s", "create"], ["ctrl+p", "preview"], ["esc", "cancel"]],
    }, [owner, repo]);

    const submit = async () => {
        if (!title.trim()) { setError("A title is required."); setFocus("title"); return; }
        setBusy(true); setError(null);
        try {
            const issue = await client.post(`/repos/${owner}/${repo}/issues`, { title: title.trim(), body });
            invalidatePages(`issues:${owner}/${repo}:`);
            client.invalidate(`repo:${owner}/${repo}`);
            notify(`Opened issue #${issue.number}`, "success");
            navigate("issue", { owner, repo, number: issue.number }, { replace: true });
        } catch (e) {
            setError(e.status === 410 ? "Issues are disabled for this repository." : e.message);
            setBusy(false);
        }
    };

    useInput((input, key) => {
        if (busy) return;
        if (key.escape) {
            if ((title || body) && !armed) { setArmed(true); notify("Press esc again to discard this issue"); return; }
            return back();
        }
        setArmed(false);
        if (key.tab) { setFocus(f => f === "title" ? "body" : "title"); return; }
        if (key.ctrl && input === "s") return submit();
        if (key.ctrl && input === "p") { setPreview(p => !p); setFocus("body"); return; }
    });

    const w = width - 4;
    return html`<${Box} flexDirection="column" width=${width} height=${height} paddingLeft=${2} paddingTop=${1}>
        <${Lines} width=${w} lines=${[c.bold(c.fg("✚ New issue")) + c.muted("  in ") + c.accent(`${owner}/${repo}`), ""]} />
        <${Box} marginBottom=${1}>
            <${Text}>${(focus === "title" ? c.accent("▌ ") : "  ") + (focus === "title" ? c.accent("Title  ") : c.muted("Title  "))}<//>
            <${TextInput} value=${title} onChange=${v => { setTitle(v); setError(null); }} focus=${focus === "title" && !busy} placeholder="A short summary of the issue" width=${w - 12}
                onSubmit=${() => setFocus("body")} />
        <//>
        <${Composer} label="Description" value=${body} onChange=${v => { setBody(v); setError(null); }} focus=${focus === "body"} preview=${preview} busy=${busy} error=${error}
            width=${w} height=${height - 5} placeholder="Describe the issue. Markdown is supported."
            hints="ctrl+s create issue  ·  ctrl+p preview  ·  tab title / body  ·  esc cancel" />
    <//>`;
}
