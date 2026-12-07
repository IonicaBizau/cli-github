import { useState } from "react";
import { Box, Text, useInput } from "ink";
import { html, TextInput, Lines, Spinner, AppContext } from "../core.js";
import { verifyToken, saveLogin, NEW_TOKEN_URL } from "../../auth.js";
import { c, LOGO } from "../theme.js";
import { openUrl } from "../../util.js";

// Shown when no working token was found. Needs only a minimal context (lock()).
export default function Login({ width, height, onLogin, reason }) {
    const [token, setToken] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(reason || null);
    const lockCtx = { lock: () => () => {} };

    useInput((input, key) => {
        if (key.ctrl && input === "o") openUrl(NEW_TOKEN_URL);
        if (key.ctrl && input === "c") process.exit(0);
    });

    const submit = async value => {
        value = value.trim();
        if (!value) return;
        setBusy(true); setError(null);
        try {
            const { client, user } = await verifyToken(value);
            saveLogin(user, value);
            onLogin({ client, user });
        } catch (e) {
            setBusy(false);
            setError(e.status === 401 ? "That token was rejected by GitHub (401 Bad credentials)." : e.message);
        }
    };

    const lines = [
        ...(height >= 30 ? [...LOGO.map(l => c.fg(l)), ""] : []),
        c.bold(c.fg("Welcome to CLI GitHub")),
        c.muted("A fancy GitHub client for your terminal."),
        "",
        c.fg("Sign in with a personal access token:"),
        "",
        c.muted("  1. Press ") + c.accent("ctrl+o") + c.muted(" to open the token page (or visit:)"),
        "     " + c.accent.underline("github.com/settings/tokens/new"),
        c.muted("  2. Generate a token (scopes ") + c.fg("repo, read:org, notifications, user") + c.muted(")"),
        c.muted("  3. Paste it below and press ") + c.accent("⏎"),
        "",
        c.subtle("Tip: GITHUB_TOKEN / GH_TOKEN and the gh CLI login are picked up automatically."),
        "",
    ];
    return html`<${AppContext.Provider} value=${lockCtx}>
        <${Box} width=${width} height=${height} flexDirection="column" alignItems="center" justifyContent="center">
            <${Lines} lines=${lines} width=${Math.min(width - 2, 76)} />
            <${Box} borderStyle="round" borderColor="#58a6ff" width=${Math.min(width - 2, 76)} paddingLeft=${1}>
                <${Text}>${c.muted("Token ")}<//>
                ${busy ? html`<${Spinner} label="Verifying" />` : html`<${TextInput} value=${token} onChange=${setToken} onSubmit=${submit} mask="•" placeholder="ghp_… or github_pat_…" width=${60} onCancel=${() => process.exit(0)} />`}
            <//>
            <${Box} height=${1}>${error ? html`<${Text}>${c.red("✕ " + error)}<//>` : null}<//>
        <//>
    <//>`;
}
