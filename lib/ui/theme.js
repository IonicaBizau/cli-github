import chalk from "chalk";

// GitHub "dark default" inspired palette.
export const colors = {
    fg: "#e6edf3",
    muted: "#8b949e",
    subtle: "#6e7681",
    border: "#30363d",
    accent: "#58a6ff",
    green: "#3fb950",
    red: "#f85149",
    purple: "#a371f7",
    orange: "#d29922",
    yellow: "#e3b341",
    pink: "#db61a2",
    cyan: "#39c5cf",
    selBg: "#1f3a5f",
    headerBg: "#161b22",
    codeBg: "#161b22",
};

export const c = {
    fg: chalk.hex(colors.fg),
    muted: chalk.hex(colors.muted),
    subtle: chalk.hex(colors.subtle),
    border: chalk.hex(colors.border),
    accent: chalk.hex(colors.accent),
    green: chalk.hex(colors.green),
    red: chalk.hex(colors.red),
    purple: chalk.hex(colors.purple),
    orange: chalk.hex(colors.orange),
    yellow: chalk.hex(colors.yellow),
    pink: chalk.hex(colors.pink),
    cyan: chalk.hex(colors.cyan),
    bold: chalk.bold,
    sel: chalk.bgHex(colors.selBg),
    code: chalk.bgHex(colors.codeBg).hex("#ff7b72"),
    hex: h => chalk.hex(h),
    bgHex: h => chalk.bgHex(h),
};

// Contribution graph levels (GitHub dark theme).
export const contributionColors = {
    NONE: "#21262d",
    FIRST_QUARTILE: "#0e4429",
    SECOND_QUARTILE: "#006d32",
    THIRD_QUARTILE: "#26a641",
    FOURTH_QUARTILE: "#39d353",
};

// A subset of linguist colors.
const LANG = {
    JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", Go: "#00ADD8",
    Rust: "#dea584", Java: "#b07219", "C++": "#f34b7d", C: "#555555", "C#": "#178600",
    Ruby: "#701516", PHP: "#4F5D95", Swift: "#F05138", Kotlin: "#A97BFF", Dart: "#00B4AB",
    Shell: "#89e051", HTML: "#e34c26", CSS: "#563d7c", SCSS: "#c6538c", Vue: "#41b883",
    Svelte: "#ff3e00", Lua: "#000080", Haskell: "#5e5086", Elixir: "#6e4a7e", Erlang: "#B83998",
    Clojure: "#db5855", Scala: "#c22d40", "Objective-C": "#438eff", Perl: "#0298c3",
    R: "#198CE7", Julia: "#a270ba", Zig: "#ec915c", Nix: "#7e7eff", Dockerfile: "#384d54",
    Makefile: "#427819", "Jupyter Notebook": "#DA5B0B", TeX: "#3D6117", Vim: "#199f4b",
    "Vim Script": "#199f4b", OCaml: "#ef7a08", Elm: "#60B5CC", CoffeeScript: "#244776",
    PowerShell: "#012456", Assembly: "#6E4C13", MDX: "#fcb32c", Astro: "#ff5a03",
    Solidity: "#AA6746", HCL: "#844FBA", Nim: "#ffc200", Crystal: "#000100", "F#": "#b845fc",
    Groovy: "#4298b8", Batchfile: "#C1F12E", Markdown: "#083fa1", Less: "#1d365d",
    Stylus: "#ff6347", Pug: "#a86454", Handlebars: "#f7931e", EJS: "#a91e50",
};

export function langColor(name) {
    return LANG[name] || "#8b949e";
}

export const LOGO = [
    "   ▄▄████▄▄   ",
    " ▄██████████▄ ",
    "███▀▀▀▀▀▀▀▀███",
    "██▌        ▐██",
    "██▌        ▐██",
    "▀██▄▄    ▄▄██▀",
    "  ▀█▌    ▐█▀  ",
];
