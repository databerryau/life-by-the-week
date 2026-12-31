// Checks that each event's date appears in its Wikipedia article.
// Usage: node tools/check-events.cjs [--context]
// Prints the dates it could not find, and with --context the text around each match.
const path = require('path');
const PACKS = require(path.join(__dirname, '..', 'events.js'));
const showContext = process.argv.includes('--context');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

async function ask(params) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://en.wikipedia.org/w/api.php', {
      method: 'POST', body: params,
      headers: { 'User-Agent': 'event-date-checker/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    if (res.status !== 429 || attempt === 2) return res;
    const wait = Math.min(20, Number(res.headers.get('retry-after')) || 5);
    await new Promise(r => setTimeout(r, wait * 1000));
  }
}

async function fetchArticles(titles) {
  const out = new Map();
  const starts = [];
  for (let i = 0; i < titles.length; i += 20) starts.push(i);
  // Three batches at a time. More than that and Wikipedia starts refusing.
  const worker = async () => { while (starts.length) await fetchBatch(starts.shift()); };
  const fetchBatch = async i => {
    const body = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', prop: 'revisions',
      rvprop: 'content', rvslots: 'main', redirects: '1', titles: titles.slice(i, i + 20).join('|')
    });
    let cont = {};
    do {
      const params = new URLSearchParams(body);
      for (const [k, v] of Object.entries(cont)) params.set(k, v);
      const res = await ask(params);
      if (!res.ok) throw new Error('Wikipedia returned ' + res.status);
      const json = await res.json();
      const alias = new Map();
      for (const r of [...(json.query.normalized || []), ...(json.query.redirects || [])]) alias.set(r.from, r.to);
      const byTitle = new Map(json.query.pages.map(p => [p.title, p]));
      for (const t of titles.slice(i, i + 20)) {
        let name = t;
        while (alias.has(name)) name = alias.get(name);
        const page = byTitle.get(name);
        const text = page && page.revisions && page.revisions[0].slots.main.content;
        if (text) out.set(t, stripCitationDates(text));
      }
      cont = json.continue || null;
    } while (cont);
  };
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

// A citation's access or publication date proves nothing about the event itself.
const stripCitationDates = text =>
  text.replace(/\|\s*(?:access-?date|archive-?date|date)\s*=\s*[^|}]*(?=\||\}\}<\/ref>)/gi, (m, at) => {
    const open = text.lastIndexOf('{{', at);
    return /^\{\{\s*cit/i.test(text.slice(open, open + 8)) ? '' : m;
  });

function patterns(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const M = MONTHS[m - 1];
  const gap = '(?:\\s|&nbsp;|\\u00a0)+';
  return [
    new RegExp(`\\b${d}${gap}${M},?${gap}${y}`),
    new RegExp(`${M}${gap}${d},?${gap}${y}`),
    new RegExp(`\\|\\s*${y}\\s*\\|\\s*0?${m}\\s*\\|\\s*0?${d}\\b`),
    new RegExp(`\\b${iso}\\b`)
  ];
}
function loosePatterns(iso) {
  const [, m, d] = iso.split('-').map(Number);
  const M = MONTHS[m - 1];
  return [new RegExp(`\\b${d}(?:\\s|&nbsp;)+${M}\\b`), new RegExp(`${M}(?:\\s|&nbsp;)+${d}\\b`)];
}
const around = (text, match) => text
  .slice(Math.max(0, match.index - 70), match.index + match[0].length + 70).replace(/\s+/g, ' ');

(async () => {
  const all = PACKS.flatMap(p => p.events);
  const articles = await fetchArticles([...new Set(all.map(e => e.source))]);
  let ok = 0;
  for (const e of all) {
    const text = articles.get(e.source);
    if (!text) { console.log(`NO ARTICLE  ${e.date} ${e.label} [${e.source}]`); continue; }
    const hit = patterns(e.date).map(r => r.exec(text)).find(Boolean);
    if (hit) { ok++; if (showContext) console.log(`ok   ${e.date} ${e.label} :: ${around(text, hit)}`); continue; }
    const loose = loosePatterns(e.date).map(r => r.exec(text)).find(Boolean);
    console.log(`${loose ? 'DAY ONLY   ' : 'NOT FOUND  '} ${e.date} ${e.label} [${e.source}]${loose ? ' :: ' + around(text, loose) : ''}`);
  }
  console.log(`${ok} of ${all.length} dates found in full.`);
})().catch(err => { console.error(err.message); process.exitCode = 1; });
