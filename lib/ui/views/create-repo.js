import { useState } from "react";
import { Box, Text, useInput } from "ink";
import { html, useApp, useMeta, TextInput, Lines, Spinner } from "../core.js";
import { invalidatePages } from "../widgets.js";
import { c } from "../theme.js";
import { pad } from "../../util.js";

const FIELDS = [
    { key: "name", label: "Repository name", type: "text", placeholder: "my-awesome-project", required: true },
    { key: "description", label: "Description", type: "text", placeholder: "(optional)" },
    { key: "homepage", label: "Homepage", type: "text", placeholder: "(optional) https://…" },
    { key: "private", label: "Visibility", type: "toggle", on: "🔒 Private", off: "🌍 Public" },
    { key: "auto_init", label: "Add a README", type: "toggle", on: "✓ Yes", off: "✕ No" },
    { key: "submit", label: "", type: "button", text: " Create repository " },
];

export default function CreateRepo({ width, height }) {
    const { client, navigate, back, notify, me } = useApp();
    const [values, setValues] = useState({ name: "", description: "", homepage: "", private: false, auto_init: true });
    const [focus, setFocus] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    useMeta({ title: "New repository", url: "https://github.com/new", hints: [["↑/↓", "field"], ["space", "toggle"], ["⏎", "next / create"], ["esc", "cancel"]] });

    const submit = async () => {
        if (!values.name.trim()) { setError("Repository name is required."); setFocus(0); return; }
        setBusy(true); setError(null);
        try {
            const body = { ...values, name: values.name.trim() };
            if (!body.homepage) delete body.homepage;
            const repo = await client.post("/user/repos", body);
            invalidatePages("my-repos");
            notify(`Created ${repo.full_name} 🎉`, "success");
            navigate("repo", { owner: repo.owner.login, repo: repo.name }, { replace: true });
        } catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };

    const field = FIELDS[focus];
    useInput((input, key) => {
        if (busy) return;
        if (key.escape) return back();
        if (key.downArrow || (key.tab && !key.shift)) return setFocus(f => (f + 1) % FIELDS.length);
        if (key.upArrow || (key.tab && key.shift)) return setFocus(f => (f - 1 + FIELDS.length) % FIELDS.length);
        if (field.type === "toggle" && (input === " " || key.return || key.leftArrow || key.rightArrow)) {
            return setValues(v => ({ ...v, [field.key]: !v[field.key] }));
        }
        if (field.type === "button" && key.return) return submit();
    }, { isActive: true });

    const labelW = 18;
    const rows = [];
    FIELDS.forEach((f, i) => {
        const active = i === focus;
        const label = active ? c.accent(pad(f.label, labelW)) : c.muted(pad(f.label, labelW));
        if (f.type === "text") {
            rows.push(html`<${Box} key=${f.key} marginBottom=${1}>
                <${Text}>${(active ? c.accent("▌ ") : "  ") + label}<//>
                ${f.key === "name" ? html`<${Text}>${c.muted(me.login + " / ")}<//>` : null}
                <${TextInput} value=${values[f.key]} focus=${active && !busy} placeholder=${f.placeholder} width=${width - labelW - 20}
                    onChange=${v => setValues(s => ({ ...s, [f.key]: f.key === "name" ? v.replace(/[^\w.-]/g, "-") : v }))}
                    onSubmit=${() => setFocus(x => x + 1)} />
            <//>`);
        } else if (f.type === "toggle") {
            const on = values[f.key];
            rows.push(html`<${Box} key=${f.key} marginBottom=${1}>
                <${Text}>${(active ? c.accent("▌ ") : "  ") + label + (on ? c.green(f.on) : c.fg(f.off)) + (active ? c.subtle("   (space to toggle)") : "")}<//>
            <//>`);
        } else {
            const btn = active ? c.bgHex("#238636").bold.hex("#ffffff")(f.text) : c.bgHex("#21262d").hex("#3fb950")(f.text);
            rows.push(html`<${Box} key=${f.key} marginTop=${1}><${Text}>${"  " + " ".repeat(labelW) + btn}<//><//>`);
        }
    });

    return html`<${Box} flexDirection="column" width=${width} height=${height} paddingLeft=${4} paddingTop=${1}>
        <${Lines} width=${width - 4} lines=${[c.bold(c.fg("✚ Create a new repository")), c.muted("A repository contains all project files, including the revision history."), ""]} />
        ${rows}
        <${Box} marginTop=${1}>
            ${busy ? html`<${Spinner} label="Creating repository" />` : error ? html`<${Text}>${c.red("✕ " + error)}<//>` : null}
        <//>
    <//>`;
}
