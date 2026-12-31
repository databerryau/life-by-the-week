// Saved data: a blank state, the browser copy, and strict checking of anything loaded from a file.
(function (root) {
  const D = root.LBW && root.LBW.dates || require('./dates.js');
  const P = root.LBW && root.LBW.presets || require('./presets.js');
  const PACKS = root.LBW && root.LBW.PACKS || require('./events.js');
  const KEY = 'life-by-the-week';
  const MOST_GOALS = 5;
  const LENGTHS = [70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120], OLDEST = 115;
  const blank = () => ({ v: 1, name: '', dob: null, years: 90, layer: 'life', stages: [], marks: [], goals: [], packs: {}, hidden: {}, tail: [] });
  let n = 0;
  const newId = () => Date.now().toString(36) + (n++).toString(36);

  function dobProblem(dob) {
    const now = D.today();
    if (D.birthday(dob, 0) > now) return 'That date is in the future.';
    if (D.birthday(dob, OLDEST + 1) <= now) return `Check the year. That’s more than ${OLDEST} years ago.`;
    return '';
  }
  // The shortest grid that still has today on it.
  const minYears = dob => LENGTHS.find(n => D.birthday(dob, n) > D.today());

  // Ninety years for most people, and longer when their next big birthday wouldn't fit.
  const suggestYears = dob => LENGTHS.find(n => n >= 90 && n > P.nextBig(dob, D.fromDay(D.today()))) || LENGTHS.at(-1);

  // Changes the birth date and moves every date that was worked out from the old one. Dates people typed stay put.
  // Returns true when something moved.
  function changeDob(state, dob) {
    const old = state.dob, today = D.fromDay(D.today()), same = (a, b) => !!a && !!b && a.y === b.y && a.m === b.m && a.d === b.d;
    let moved = false;
    const shift = (value, was, now) => {
      if (!same(value, was) || !now || same(was, now)) return value;
      moved = true;
      return { ...now };
    };
    const guessFor = (list, label) => (list.find(p => p.label === label) || {}).guess;
    for (const s of state.stages) {
      const guess = guessFor(P.LAYERS.find(l => l.id === s.layer).presets, s.label); if (!guess) continue;
      const was = guess(old), now = guess(dob), start = shift(s.start, was.start, now.start), end = shift(s.end, was.end, now.end);
      if (!end || D.resolve(end, 'end') >= D.resolve(start, 'start')) Object.assign(s, { start, end });
    }
    for (const m of state.marks) {
      const guess = guessFor([...P.MILESTONES, ...P.PLANS], m.label);
      if (guess) m.date = shift(m.date, guess(old, today), guess(dob, today));
    }
    state.dob = dob;
    return moved;
  }

  const text = (v, max = 60) => typeof v === 'string' ? v.trim().slice(0, max) : '';
  const list = v => Array.isArray(v) ? v.slice(0, 500) : [];
  function date(v) {
    if (!v || typeof v !== 'object') return null;
    const p = { y: v.y };
    if (v.m != null) p.m = v.m;
    if (v.d != null) p.d = v.d;
    return D.isValid(p) ? p : null;
  }

  // Returns a clean state, or null when the data is not one of ours. Unknown or broken items are left out.
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    const s = blank(), dob = date(raw.dob);
    if (!dob || !dob.m || !dob.d || dobProblem(dob)) return null;
    s.dob = dob;
    s.name = text(raw.name, 30);
    if (LENGTHS.includes(raw.years)) s.years = raw.years;
    s.years = Math.max(s.years, minYears(dob));
    const layers = P.LAYERS.map(l => l.id), ids = new Set();
    // Keeps ids, so two open tabs agree on which item is which.
    const idOf = x => {
      const id = typeof x.id === 'string' && x.id && x.id.length < 40 && !ids.has(x.id) ? x.id : newId();
      ids.add(id);
      return id;
    };
    if (layers.includes(raw.layer)) s.layer = raw.layer;
    if (raw.split === false) s.split = false; // squares are split between overlapping stages unless this is turned off
    for (const x of list(raw.stages)) {
      const start = date(x && x.start), end = date(x && x.end), label = text(x && x.label);
      if (!start || !label || !layers.includes(x.layer) || (x.end && !end)) continue;
      if (end && D.resolve(end, 'end') < D.resolve(start, 'start')) continue;
      const colour = Number.isInteger(x.colour) && x.colour >= 0 && x.colour < 8 ? x.colour : 0;
      s.stages.push({ id: idOf(x), layer: x.layer, label, colour, start, end });
    }
    for (const x of list(raw.marks)) {
      const when = date(x && x.date), label = text(x && x.label);
      if (when && label) s.marks.push({ id: idOf(x), label, date: when });
    }
    // A goal with a date shares its id with the milestone that holds the date, so there's only one copy of it.
    for (const x of list(raw.goals)) {
      const label = text(x && x.label); if (!label || s.goals.length === MOST_GOALS) continue;
      const mark = s.marks.find(m => m.id === x.id && !s.goals.some(g => g.id === m.id));
      s.goals.push({ id: mark ? mark.id : idOf(x), label: mark ? mark.label : label, ...(x.done === true && { done: true }) });
    }
    for (const x of list(raw.tail)) {
      const label = text(x && x.label), perYear = x && x.perYear;
      if (!label || !(perYear > 0 && perYear <= 1000)) continue;
      const t = { id: idOf(x), label, perYear };
      if (Number.isInteger(x.born) && Number.isInteger(x.until)) { t.born = x.born; t.until = x.until; }
      s.tail.push(t);
    }
    for (const p of PACKS) {
      if (raw.packs && raw.packs[p.id] === true) s.packs[p.id] = true;
      for (const e of p.events) if (raw.hidden && raw.hidden[e.id] === true) s.hidden[e.id] = true;
    }
    if (raw.example === true) s.example = true;
    if (Number.isInteger(raw.step) && raw.step >= 1 && raw.step <= 6) s.step = raw.step; // part-way through the opening questions
    return s;
  }

  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY))) || blank(); } catch { return blank(); }
  }
  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
  }
  function clear() { try { localStorage.removeItem(KEY); } catch { /* storage is blocked, so there is nothing to clear */ } }

  root.LBW = root.LBW || {};
  root.LBW.store = { KEY, LENGTHS, MOST_GOALS, dobProblem, minYears, suggestYears, changeDob, blank, clean, load, save, clear, newId };
  if (typeof module !== 'undefined') module.exports = root.LBW.store;
})(typeof globalThis !== 'undefined' ? globalThis : this);
