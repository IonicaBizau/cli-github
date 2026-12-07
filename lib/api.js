// A small GitHub REST + GraphQL client built on the native fetch API.

const API = process.env.GITHUB_API_URL || "https://api.github.com";
const USER_AGENT = "cli-github";

export class GitHubError extends Error {
    constructor(message, status, body) {
        super(message);
        this.status = status;
        this.body = body;
    }
}

export function createClient(token) {
    const listeners = new Set();
    const cache = new Map();
    const rate = { remaining: null, limit: null, reset: null };

    const headers = (extra = {}) => ({
        "User-Agent": USER_AGENT,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...extra,
    });

    function trackRate(res) {
        const remaining = res.headers.get("x-ratelimit-remaining");
        const resource = res.headers.get("x-ratelimit-resource");
        if (remaining !== null && resource === "core") {
            rate.remaining = Number(remaining);
            rate.limit = Number(res.headers.get("x-ratelimit-limit"));
            rate.reset = Number(res.headers.get("x-ratelimit-reset"));
            listeners.forEach(fn => fn({ ...rate }));
        }
    }

    async function request(method, pathOrUrl, { body, accept, raw, query } = {}) {
        let url = pathOrUrl.startsWith("http") ? pathOrUrl : API + pathOrUrl;
        if (query) {
            const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null));
            url += (url.includes("?") ? "&" : "?") + qs;
        }
        const res = await fetch(url, {
            method,
            headers: headers({
                ...(accept ? { Accept: accept } : {}),
                ...(body ? { "Content-Type": "application/json" } : {}),
            }),
            body: body ? JSON.stringify(body) : undefined,
        });
        trackRate(res);

        if (!res.ok) {
            let data = null;
            try { data = await res.json(); } catch {}
            let message = data?.message || `${res.status} ${res.statusText}`;
            if (res.status === 403 && rate.remaining === 0) {
                message = `API rate limit exceeded. Resets ${new Date(rate.reset * 1000).toLocaleTimeString()}.`;
            }
            if (data?.errors?.length) {
                message += ": " + data.errors.map(e => e.message || e.code).join(", ");
            }
            throw new GitHubError(message, res.status, data);
        }
        if (res.status === 204 || res.status === 205) return null;
        if (raw === "buffer") return Buffer.from(await res.arrayBuffer());
        if (raw) return res.text();
        const text = await res.text();
        return text ? JSON.parse(text) : null;
    }

    const client = {
        token,
        rate,
        onRate(fn) { listeners.add(fn); return () => listeners.delete(fn); },

        request,
        get: (p, opts) => request("GET", p, opts),
        post: (p, body, opts) => request("POST", p, { ...opts, body }),
        put: (p, body, opts) => request("PUT", p, { ...opts, body }),
        patch: (p, body, opts) => request("PATCH", p, { ...opts, body }),
        del: (p, opts) => request("DELETE", p, opts),

        async graphql(query, variables = {}) {
            const res = await request("POST", "/graphql", { body: { query, variables } });
            if (res.errors?.length) throw new GitHubError(res.errors.map(e => e.message).join("; "), 200, res);
            return res.data;
        },

        // Memoised GET, keyed by URL. Lets "back" navigation be instant.
        async cached(key, fn, { force } = {}) {
            if (!force && cache.has(key)) return cache.get(key);
            const promise = fn();
            cache.set(key, promise);
            try {
                return await promise;
            } catch (err) {
                cache.delete(key);
                throw err;
            }
        },
        invalidate(prefix) {
            for (const key of cache.keys()) {
                if (!prefix || key.startsWith(prefix)) cache.delete(key);
            }
        },
    };
    return client;
}

// Path helpers
export const enc = s => s.split("/").map(encodeURIComponent).join("/");
