# My Week

A small installable web app (PWA) that shows my weekly schedule on my phone. It works offline, and ticks are saved on the device.

## Features

- **Today / Week** views with tickable tasks, a progress bar and a highlight on what's happening now
- **Change the plan on the phone**: tap ⋯ on any item to edit its time, mark it cancelled (e.g. a lecture is off) or delete it (with Undo); **+ Add** puts extra things on any day
- **Habit tracker** with daily ticks, streaks and a weekly grid
- **Stats** tab: tasks done per day, planned hours by type, habit days, plus summary tiles (hand-drawn SVG charts, tap a bar for details, "See the numbers" tables)
- **Copy my changes for Claude** (Week tab) copies a summary of edits and habit stats for planning next week
- Works offline; ticks, changes and habits are saved on the device (changes are per `weekId`, habits carry over)

## How it works

| File | What it does |
|---|---|
| `schedule.json` | **This week's plan.** The only file that changes each week. |
| `index.html` | Page structure: app bar, tabs (Today / Week / Roadmap) |
| `styles.css` | Look and feel, light and dark mode |
| `app.js` | Loads `schedule.json`, draws the days, saves ticks, highlights what's happening now |
| `sw.js` | Service worker: caches the app so it opens offline, always fetches the newest schedule when online |
| `manifest.webmanifest` | Lets the phone install it with a name and icon |

## Weekly update

1. Edit `schedule.json`: change `weekId` (e.g. `2026-w49`), `label`, `title`, and the `days`.
2. Commit and push to GitHub. GitHub Pages republishes in about a minute.
3. Open the app on your phone; the new week loads automatically.

Each block looks like this:

```json
{ "time": "12:30–2:10", "cat": "class", "title": "Systems Programming", "detail": "optional", "fixed": true }
```

`cat` is one of `exam`, `class`, `project`, `career`, `rest`, `sleep`. `fixed: true` means no checkbox (classes). Times are 12-hour without AM/PM and must be in order within a day.

If you change app files (not the schedule), bump `VERSION` in `sw.js` so phones pick up the new version.

## Run locally

```
node dev-server.js
```

Then open http://localhost:5173.
