import chalk from "chalk";
import { c, contributionColors } from "../ui/theme.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// weeks: [{ contributionDays: [{ date, contributionCount, contributionLevel, weekday }] }]
export function renderHeatmap(calendar, width) {
    const labelW = 4;
    const avail = width - labelW;
    const cell = avail >= calendar.weeks.length * 2 ? 2 : 1;
    const nWeeks = Math.min(calendar.weeks.length, Math.floor(avail / cell));
    const weeks = calendar.weeks.slice(-nWeeks);

    // Month labels
    let header = " ".repeat(labelW);
    let lastMonth = -1;
    let cursor = 0;
    weeks.forEach((w, i) => {
        const d = w.contributionDays[0];
        const m = new Date(d.date + "T00:00:00").getMonth();
        if (m !== lastMonth && i * cell >= cursor) {
            if (i < weeks.length - 2) {
                header += " ".repeat(i * cell - cursor) + MONTHS[m];
                cursor = i * cell + 3;
            }
            lastMonth = m;
        }
    });
    const lines = [c.muted(header)];

    const labels = ["", "Mon", "", "Wed", "", "Fri", ""];
    for (let day = 0; day < 7; day++) {
        let line = c.muted(labels[day].padEnd(labelW));
        for (const w of weeks) {
            const d = w.contributionDays.find(x => x.weekday === day);
            if (!d) { line += " ".repeat(cell); continue; }
            line += chalk.hex(contributionColors[d.contributionLevel] || contributionColors.NONE)("■") + (cell === 2 ? " " : "");
        }
        lines.push(line);
    }

    const legend = Object.values(contributionColors).map(col => chalk.hex(col)("■")).join(" ");
    const total = c.bold(calendar.totalContributions.toLocaleString()) + c.muted(" contributions in the last year");
    const streak = currentStreak(calendar);
    const streakText = streak ? c.muted("  ·  ") + c.orange(`🔥 ${streak}-day streak`) : "";
    lines.push(" ".repeat(labelW) + total + streakText + "   " + c.muted("Less ") + legend + c.muted(" More"));
    return lines;
}

export function currentStreak(calendar) {
    const days = calendar.weeks.flatMap(w => w.contributionDays);
    let i = days.length - 1;
    // Today not contributed yet shouldn't break the streak.
    if (i >= 0 && days[i].contributionCount === 0) i--;
    let n = 0;
    while (i >= 0 && days[i].contributionCount > 0) { n++; i--; }
    return n;
}

export const CONTRIBUTIONS_QUERY = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel weekday } }
      }
    }
  }
}`;
