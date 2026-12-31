// node tests/run.cjs
const assert = require('assert');
const D = require('../dates.js'), G = require('../draw.js'), S = require('../store.js'), P = require('../presets.js'), PACKS = require('../events.js'), Q = require('../survey.js');
const tests = {
  'every day of a 110-year life lands in the week that contains it'() {
    for (const dob of [{ y: 1986, m: 9, d: 14 }, { y: 1988, m: 2, d: 29 }, { y: 2000, m: 1, d: 1 }, { y: 1999, m: 12, d: 31 }]) {
      const end = D.birthday(dob, 110);
      let last = -1;
      for (let day = D.birthday(dob, 0); day < end; day++) {
        const i = D.weekIndex(dob, day), [a, b] = D.weekRange(dob, i);
        assert(day >= a && day <= b, `${D.formatDay(day)} is outside week ${i}`);
        assert(i === last || i === last + 1, `jumped from ${last} to ${i}`);
        last = i;
      }
      assert.strictEqual(last, 110 * 52 - 1);
    }
  },
  'dates: partial, impossible and leap days'() {
    assert(D.isValid({ y: 2000 })); assert(D.isValid({ y: 2000, m: 2, d: 29 }));
    assert(!D.isValid({ y: 2001, m: 2, d: 29 })); assert(!D.isValid({ y: 2000, d: 4 })); assert(!D.isValid({ y: 2000, m: 13 }));
    assert.strictEqual(D.formatDay(D.resolve({ y: 2024, m: 2 }, 'end')), '29 February 2024');
    assert.strictEqual(D.formatDay(D.resolve({ y: 2024 }, 'start')), '1 January 2024');
  },
  'stages: later start wins, ongoing stops today, open plans run to the end'() {
    const now = D.toDay(2026, 12, 31), dob = { y: 1986, m: 9, d: 14 };
    const mk = (id, start, end) => ({ id, layer: 'life', label: id, colour: 0, start, end });
    const m = G.buildModel({ ...S.blank(), dob, stages: [mk('b', { y: 2010 }, null), mk('a', { y: 2000 }, { y: 2012 }), mk('c', { y: 2050 }, null)] }, now);
    assert.strictEqual(m.fill[D.weekIndex(dob, D.toDay(2011, 6, 1))].id, 'b');
    assert.strictEqual(m.fill[m.current].id, 'b'); assert.strictEqual(m.fill[m.current + 1], null);
    assert.strictEqual(m.fill[m.total - 1].id, 'c');
  },
  'weeks lived and to go are real weeks'() {
    const m = G.buildModel({ ...S.blank(), dob: { y: 2000, m: 1, d: 1 } }, D.toDay(2000, 1, 15));
    assert.strictEqual(m.lived, 2); assert.strictEqual(m.current, 2);
    assert.strictEqual(m.toGo, Math.floor((D.toDay(2090, 1, 1) - D.toDay(2000, 1, 15)) / 7));
  },
  'someone older than the grid does not break it'() {
    const m = G.buildModel({ ...S.blank(), dob: { y: 1930, m: 1, d: 1 }, packs: { au: true } }, D.toDay(2026, 12, 31));
    assert.strictEqual(m.toGo, 0); assert(m.current > m.total);
  },
  'what is left: stops at the earlier limit and never goes negative'() {
    const now = D.toDay(2026, 12, 31), dob = { y: 1986, m: 9, d: 14 };
    assert.strictEqual(G.tailCount({ perYear: 1 }, dob, 90, now), 49);
    assert.strictEqual(G.tailCount({ perYear: 12, born: 1957, until: 90 }, dob, 90, now), 245);
    assert.strictEqual(G.tailCount({ perYear: 12, born: 1930, until: 90 }, dob, 90, now), 0);
  },
  'labels never overlap and stay inside the grid'() {
    const y = G.place([5, 5, 5, 98, 99, 100], 0, 100, 10);
    y.forEach((v, i) => { assert(v >= 0 && v <= 100); if (i) assert(v - y[i - 1] >= 10); });
  },
  'backup survives a round trip, and bad files are refused'() {
    const s = S.clean(P.EXAMPLE), again = S.clean(JSON.parse(JSON.stringify(s)));
    const bare = x => JSON.stringify(x, (k, v) => k === 'id' ? undefined : v);
    assert.strictEqual(bare(again), bare(s));
    assert.strictEqual(s.stages.length, P.EXAMPLE.stages.length); assert.strictEqual(s.marks.length, P.EXAMPLE.marks.length); assert.deepStrictEqual(s.goals, P.EXAMPLE.goals); assert.strictEqual(s.goals[0].label, s.marks.find(m => m.id === s.goals[0].id).label);
    for (const bad of [null, [], {}, { v: 2 }, { v: 1 }, { v: 1, dob: { y: 'x' } }, { v: 1, dob: { y: 2190, m: 1, d: 1 } }]) assert.strictEqual(S.clean(bad), null);
    const odd = S.clean({ v: 1, dob: { y: 1990, m: 1, d: 1 }, years: 9999, stages: [null, { label: 'x' }, { label: 'y', layer: 'life', start: { y: 2001 }, end: { y: 1999 } }], marks: 'no', tail: [{ label: 'z', perYear: -1 }] });
    assert.deepStrictEqual([odd.years, odd.stages, odd.marks, odd.tail], [90, [], [], []]);
  },
  'a half-finished survey is remembered, and nonsense steps are ignored'() {
    const base = { v: 1, dob: { y: 1990, m: 1, d: 1 } };
    assert.strictEqual(S.clean({ ...base, step: 3 }).step, 3);
    for (const step of [0, 7, '3', null]) assert.strictEqual(S.clean({ ...base, step }).step, undefined);
  },
  'every preset guess is a valid date in the right order'() {
    for (const dob of [{ y: 1950, m: 1, d: 31 }, { y: 1986, m: 9, d: 14 }, { y: 2004, m: 2, d: 29 }]) {
      for (const l of P.LAYERS) for (const p of l.presets) if (p.guess) {
        const g = p.guess(dob); assert(D.isValid(g.start), p.label);
        if (g.end) { assert(D.isValid(g.end), p.label); assert(D.resolve(g.end, 'end') >= D.resolve(g.start, 'start'), p.label); }
      }
      for (const p of [...P.MILESTONES, ...P.PLANS]) if (p.guess) {
        const g = p.guess(dob, { y: 2026, m: 12, d: 31 });
        assert(D.isValid(g), p.label);
      }
    }
  },
  'the grid is always long enough to include today'() {
    const y = D.fromDay(D.today()).y, at = age => ({ y: y - age, m: 1, d: 1 });
    assert.strictEqual(S.minYears(at(20)), 70); assert.strictEqual(S.minYears(at(70)), 75); assert.strictEqual(S.minYears(at(95)), 100);
    assert.deepStrictEqual([10, 79, 80, 95, 115].map(a => S.suggestYears(at(a))), [90, 90, 95, 105, 120]);
    assert.strictEqual(S.clean({ v: 1, dob: at(30), years: 88 }).years, 90);
    assert.strictEqual(S.clean({ v: 1, dob: at(95), years: 90 }).years, 100);
    assert.strictEqual(S.clean({ v: 1, dob: at(30), years: 70 }).years, 70);
    for (let age = 0; age <= 115; age++) assert(!S.dobProblem(at(age)) && S.minYears(at(age)) > age, `age ${age}`);
    assert(S.dobProblem(at(117))); assert(S.dobProblem({ y: y + 1, m: 1, d: 1 }));
  },
  'overlaps are only reported when they share more than a year'() {
    const mk = (id, a, b) => ({ id, label: id, layer: 'life', colour: 0, start: { y: a }, end: b && { y: b } });
    const m = G.buildModel({ ...S.blank(), dob: { y: 1980, m: 1, d: 1 }, stages: [mk('a', 2000, 2005), mk('b', 2005, 2010), mk('c', 2008, 2012)] }, D.toDay(2026, 12, 31));
    assert.deepStrictEqual(G.overlapping(m, 'a'), []); assert.deepStrictEqual(G.overlapping(m, 'b'), ['c']); assert.deepStrictEqual(G.overlapping(m, 'gone'), []);
  },
  'survey: guesses are kept, changed years are checked, bad ones are explained'() {
    const dob = { y: 1984, m: 4, d: 9 }, c = { dob, years: 90, today: { y: 2026, m: 12, d: 31 } }, { stages, marks, tail } = Q.KINDS;
    const uni = P.LAYERS[0].presets.find(p => p.label === 'University'), g = stages.guess(uni, dob);
    assert.deepStrictEqual(stages.read(uni, [String(g.start.y), String(g.end.y)], g, c).item.start, g.start);
    assert.deepStrictEqual(stages.read(uni, ['2004', '2004'], g, c).item.end, { y: 2004, m: 11 });
    assert.strictEqual(stages.read(uni, ['2004', ''], g, c).item.end, null);
    assert.match(stages.read(uni, ['', ''], g, c).msg, /Add a year/); assert.match(stages.read(uni, ['1980', ''], g, c).msg, /before you were born/);
    assert.match(stages.read(uni, ['2006', '2004'], g, c).msg, /ends before/); assert.match(marks.read({ label: 'x' }, ['2074'], {}, c).msg, /past the end/); assert.match(stages.read(uni, ['2004', '20'], g, c).msg, /end year/);
    assert.deepStrictEqual(marks.read({ label: 'x' }, ['2011'], {}, c).item, { label: 'x', date: { y: 2011 } });
    const mum = P.TAIL.find(p => p.label === 'Visits with Mum');
    assert.match(tail.read(mum, ['12', ''], mum, c).msg, /year they were born/);
    assert.deepStrictEqual(tail.read(mum, ['12', '1930'], mum, c).item, { label: 'Visits with Mum', perYear: 12, born: 1930, until: 101 });
  },
  'survey: a stage inside one year never ends before it starts'() {
    const dob = { y: 1984, m: 4, d: 9 }, c = { dob, years: 90, today: { y: 2026, m: 12, d: 31 } };
    for (const p of P.LAYERS[0].presets) {
      const { item } = Q.KINDS.stages.read(p, ['2010', '2010'], Q.KINDS.stages.guess(p, dob), c);
      assert(D.resolve(item.end, 'end') >= D.resolve(item.start, 'start'), p.label);
    }
  },
  'correcting a birth date moves the guesses and keeps what was typed'() {
    const old = { y: 1968, m: 3, d: 14 }, dob = { y: 1986, m: 9, d: 14 }, today = D.fromDay(D.today());
    const big = P.PLANS.find(p => p.label === 'Next big birthday'), school = Q.schooling(old);
    school[2] = { ...school[2], end: { y: 2004 } };
    const s = { ...S.blank(), dob: old, stages: [...school, { id: 'j', layer: 'work', label: 'Bakery', colour: 1, start: { y: 2002 }, end: null }],
      marks: [{ id: 'w', label: 'Got married', date: { y: 2012 } }, { id: 'b', label: big.label, date: big.guess(old, today) }] };
    assert.strictEqual(S.changeDob(s, dob), true);
    assert.deepStrictEqual(s.stages.map(x => x.start), [...Q.schooling(dob).map(x => x.start), { y: 2002 }]);
    assert.deepStrictEqual([s.stages[2].end, s.marks[0].date, s.marks[1].date], [{ y: 2004 }, { y: 2012 }, big.guess(dob, today)]);
    assert.strictEqual(S.changeDob(s, dob), false);
  },
  'next big birthday: still to come this year counts, and leap days are real dates'() {
    const { guess } = P.PLANS.find(p => p.label === 'Next big birthday'), dec = { y: 1987, m: 12, d: 1 };
    assert.deepStrictEqual(guess(dec, { y: 2027, m: 3, d: 1 }), { y: 2027, m: 12, d: 1 });
    assert.deepStrictEqual(guess(dec, { y: 2027, m: 12, d: 1 }), { y: 2037, m: 12, d: 1 });
    assert.deepStrictEqual(guess({ y: 1984, m: 2, d: 29 }, { y: 2026, m: 12, d: 31 }), { y: 2034, m: 3, d: 1 });
    assert.strictEqual(P.nextBig({ y: 2026, m: 5, d: 1 }, { y: 2026, m: 12, d: 31 }), 10);
  },
  'a bare year in the birth year lands on the grid'() {
    const dob = { y: 2026, m: 10, d: 5 }, born = D.birthday(dob, 0);
    assert.strictEqual(G.markDay({ y: 2026 }, dob), born); assert(G.markDay({ y: 2025 }, dob) < born);
    assert(G.markDay({ y: 2026, m: 9 }, dob) < born); assert.strictEqual(G.markDay({ y: 2026, m: 10 }, dob), D.toDay(2026, 10, 15));
  },
  'items keep their ids when reloaded, and repeated ids are separated'() {
    const mark = id => ({ id, label: 'x', date: { y: 2001 } });
    const ids = S.clean({ v: 1, dob: { y: 1990, m: 1, d: 1 }, marks: [mark('a'), mark('a'), mark(7)] }).marks.map(m => m.id);
    assert.strictEqual(ids[0], 'a'); assert.strictEqual(new Set(ids).size, 3); assert(ids.every(i => typeof i === 'string'));
  },
  'the school years everyone starts with survive being saved'() {
    for (const dob of [{ y: 2026, m: 12, d: 1 }, { y: 1988, m: 2, d: 29 }, { y: 1931, m: 5, d: 2 }]) {
      const got = S.clean(JSON.parse(JSON.stringify({ ...S.blank(), dob, step: 2, stages: Q.schooling(dob) })));
      assert.deepStrictEqual(got.stages.map(s => s.label), ['Early childhood', 'Primary school', 'High school']);
    }
  },
  'every square can be tapped, and the gap after a decade belongs to the row above'() {
    const L = { x: 24, y: 8, cell: 6 };
    for (let i = 0; i < 90 * 52; i++) assert.strictEqual(G.hit(L, L.x + (i % 52 + 0.5) * 6, G.rowY(L, Math.floor(i / 52)) + 3, 90), i);
    assert.strictEqual(G.hit(L, L.x + 3, G.rowY(L, 10) - 1, 90), 9 * 52);
    for (const [x, y] of [[20, 20], [24 + 52 * 6 + 1, 20], [40, 2], [40, G.rowY(L, 89) + 7]]) assert.strictEqual(G.hit(L, x, y, 90), -1);
  },
  'a fingertip near a milestone or this week picks it, and anywhere else picks the square underneath'() {
    const dob = { y: 1986, m: 9, d: 14 }, L = { x: 24, y: 8, cell: 6 }, at = i => [L.x + (i % 52 + 0.5) * 6, G.rowY(L, Math.floor(i / 52)) + 3];
    const m = G.buildModel({ ...S.blank(), dob, marks: [{ id: 'a', label: 'x', date: { y: 2012, m: 4, d: 10 } }] }, D.toDay(2026, 12, 31)), [mark] = [...m.marks.keys()];
    const near = (i, dx, dy, reach = 10) => G.near(L, at(i)[0] + dx, at(i)[1] + dy, m, reach);
    assert.strictEqual(near(mark, 7, 7), mark); assert.strictEqual(near(m.current, -6, 5), m.current);
    assert.strictEqual(near(mark, 7, 7, 4), mark + 53); // zoomed in, so aimed
    assert.strictEqual(near(mark + 3, 0, 0), mark + 3); assert.strictEqual(near(5 * 52, 0, 0), 5 * 52);
    assert.strictEqual(G.near(L, 200, 900, m, 10), -1);
    const old = G.buildModel({ ...S.blank(), dob: { y: 1930, m: 1, d: 1 } }, D.toDay(2026, 12, 31));
    assert.strictEqual(G.near(L, ...at(4000), old, 10), 4000);
  },
  'long overlaps split the square, short ones and the off switch do not'() {
    const now = D.toDay(2026, 12, 31), st = (id, a, b) => ({ id, layer: 'life', label: id, colour: 0, start: { y: a }, end: b ? { y: b } : null });
    const model = (stages, more) => G.buildModel({ ...S.blank(), dob: { y: 1986, m: 9, d: 14 }, stages, ...more }, now), at = y => D.weekIndex({ y: 1986, m: 9, d: 14 }, D.toDay(y, 7, 1));
    const names = (m, y) => [m.under[at(y)], m.fill[at(y)]].map(x => x && x.id);
    let m = model([st('work', 2009, 2050), st('kids', 2018, 2039)]);
    assert.deepStrictEqual([2012, 2025, 2045].map(y => names(m, y)), [[null, 'work'], ['work', 'kids'], [null, 'work']]); assert(m.overlap);
    m = model([st('work', 2009, 2050), st('kids', 2018, 2039)], { split: false }); assert.deepStrictEqual(names(m, 2025), [null, 'kids']); assert(m.overlap);
    m = model([st('school', 2000, 2005), st('uni', 2005, 2009)]); assert.deepStrictEqual(names(m, 2005), [null, 'uni']); assert(!m.overlap);
    m = model([st('work', 2009, 2050), st('kids', 2018, 2039), st('care', 2030, 2035)]); assert.deepStrictEqual(names(m, 2032), ['kids', 'care']);
    m = model([st('work', 2009, 2050), st('kids', 2018, 2039), st('care', 2039, 2045)]); assert.deepStrictEqual(names(m, 2039), ['work', 'care']);
    const dob = { y: 1990, m: 1, d: 1 }; assert.strictEqual(S.clean({ v: 1, dob, split: false }).split, false); assert(!('split' in S.clean({ v: 1, dob, split: 'no' })));
  },
  'time with a child stops at the age given, and the poster says so'() {
    const now = D.toDay(2026, 12, 31), dob = { y: 1986, m: 9, d: 14 }, tail = [{ id: 'a', label: 'Weekends with Jo', perYear: 52, born: 2018, until: 18 }, { id: 'b', label: 'Visits with Mum', perYear: 12, born: 1957, until: 90 }, { id: 'c', label: 'Summers', perYear: 1 }];
    const m = G.buildModel({ ...S.blank(), dob, tail }, now); assert.deepStrictEqual(m.tail.map(t => t.caption), ['Weekends with Jo until 18', 'Visits with Mum left', 'Summers left']); assert.strictEqual(m.tail[0].count, 494);
    assert(P.TAIL.filter(t => t.until).every(t => t.person));
  },
  'milestones keep their date for the week details, and events say none'() {
    const m = G.buildModel({ ...S.blank(), dob: { y: 1986, m: 9, d: 14 }, packs: { au: true }, marks: [{ id: 'a', label: 'x', date: { y: 2012 } }] }, D.toDay(2026, 12, 31)), all = [...m.marks.values()].flat();
    assert.deepStrictEqual(all.filter(k => k.date).map(k => [k.text, k.date]), [['x', { y: 2012 }]]); assert(all.length > 10);
  },
  'every script and the stylesheet carry the same version, so a browser never mixes old and new files'() {
    const page = require('fs').readFileSync(require('path').join(__dirname, '../index.html'), 'utf8'), files = page.match(/(?:src|href)="[a-z]+\.(?:js|css)[^"]*"/g);
    assert.strictEqual(files.length, 9); assert.strictEqual(new Set(files.map(f => (f.match(/\?v=(\d+)"$/) || [])[1])).size, 1); assert.match(files[0], /\?v=\d+"$/);
  },
  'what matters most: old backups load, dated goals follow their milestone, and there are never more than five'() {
    const dob = { y: 1986, m: 9, d: 14 }, base = { v: 1, dob, marks: [{ id: 'lap', label: 'Lap of Australia', date: { y: 2029, m: 5 } }] };
    assert.deepStrictEqual(S.clean(base).goals, []);
    const s = S.clean({ ...base, goals: [{ id: 'lap', label: 'old name', done: true }, { id: 'lap', label: 'again' }, { label: 'Learn piano' }, null, { label: ' ' }, { id: 'x', label: 'a', done: 'yes' }, { label: 'b' }, { label: 'c' }] });
    assert.deepStrictEqual(s.goals.map(g => [g.label, g.done]), [['Lap of Australia', true], ['again', undefined], ['Learn piano', undefined], ['a', undefined], ['b', undefined]]);
    assert.strictEqual(new Set([...s.goals, ...s.marks].map(x => x.id)).size, 5); assert.strictEqual(s.goals[0].id, s.marks[0].id);
    assert.deepStrictEqual(S.clean(JSON.parse(JSON.stringify(s))), s);
  },
  'what matters most: says how far away each one is'() {
    const now = D.toDay(2026, 12, 31), dob = { y: 1986, m: 9, d: 14 }, say = (date, done) => G.buildModel({ ...S.blank(), dob, marks: date ? [{ id: 'a', label: 'x', date }] : [], goals: [{ id: 'a', label: 'x', done }] }, now).goals[0].detail;
    assert.strictEqual(say({ y: 2029, m: 5 }), 'May 2029, about 124 weeks away'); assert.strictEqual(say({ y: 2027, m: 1, d: 8 }), '8 January 2027, 1 week away');
    assert.strictEqual(say({ y: 2027, m: 1, d: 1 }), '1 January 2027'); assert.strictEqual(say({ y: 2020 }), '2020'); assert.strictEqual(say({ y: 2029 }, true), '2029, done');
    assert.strictEqual(say(null), ''); assert.strictEqual(say(null, true), 'Done');
  },
  'events have real dates, unique ids and run in order'() {
    const ids = new Set();
    for (const p of PACKS) p.events.forEach((e, i) => {
      assert(D.isValid(D.fromIso(e.date)), e.label); assert(!ids.has(e.id), e.id); ids.add(e.id);
      if (i) assert(e.date >= p.events[i - 1].date, `${e.label} is out of order`);
    });
  }
};
let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); console.log('pass  ' + name); } catch (err) { failed++; console.log('FAIL  ' + name + '\n      ' + err.message); }
}
console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
