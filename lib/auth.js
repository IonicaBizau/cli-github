import { execFileSync } from "node:child_process";
import { readConfig, writeConfig } from "./config.js";
import { createClient } from "./api.js";

export const NEW_TOKEN_URL = "https://github.com/settings/tokens/new?description=CLI%20GitHub&scopes=repo,read:org,notifications,user,delete_repo";

function ghCliToken() {
    try {
        return execFileSync("gh", ["auth", "token"], { stdio: ["ignore", "pipe", "ignore"], timeout: 3000 })
            .toString().trim() || null;
    } catch {
        return null;
    }
}

// Tokens to try, in order of precedence.
export function tokenCandidates() {
    const out = [];
    if (process.env.GITHUB_TOKEN) out.push({ token: process.env.GITHUB_TOKEN, source: "GITHUB_TOKEN" });
    if (process.env.GH_TOKEN) out.push({ token: process.env.GH_TOKEN, source: "GH_TOKEN" });
    const conf = readConfig();
    if (conf.token) out.push({ token: conf.token, source: "config" });
    const gh = ghCliToken();
    if (gh) out.push({ token: gh, source: "gh" });
    return out;
}

export async function verifyToken(token) {
    const client = createClient(token);
    const user = await client.get("/user");
    return { client, user };
}

// Returns { client, user, source } for the first working token, or null.
export async function autoLogin() {
    for (const cand of tokenCandidates()) {
        try {
            const { client, user } = await verifyToken(cand.token);
            return { client, user, source: cand.source };
        } catch (err) {
            if (err.status && err.status !== 401) throw err;
        }
    }
    return null;
}

export function saveLogin(user, token) {
    writeConfig({ username: user.login, token });
}

export function logout() {
    writeConfig({ username: undefined, token: undefined });
}
