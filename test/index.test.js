import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTarget, routeFromUrl, num, timeAgo, pad, trunc, stringWidth, emojify } from "../lib/util.js";
import { renderMarkdown } from "../lib/render/markdown.js";
import { renderHeatmap, currentStreak } from "../lib/render/heatmap.js";
import { imageToLines } from "../lib/render/avatar.js";
import { describeEvent } from "../lib/render/items.js";
import { languageFor } from "../lib/render/code.js";
import { PNG } from "pngjs";

const strip = s => s.replace(/\x1b\[[0-9;]*m/g, "");

test("parseTarget understands users, repos, issues and URLs", () => {
    assert.deepEqual(parseTarget("torvalds"), { view: "profile", props: { login: "torvalds" } });
    assert.deepEqual(parseTarget("@torvalds"), { view: "profile", props: { login: "torvalds" } });
    assert.deepEqual(parseTarget("nodejs/node"), { view: "repo", props: { owner: "nodejs", repo: "node" } });
    assert.deepEqual(parseTarget("nodejs/node.git"), { view: "repo", props: { owner: "nodejs", repo: "node" } });
    assert.deepEqual(parseTarget("nodejs/node#42"), { view: "issue", props: { owner: "nodejs", repo: "node", number: 42 } });
    assert.deepEqual(parseTarget("https://github.com/nodejs/node/pull/7"), { view: "issue", props: { owner: "nodejs", repo: "node", number: 7 } });
    assert.equal(parseTarget(""), null);
    assert.equal(parseTarget("not a target!"), null);
});

test("routeFromUrl maps API urls to views", () => {
    assert.deepEqual(routeFromUrl("https://api.github.com/repos/a/b/issues/3"), { view: "issue", props: { owner: "a", repo: "b", number: 3 } });
    assert.deepEqual(routeFromUrl("https://api.github.com/repos/a/b/pulls/4"), { view: "issue", props: { owner: "a", repo: "b", number: 4 } });
    assert.deepEqual(routeFromUrl("https://api.github.com/repos/a/b/commits/abc123"), { view: "commit", props: { owner: "a", repo: "b", sha: "abc123" } });
    assert.deepEqual(routeFromUrl("https://api.github.com/repos/a/b/releases/1"), { view: "repo", props: { owner: "a", repo: "b", tab: "releases" } });
    assert.deepEqual(routeFromUrl("https://api.github.com/repos/a/b"), { view: "repo", props: { owner: "a", repo: "b" } });
    assert.equal(routeFromUrl(null), null);
});

test("formatting helpers", () => {
    assert.equal(num(999), "999");
    assert.equal(num(1500), "1.5k");
    assert.equal(num(86000), "86k");
    assert.equal(num(2_400_000), "2.4m");
    assert.equal(timeAgo(new Date()), "just now");
    assert.equal(timeAgo(new Date(Date.now() - 3 * 3600e3)), "3h ago");
    assert.equal(stringWidth(pad("ab", 5)), 5);
    assert.equal(stringWidth(pad("🔥x", 5, "right")), 5);
    assert.ok(stringWidth(trunc("hello world", 6)) <= 6);
    assert.equal(emojify(":tada: done"), "🎉 done");
    assert.equal(emojify(":not_an_emoji:"), ":not_an_emoji:");
});

test("markdown renders headings, lists, code and tables within the width", () => {
    const md = "# Title\n\nSome **bold** text and `code`.\n\n- one\n- [x] two\n\n```js\nconst a = 1;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
    const lines = renderMarkdown(md, 40);
    const text = lines.map(strip).join("\n");
    assert.match(text, /Title/);
    assert.match(text, /• one/);
    assert.match(text, /✓ two/);
    assert.match(text, /const a = 1;/);
    assert.match(text, /│ a\s+│ b\s+│/);
    for (const l of lines) assert.ok(stringWidth(l) <= 40, `line too wide: ${strip(l)}`);
});

test("markdown strips html and keeps image alt text", () => {
    const text = renderMarkdown('<p align="center"><img alt="Logo" src="x.png"></p>\n\nHello', 40).map(strip).join("\n");
    assert.match(text, /\[Logo\]/);
    assert.doesNotMatch(text, /<p/);
});

function calendar(counts) {
    const days = counts.map((n, i) => ({
        date: new Date(Date.UTC(2026, 0, 4 + i)).toISOString().slice(0, 10),
        contributionCount: n, weekday: i % 7,
        contributionLevel: n ? "FOURTH_QUARTILE" : "NONE",
    }));
    const weeks = [];
    for (let i = 0; i < days.length; i += 7) weeks.push({ contributionDays: days.slice(i, i + 7) });
    return { totalContributions: counts.reduce((a, b) => a + b, 0), weeks };
}

test("streak ignores a quiet today", () => {
    assert.equal(currentStreak(calendar([1, 0, 1, 1, 1, 0])), 3);
    assert.equal(currentStreak(calendar([1, 1, 1])), 3);
    assert.equal(currentStreak(calendar([0, 0])), 0);
});

test("heatmap has a header, 7 day rows and a legend", () => {
    const lines = renderHeatmap(calendar(Array.from({ length: 70 }, (_, i) => i % 3)), 80);
    assert.equal(lines.length, 9);
    assert.match(strip(lines[8]), /contributions in the last year/);
});

test("avatar renders half-block rows from a PNG", () => {
    const png = new PNG({ width: 4, height: 4 });
    png.data.fill(255);
    const lines = imageToLines(PNG.sync.write(png), 4, 2, { round: false });
    assert.equal(lines.length, 2);
    assert.equal(strip(lines[0]), "▀▀▀▀");
});

test("events describe themselves and link to their target", () => {
    const base = { actor: { login: "alice" }, repo: { name: "o/r" }, created_at: new Date().toISOString() };
    const pr = describeEvent({ ...base, type: "PullRequestEvent", payload: { action: "closed", pull_request: { number: 5, merged: true, title: "Fix" } } });
    assert.match(strip(pr.text), /alice merged pull request #5 in o\/r/);
    assert.deepEqual(pr.target, { view: "issue", props: { owner: "o", repo: "r", number: 5 } });
    const star = describeEvent({ ...base, type: "WatchEvent", payload: {} });
    assert.deepEqual(star.target, { view: "repo", props: { owner: "o", repo: "r" } });
});

test("languageFor maps file names to highlight.js languages", () => {
    assert.equal(languageFor("src/index.ts"), "typescript");
    assert.equal(languageFor("Dockerfile"), "dockerfile");
    assert.equal(languageFor("a/b/Makefile"), "makefile");
    assert.equal(languageFor("x.py"), "python");
});

test("mediaKind picks a preview from the file name", async () => {
    const { mediaKind, fitCells } = await import("../lib/render/image.js");
    assert.equal(mediaKind("a/b/logo.PNG"), "image");
    assert.equal(mediaKind("demo.gif"), "image");
    assert.equal(mediaKind("icon.svg"), "svg");
    assert.equal(mediaKind("clip.mp4"), "video");
    assert.equal(mediaKind("data.tsv"), "tsv");
    assert.equal(mediaKind("index.js"), null);
    assert.deepEqual(fitCells(200, 100, 50, 50), { cols: 50, rows: 13 });
});

test("CSV parser handles quotes, escapes and newlines", async () => {
    const { parseDelimited, renderTable } = await import("../lib/render/table.js");
    assert.deepEqual(parseDelimited('a,b\r\n"x, y","say ""hi""\nthere"\n'), [["a", "b"], ["x, y", 'say "hi"\nthere']]);
    assert.deepEqual(parseDelimited("a\tb\n1\t2", "\t"), [["a", "b"], ["1", "2"]]);
    const t = renderTable("n,v\nx,10\ny,2\n");
    assert.equal(t.rows, 2);
    assert.equal(t.cols, 2);
    assert.match(strip(t.body[2]), /^x +│ +10$/);
});
