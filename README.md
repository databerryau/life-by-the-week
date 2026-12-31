# Life by the Week

Your life as a grid of weeks. Six short questions fill in the first version, then you can colour in more stages, mark milestones, plans and world events, list what matters most, count the weekends left with your kids, and save it as a PNG. Where two stages overlap, like work and raising kids, each square is split between them.

**Try it:** https://databerryau.github.io/life-by-the-week/

![Four made-up lives side by side, each drawn as a grid of coloured squares with one square per week](samples/four-lives.png)

The original idea is [Your Life in Weeks](https://waitbutwhy.com/2014/05/life-weeks.html) by Tim Urban of [Wait But Why](https://waitbutwhy.com). This app isn't connected with them.

- No build step and no dependencies. Open `index.html`, or serve the folder.
- Private. What you enter is kept in your own browser's local storage. Nothing is sent, collected or tracked.
- Each row starts on a birthday and has 52 squares. The last square of a row covers the extra day or two, so the weeks lived total (days ÷ 7) runs slightly ahead of the number of filled squares.
- On a phone, the week you tap and the menu stay at the bottom of the screen. From 1000px wide, the grid and the panels sit side by side.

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

## Samples

The people in `samples/` are made up, so the pictures are fine to share. The ones ending in `-share` are 4:5 for social feeds, and `four-lives.png` is 16:9 for wider posts.

| Ruby, 28 weeks | Priya, 29 | Sam, 48 | Frank, 71 |
|---|---|---|---|
| ![Ruby's sharing image](samples/ruby-share.png) | ![Priya's sharing image](samples/priya-share.png) | ![Sam's sharing image](samples/sam-share.png) | ![Frank's sharing image](samples/frank-share.png) |
| [Poster](samples/ruby-poster.png) | [Poster](samples/priya-poster.png) | [Poster](samples/sam-poster.png) | [Poster](samples/frank-poster.png) |

`node tools/make-samples.cjs 2026-12-31` draws them again as they stood on that date. It needs Edge or Chrome.

## Checks

    node tests/run.cjs
    node tools/check-events.cjs

The second one needs the internet. It looks for each event's date in its Wikipedia article.

## Releasing

Pushing `main` updates the live site. GitHub lets browsers keep a file for ten minutes, so first raise the `?v=` number on every script and the stylesheet in `index.html`. That way nobody gets a mix of old and new files.

## Font

Barlow, by The Barlow Project Authors, under the SIL Open Font License 1.1. See `fonts/LICENSE.txt`.
