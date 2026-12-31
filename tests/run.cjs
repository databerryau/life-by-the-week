// node tests/run.cjs
const assert = require('assert');
const D = require('../dates.js'), G = require('../draw.js'), S = require('../store.js'), P = require('../presets.js'), PACKS = require('../events.js');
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
    assert.strictEqual(s.stages.length, P.EXAMPLE.stages.length); assert.strictEqual(s.marks.length, P.EXAMPLE.marks.length);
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
        assert(D.isValid(g) || p.label === 'Next big birthday' && dob.d === 29, p.label);
      }
    }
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
