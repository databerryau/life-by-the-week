# Life by the Week

Your life as a grid of weeks. Six short questions fill in the first version, then you can colour in more stages, mark milestones, plans and world events, and save it as a PNG.

**Try it:** https://databerryau.github.io/life-by-the-week/

Inspired by [Your Life in Weeks](https://waitbutwhy.com/2014/05/life-weeks.html) by Tim Urban.

- No build step and no dependencies. Open `index.html`, or serve the folder.
- Everything is kept in the browser's local storage. Nothing is sent anywhere.
- Each row starts on a birthday and has 52 squares. The last square of a row covers the extra day or two, so the weeks lived total (days ÷ 7) runs slightly ahead of the number of filled squares.

## Files

| File | What it does |
|---|---|
| `events.js` | World event packs, with the Wikipedia article behind each date |
| `presets.js` | Ready-made stages, milestones, plans and counts, plus the example life |
| `dates.js` | Date and week maths |
| `draw.js` | Squares, poster and sharing image |
| `store.js` | Saving, loading and checking backups |
| `ui.js` | Small helpers for building the page |
| `survey.js` | The six opening questions |
| `app.js` | The page itself: panels, dialogs, saving and loading |
| `preview.png` | The picture shown when someone shares the link |

## Checks

    node tests/run.cjs
    node tools/check-events.cjs

The second one needs the internet. It looks for each event's date in its Wikipedia article.

## Font

Barlow, by The Barlow Project Authors, under the SIL Open Font License 1.1. See `fonts/LICENSE.txt`.
