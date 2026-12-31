// The ready-made lists. A guess function turns a birth date into likely dates, which people can change.
(function (root) {
  const D = root.LBW && root.LBW.dates || require('./dates.js');

  // Victorian rule: children who turn five by 30 April start Prep that year.
  const prep = b => b.m <= 4 ? b.y + 5 : b.y + 6;
  // The next birthday ending in 0 that hasn't happened yet.
  function nextBig(b, now) {
    const n = Math.ceil((now.y - b.y) / 10) * 10;
    return D.birthday(b, n) > D.toDay(now.y, now.m, now.d) ? n : n + 10;
  }
  const age = n => b => ({ start: { y: b.y + n } });

  // The number on a life stage is its colour, picked so stages that usually follow each other are easy
  // to tell apart, colour-blind readers included.
  const LAYERS = [
    { id: 'life', name: 'Life', presets: [
      ['Early childhood', b => ({ start: { ...b }, end: { y: prep(b), m: 1 } }), 0],
      ['Primary school', b => ({ start: { y: prep(b), m: 2 }, end: { y: prep(b) + 7, m: 1 } }), 1],
      ['High school', b => ({ start: { y: prep(b) + 7, m: 2 }, end: { y: prep(b) + 12, m: 11 } }), 2],
      ['Gap year', b => ({ start: { y: prep(b) + 13, m: 1 }, end: { y: prep(b) + 13, m: 12 } }), 4],
      ['TAFE or apprenticeship', b => ({ start: { y: prep(b) + 13, m: 2 }, end: { y: prep(b) + 16, m: 12 } }), 7],
      ['University', b => ({ start: { y: prep(b) + 13, m: 3 }, end: { y: prep(b) + 15, m: 11 } }), 3],
      ['Working life', b => ({ start: { y: prep(b) + 16, m: 2 }, end: { y: b.y + 67, m: b.m } }), 6],
      ['Raising kids', null, 5],
      ['Retirement', b => ({ start: { y: b.y + 67, m: b.m } }), 4]
    ] },
    { id: 'work', name: 'Work', presets: [
      ['Casual job', age(16)], ['First full-time job', age(22)], ['Next job', null], ['Current job', null],
      ['Running my own business', null], ['Parental leave', null], ['Career break', null], ['Volunteering', null]
    ] },
    { id: 'home', name: 'Home', presets: [
      ['Childhood home', b => ({ start: { ...b }, end: { y: b.y + 18, m: b.m } })],
      ['Share house', age(19)], ['Renting', null], ['Living overseas', null],
      ['First home I bought', null], ['Current home', null]
    ] },
    { id: 'people', name: 'People', presets: [
      ['Relationship', null], ['Marriage', null], ['Kids at home', null], ['A pet', null], ['Caring for someone', null]
    ] },
    { id: 'other', name: 'Other', presets: [
      ['Club or team', null], ['Band', null], ['Study on the side', null], ['Travelling', null],
      ['Illness and recovery', null], ['Training for something', null]
    ] }
  ];

  const MILESTONES = [
    ['First day of school', b => ({ y: prep(b), m: 2 })],
    ['Finished school', b => ({ y: prep(b) + 12, m: 11 })],
    ['Got my licence', b => ({ y: b.y + 18, m: b.m })],
    ['Graduated', b => ({ y: prep(b) + 15, m: 12 })],
    ['Moved out', null], ['Met my partner', null], ['Got married', null], ['Bought a home', null],
    ['Child born', null], ['Big trip', null], ['Changed careers', null], ['Lost someone', null]
  ];
  const PLANS = [
    ['Next big birthday', (b, now) => D.fromDay(D.birthday(b, nextBig(b, now)))],
    ['Pay off the mortgage', null], ['Trip I keep talking about', null], ['Kids finish school', null],
    ['Long service leave', null], ['Retire', b => ({ y: b.y + 67, m: b.m })]
  ];

  // [label, times a year, counts time with another person, the age it stops at]
  const TAIL = [
    ['Summers', 1], ['Christmases', 1], ['Books', 12], ['Beach swims', 10], ['Full moons', 12.37],
    ['Grand Finals', 1], ['Federal elections', 1 / 3], ['Overseas trips', 0.5], ['Dinners with old friends', 6],
    ['Visits with Mum', 12, true], ['Visits with Dad', 12, true], ['Christmases with my parents', 1, true],
    ['Weekends with the kids', 52, true, 18], ['School holidays with the kids', 4, true, 18], ['Bedtime stories', 150, true, 10],
    ['Weekends with my partner', 52, true], ['Anniversaries', 1, true]
  ];

  const pair = ([label, guess, colour]) => ({ label, guess, colour });
  root.LBW = root.LBW || {};
  root.LBW.presets = {
    nextBig,
    LAYERS: LAYERS.map(l => ({ ...l, presets: l.presets.map(pair) })),
    MILESTONES: MILESTONES.map(pair),
    PLANS: PLANS.map(pair),
    TAIL: TAIL.map(([label, perYear, person, until]) => ({ label, perYear, person: !!person, until })),
    EXAMPLE: {
      v: 1, name: 'Sam', dob: { y: 1978, m: 3, d: 22 }, years: 90, layer: 'life', example: true,
      stages: [
        ['life', 'Early childhood', 0, { y: 1978, m: 3, d: 22 }, { y: 1983, m: 1 }],
        ['life', 'Primary school', 1, { y: 1983, m: 2 }, { y: 1990, m: 1 }],
        ['life', 'High school', 2, { y: 1990, m: 2 }, { y: 1995, m: 11 }],
        ['life', 'University', 3, { y: 1996, m: 3 }, { y: 1998, m: 11 }],
        ['life', 'Working life', 6, { y: 1999, m: 2 }, { y: 2045, m: 3 }],
        ['life', 'Raising kids', 5, { y: 2010, m: 6 }, { y: 2031, m: 11 }],
        ['life', 'Retirement', 4, { y: 2045, m: 3 }, null],
        ['work', 'Bakery on Saturdays', 5, { y: 1994, m: 5 }, { y: 1998, m: 2 }],
        ['work', 'Graduate engineer', 0, { y: 1999, m: 2 }, { y: 2003, m: 6 }],
        ['work', 'London contract', 4, { y: 2003, m: 9 }, { y: 2005, m: 8 }],
        ['work', 'Rail project', 2, { y: 2006, m: 1 }, null],
        ['home', 'Bendigo', 1, { y: 1978, m: 3, d: 22 }, { y: 1996, m: 2 }],
        ['home', 'Brunswick share house', 3, { y: 1996, m: 2 }, { y: 2003, m: 8 }],
        ['home', 'London', 4, { y: 2003, m: 9 }, { y: 2005, m: 8 }],
        ['home', 'Preston', 2, { y: 2005, m: 9 }, null],
        ['people', 'Together with Alex', 5, { y: 2002, m: 7 }, null]
      ].map(([layer, label, colour, start, end], i) => ({ id: 's' + i, layer, label, colour, start, end })),
      marks: [
        ['Got my licence', { y: 1996, m: 4 }], ['Met Alex', { y: 2002, m: 7, d: 6 }],
        ['Moved to London', { y: 2003, m: 9, d: 2 }], ['Married', { y: 2007, m: 11, d: 17 }],
        ['Jo born', { y: 2010, m: 6, d: 9 }], ['Max born', { y: 2013, m: 11, d: 25 }],
        ['Lap of Australia', { y: 2029, m: 5 }], ['Mortgage gone', { y: 2036, m: 6 }]
      ].map(([label, date], i) => ({ id: 'm' + i, label, date })),
      goals: [{ id: 'm6', label: 'Lap of Australia' }, { id: 'g0', label: 'Write down Mum’s recipes' }, { id: 'g1', label: 'Teach Jo and Max to surf' }],
      packs: { au: true }, hidden: {},
      tail: [
        { id: 't0', label: 'Summers', perYear: 1 },
        { id: 't1', label: 'Weekends with Max', perYear: 52, born: 2013, until: 18 },
        { id: 't2', label: 'Visits with Mum', perYear: 15, born: 1950, until: 90 }
      ]
    }
  };
  if (typeof module !== 'undefined') module.exports = root.LBW.presets;
})(typeof globalThis !== 'undefined' ? globalThis : this);
