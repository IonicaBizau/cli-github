import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Kept compatible with the 1.x config file, so existing users stay logged in.
export const CONFIG_PATH = process.env.CLI_GITHUB_CONFIG || path.join(os.homedir(), ".github-config.json");

export function readConfig() {
    try {
        return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) || {};
    } catch {
        return {};
    }
}

export function writeConfig(patch) {
    const next = { ...readConfig(), ...patch };
    for (const key of Object.keys(next)) {
        if (next[key] === undefined) delete next[key];
    }
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), { mode: 0o600 });
    try { fs.chmodSync(CONFIG_PATH, 0o600); } catch {}
    return next;
}
