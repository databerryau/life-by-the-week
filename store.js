// Saved data: a blank state, the browser copy, and strict checking of anything loaded from a file.
(function (root) {
  const D = root.LBW && root.LBW.dates || require('./dates.js');
  const P = root.LBW && root.LBW.presets || require('./presets.js');
  const PACKS = root.LBW && root.LBW.PACKS || require('./events.js');
  const KEY = 'life-by-the-week';
  const blank = () => ({ v: 1, name: '', dob: null, years: 90, layer: 'life', stages: [], marks: [], packs: {}, hidden: {}, tail: [] });
  let n = 0;
  const newId = () => Date.now().toString(36) + (n++).toString(36);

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
    if (!dob || !dob.m || !dob.d || D.birthday(dob, 0) > D.today()) return null;
    s.dob = dob;
    s.name = text(raw.name, 30);
    if (Number.isInteger(raw.years) && raw.years >= 70 && raw.years <= 110) s.years = raw.years;
    const layers = P.LAYERS.map(l => l.id);
    if (layers.includes(raw.layer)) s.layer = raw.layer;
    for (const x of list(raw.stages)) {
      const start = date(x && x.start), end = date(x && x.end), label = text(x && x.label);
      if (!start || !label || !layers.includes(x.layer) || (x.end && !end)) continue;
      if (end && D.resolve(end, 'end') < D.resolve(start, 'start')) continue;
      const colour = Number.isInteger(x.colour) && x.colour >= 0 && x.colour < 8 ? x.colour : 0;
      s.stages.push({ id: newId(), layer: x.layer, label, colour, start, end });
    }
    for (const x of list(raw.marks)) {
      const when = date(x && x.date), label = text(x && x.label);
      if (when && label) s.marks.push({ id: newId(), label, date: when });
    }
    for (const x of list(raw.tail)) {
      const label = text(x && x.label), perYear = x && x.perYear;
      if (!label || !(perYear > 0 && perYear <= 1000)) continue;
      const t = { id: newId(), label, perYear };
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
  root.LBW.store = { blank, clean, load, save, clear, newId };
  if (typeof module !== 'undefined') module.exports = root.LBW.store;
})(typeof globalThis !== 'undefined' ? globalThis : this);
