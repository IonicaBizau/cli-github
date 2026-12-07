import { highlight, supportsLanguage } from "cli-highlight";
import { c } from "../ui/theme.js";
import { pad, stringWidth } from "../util.js";
import chalk from "chalk";

const EXT = {
    js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript",
    py: "python", rb: "ruby", go: "go", rs: "rust", java: "java", kt: "kotlin", swift: "swift", c: "c", h: "c",
    cc: "cpp", cpp: "cpp", hpp: "cpp", cs: "csharp", php: "php", sh: "bash", bash: "bash", zsh: "bash",
    json: "json", yml: "yaml", yaml: "yaml", toml: "ini", ini: "ini", md: "markdown", html: "xml", xml: "xml",
    svg: "xml", css: "css", scss: "scss", less: "less", sql: "sql", lua: "lua", pl: "perl", r: "r",
    dart: "dart", scala: "scala", hs: "haskell", ex: "elixir", exs: "elixir", erl: "erlang", clj: "clojure",
    vim: "vim", dockerfile: "dockerfile", makefile: "makefile", mk: "makefile", gradle: "groovy", groovy: "groovy",
    diff: "diff", patch: "diff", vue: "xml", zig: "zig", nix: "nix", tf: "ini", proto: "protobuf",
};

const THEME = {
    keyword: chalk.hex("#ff7b72"),
    built_in: chalk.hex("#ffa657"),
    type: chalk.hex("#ffa657"),
    literal: chalk.hex("#79c0ff"),
    number: chalk.hex("#79c0ff"),
    regexp: chalk.hex("#a5d6ff"),
    string: chalk.hex("#a5d6ff"),
    subst: chalk.hex("#e6edf3"),
    symbol: chalk.hex("#79c0ff"),
    class: chalk.hex("#ffa657"),
    function: chalk.hex("#d2a8ff"),
    title: chalk.hex("#d2a8ff"),
    params: chalk.hex("#e6edf3"),
    comment: chalk.hex("#8b949e").italic,
    doctag: chalk.hex("#ff7b72"),
    meta: chalk.hex("#79c0ff"),
    "meta-keyword": chalk.hex("#ff7b72"),
    "meta-string": chalk.hex("#a5d6ff"),
    tag: chalk.hex("#7ee787"),
    name: chalk.hex("#7ee787"),
    attr: chalk.hex("#79c0ff"),
    attribute: chalk.hex("#79c0ff"),
    variable: chalk.hex("#ffa657"),
    "template-variable": chalk.hex("#ffa657"),
    "selector-tag": chalk.hex("#7ee787"),
    "selector-class": chalk.hex("#d2a8ff"),
    "selector-id": chalk.hex("#79c0ff"),
    addition: chalk.hex("#3fb950"),
    deletion: chalk.hex("#f85149"),
    section: chalk.hex("#79c0ff").bold,
    bullet: chalk.hex("#ffa657"),
    link: chalk.hex("#a5d6ff").underline,
    emphasis: chalk.italic,
    strong: chalk.bold,
    default: s => s,
};

export function languageFor(filename) {
    const base = filename.split("/").pop().toLowerCase();
    if (base === "dockerfile") return "dockerfile";
    if (base === "makefile") return "makefile";
    const ext = base.includes(".") ? base.split(".").pop() : "";
    return EXT[ext] || ext;
}

export function highlightCode(code, lang) {
    const language = lang && supportsLanguage(lang) ? lang : lang && EXT[lang] && supportsLanguage(EXT[lang]) ? EXT[lang] : null;
    if (!language) return c.fg(code);
    try {
        return highlight(code, { language, theme: THEME, ignoreIllegals: true });
    } catch {
        return code;
    }
}

// Renders a file with line numbers. Long lines are cut, not wrapped, so numbers line up.
export function renderCodeFile(text, filename, width) {
    const lang = languageFor(filename);
    const src = text.length > 400000 ? text.slice(0, 400000) : text;
    const lines = highlightCode(src.replace(/\t/g, "    "), lang).split("\n");
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    const gw = String(lines.length).length;
    return lines.map((l, i) => c.subtle(pad(String(i + 1), gw, "right")) + c.border(" │ ") + l);
}

export function renderDiff(diff, width) {
    const out = [];
    for (const raw of String(diff).replace(/\t/g, "    ").split("\n")) {
        if (raw.startsWith("diff --git")) {
            const file = raw.replace(/^diff --git a\/(.*) b\/.*$/, "$1");
            if (out.length) out.push("");
            out.push(chalk.bgHex("#1f2937").bold(pad(" 📄 " + file, width)));
        } else if (/^(index |--- |\+\+\+ |new file|deleted file|similarity|rename |old mode|new mode)/.test(raw)) {
            continue;
        } else if (raw.startsWith("@@")) {
            out.push(c.cyan(raw));
        } else if (raw.startsWith("+")) {
            out.push(chalk.bgHex("#12261e").hex("#7ee787")(pad(raw, width)));
        } else if (raw.startsWith("-")) {
            out.push(chalk.bgHex("#2d1517").hex("#ffa198")(pad(raw, width)));
        } else {
            out.push(c.fg(raw));
        }
    }
    return out;
}
