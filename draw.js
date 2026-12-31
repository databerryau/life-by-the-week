// Turns saved data into squares, and draws them for the screen, the poster and the share image.
(function (root) {
  const D = root.LBW && root.LBW.dates || require('./dates.js');
  const PACKS = root.LBW && root.LBW.PACKS || require('./events.js');

  const INK = '#15171A', BLANK = '#6A727B', PAPER = '#FFFFFF', SIGN = '#FFC800', LINE = '#A9B0B8', MUTED = '#4C535B';
  // Order checked for colour-blind separation between neighbours.
  const COLOURS = [
    { name: 'Blue', hex: '#0B5FD6' }, { name: 'Orange', hex: '#F0641E' }, { name: 'Green', hex: '#00936B' },
    { name: 'Purple', hex: '#7B45C9' }, { name: 'Gold', hex: '#E0A100' }, { name: 'Pink', hex: '#E54C96' },
    { name: 'Sky', hex: '#2FA6DE' }, { name: 'Brown', hex: '#A3562A' }
  ];
  const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
  const font = (weight, size) => `${weight} ${Math.round(size)}px ${DISPLAY}`;
  const num = n => n.toLocaleString('en-AU');
  const tint = (hex, a) => '#' + [1, 3, 5].map(i =>
    Math.round(parseInt(hex.slice(i, i + 2), 16) * a + 255 * (1 - a)).toString(16).padStart(2, '0')).join('');

  function tailCount(item, dob, years, now) {
    let left = (D.birthday(dob, years) - now) / 365.25;
    if (item.born) left = Math.min(left, (D.toDay(item.born + item.until, 7, 1) - now) / 365.25);
    return Math.max(0, Math.floor(left * item.perYear));
  }

  // A bare year or month sits in the middle of it. In the birth year that can land before the birth, so it moves up to it.
  function markDay(date, dob) {
    const day = D.resolve(date, 'mark'), born = D.birthday(dob, 0);
    return day < born && !date.d && D.resolve(date, 'end') >= born ? born : day;
  }

  function buildModel(state, now) {
    const { dob } = state, years = state.years, total = years * 52;
    const m = { years, total, current: -1, fill: new Array(total).fill(null), under: new Array(total).fill(null), marks: new Map(), labels: [],
      stages: [], tail: [], goals: [], lived: 0, toGo: 0, name: state.name || '', now, dated: !!dob };
    if (!dob) return m;
    const at = day => D.weekIndex(dob, day);
    const born = D.birthday(dob, 0), end = D.birthday(dob, years) - 1;
    m.current = at(now);
    m.lived = Math.floor((now - born) / 7);
    m.toGo = Math.max(0, Math.floor((end + 1 - now) / 7));

    m.stages = state.stages.filter(s => s.layer === state.layer)
      .map(s => {
        const a = D.resolve(s.start, 'start');
        // No end date means still going. One that has not started yet runs to the end of the grid.
        const b = s.end ? D.resolve(s.end, 'end') : a > now ? end : now;
        return { id: s.id, label: s.label, colour: COLOURS[s.colour].hex, a, b, open: !s.end };
      })
      .sort((x, y) => x.a - y.a || y.b - x.b);
    for (const s of m.stages) {
      if (s.b < born || s.a > end) { s.weeks = 0; continue; }
      const from = at(Math.max(s.a, born)), to = at(Math.min(s.b, end));
      s.weeks = to - from + 1;
      for (let i = from; i <= to; i++) {
        // The other half of a split square: whichever long overlap started most recently.
        if (state.split !== false) m.under[i] = [m.fill[i], m.under[i]].find(x => x && shared(x, s)) || null;
        m.fill[i] = s;
      }
    }

    m.overlap = m.stages.some((x, i) => x.weeks && m.stages.slice(0, i).some(y => y.weeks && shared(x, y)));

    const add = (day, text, kind, date) => {
      if (day < born || day > end) return;
      const index = at(day);
      if (!m.marks.has(index)) m.marks.set(index, []);
      m.marks.get(index).push({ text, kind, day, date });
      m.labels.push({ index, day, text, kind, year: D.fromDay(day).y });
    };
    for (const k of state.marks) add(markDay(k.date, dob), k.label, 'milestone', k.date);
    for (const p of PACKS) {
      if (!state.packs[p.id]) continue;
      for (const e of p.events) if (!state.hidden[e.id]) add(D.resolve(D.fromIso(e.date), 'mark'), e.label, 'event');
    }
    m.labels.sort((x, y) => x.day - y.day);
    m.tail = state.tail.map(t => ({ id: t.id, label: t.label, count: tailCount(t, dob, years, now),
      // Time with a child runs out at an age, so the poster says which.
      caption: t.until <= 30 ? `${t.label} until ${t.until}` : `${t.label} left` }));
    m.goals = state.goals.map(g => {
      const mark = state.marks.find(k => k.id === g.id), day = mark && markDay(mark.date, dob);
      return { id: g.id, label: g.label, done: !!g.done, day, detail: goalDetail(g, mark && mark.date, day, now) };
    });
    return m;
  }
  function goalDetail(goal, date, day, now) {
    if (!date) return goal.done ? 'Done' : '';
    const weeks = Math.round((day - now) / 7), when = D.format(date);
    if (goal.done) return when + ', done';
    if (day < now || !weeks || (!date.m && day - now < 366)) return when; // a bare year is too rough to count down to once it's close
    return `${when}, ${date.d ? '' : 'about '}${num(weeks)} ${weeks === 1 ? 'week' : 'weeks'} away`;
  }

  // Whether two stages share more than a year. Less than that is usually two stages meeting in the same year.
  const shared = (x, y) => Math.min(x.b, y.b) - Math.max(x.a, y.a) > 366;
  function overlapping(m, id) {
    const s = m.stages.find(x => x.id === id);
    if (!s) return [];
    return m.stages.filter(x => x !== s && shared(x, s)).map(x => x.label);
  }

  // Rows are grouped in tens with a small gap so ages are easy to find.
  const rowUnits = years => years + Math.floor((years - 1) / 10) * 0.5;
  const rowY = (L, r) => L.y + r * L.cell + Math.floor(r / 10) * Math.round(L.cell / 2);
  function hit(L, px, py, years) {
    const c = Math.floor((px - L.x) / L.cell);
    if (c < 0 || c > 51) return -1;
    // Each row runs down to the next one, so the gap after a decade belongs to the row above it.
    for (let r = 0; r < years; r++) if (py >= rowY(L, r) && py < (r < years - 1 ? rowY(L, r + 1) : rowY(L, r) + L.cell)) return r * 52 + c;
    return -1;
  }
  // For a fingertip, which covers several squares: the closest marked square or this week if one is within `reach`, or else the square underneath.
  function near(L, px, py, m, reach) {
    let best = hit(L, px, py, m.years), far = reach;
    for (const i of [m.current, ...m.marks.keys()]) {
      if (i < 0 || i >= m.total) continue;
      const d = Math.hypot(L.x + (i % 52 + 0.5) * L.cell - px, rowY(L, Math.floor(i / 52)) + L.cell / 2 - py);
      if (d <= far) { far = d; best = i; }
    }
    return best;
  }

  // Two stages at once: the older one above the diagonal, the newer one below. The diagonal runs the other way
  // from a world event's, so a square can show all three.
  function split(ctx, x, y, cell, o) {
    const { under, ...top } = o, half = (from, to) => { ctx.beginPath(); ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y); ctx.lineTo(from, to); ctx.closePath(); ctx.clip(); };
    square(ctx, x, y, cell, { ...top, colour: under });
    ctx.save(); half(x + cell, y + cell); square(ctx, x, y, cell, top); ctx.restore();
  }
  function square(ctx, x, y, cell, o) {
    if (o.under && !o.current && o.kind !== 'milestone') return split(ctx, x, y, cell, o);
    const gap = Math.max(1, Math.round(cell * 0.18)), s = cell - gap;
    const g = gap / 2, base = o.colour || (o.key ? INK : BLANK);
    if (o.current) {
      const e = Math.max(2, Math.round(cell * 0.22));
      ctx.fillStyle = INK; ctx.fillRect(x - e, y - e, cell + 2 * e, cell + 2 * e);
      ctx.fillStyle = SIGN; ctx.fillRect(x, y, cell, cell);
    } else if (o.kind) {
      ctx.fillStyle = PAPER; ctx.fillRect(x, y, cell, cell);
    } else if (o.future) {
      const w = Math.max(1, Math.round(cell * (o.colour ? 0.13 : 0.07)));
      if (o.colour) { ctx.fillStyle = tint(o.colour, 0.22); ctx.fillRect(x + g, y + g, s, s); }
      ctx.strokeStyle = o.colour || LINE; ctx.lineWidth = w;
      ctx.strokeRect(x + g + w / 2, y + g + w / 2, s - w, s - w);
    } else {
      ctx.fillStyle = base; ctx.fillRect(x + g, y + g, s, s);
    }
    if (o.kind === 'milestone') {
      if (!o.current) {
        const w = Math.max(1, Math.round(cell * 0.14));
        if (o.future) { ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.strokeRect(x + g + w / 2, y + g + w / 2, s - w, s - w); }
        else { ctx.fillStyle = INK; ctx.fillRect(x + g, y + g, s, s); }
      }
      ctx.fillStyle = o.future || o.current ? INK : PAPER;
      ctx.beginPath(); ctx.arc(x + cell / 2, y + cell / 2, s * 0.27, 0, Math.PI * 2); ctx.fill();
    } else if (o.kind === 'event' && !o.current) {
      ctx.fillStyle = base; ctx.beginPath();
      ctx.moveTo(x + g, y + g); ctx.lineTo(x + g, y + g + s); ctx.lineTo(x + g + s, y + g + s); ctx.fill();
    }
  }

  function drawGrid(ctx, m, L, opts = {}) {
    let now = null;
    for (let i = 0; i < m.total; i++) {
      const x = L.x + (i % 52) * L.cell, y = rowY(L, Math.floor(i / 52));
      const marks = m.marks.get(i), stage = m.fill[i];
      const o = {
        future: i > m.current, current: i === m.current, colour: stage && stage.colour, under: m.under[i] && m.under[i].colour,
        kind: marks && (marks.some(k => k.kind === 'milestone') ? 'milestone' : 'event')
      };
      if (o.current) now = [x, y, o]; else square(ctx, x, y, L.cell, o);
    }
    if (now) square(ctx, now[0], now[1], L.cell, now[2]);

    ctx.fillStyle = INK; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let r = 0; r < m.years; r += 5) {
      ctx.font = font(r % 10 ? 400 : 700, L.ageSize);
      ctx.fillText(String(r), L.x - L.ageSize * 0.6, rowY(L, r) + L.cell / 2);
    }
    if (opts.selected >= 0) {
      const x = L.x + (opts.selected % 52) * L.cell, y = rowY(L, Math.floor(opts.selected / 52));
      const w = Math.max(2, Math.round(L.cell * 0.2));
      ctx.strokeStyle = PAPER; ctx.lineWidth = w * 3; ctx.strokeRect(x - w, y - w, L.cell + 2 * w, L.cell + 2 * w);
      ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.strokeRect(x - w, y - w, L.cell + 2 * w, L.cell + 2 * w);
    }
  }

  function fit(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
    return t.trimEnd() + '…';
  }

  // Breaks text over at most two lines.
  function twoLines(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return [text];
    const words = text.split(' ');
    let n = words.length - 1;
    while (n > 1 && ctx.measureText(words.slice(0, n).join(' ')).width > max) n--;
    return [fit(ctx, words.slice(0, n).join(' '), max), fit(ctx, words.slice(n).join(' '), max)].filter(Boolean);
  }

  // Spreads labels down the margin so none overlap, keeping each as near its row as possible.
  function place(wanted, top, bottom, gap) {
    const y = wanted.slice();
    for (let i = 0; i < y.length; i++) y[i] = Math.max(y[i], i ? y[i - 1] + gap : top);
    for (let i = y.length - 1; i >= 0; i--) y[i] = Math.min(y[i], i === y.length - 1 ? bottom : y[i + 1] - gap);
    return y;
  }
  function drawLabels(ctx, m, L, x, width, size) {
    const top = L.y + L.cell / 2, bottom = rowY(L, m.years - 1) + L.cell / 2, gap = size * 1.18;
    const room = Math.floor((bottom - top) / gap) + 1;
    let labels = m.labels, dropped = 0;
    if (labels.length > room) {
      const own = labels.filter(l => l.kind === 'milestone').slice(0, room - 1);
      const events = labels.filter(l => l.kind === 'event');
      const space = room - 1 - own.length;
      const keep = new Set(own);
      for (let i = 0; i < space; i++) keep.add(events[Math.floor(i * events.length / space)]);
      dropped = labels.length - keep.size;
      labels = labels.filter(l => keep.has(l));
    }
    const wanted = labels.map(l => rowY(L, Math.floor(l.index / 52)) + L.cell / 2);
    const ys = place(wanted, top, dropped ? bottom - gap : bottom, gap);
    const edge = L.x + 52 * L.cell, yearW = size * 2.35;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    labels.forEach((l, i) => {
      const own = l.kind === 'milestone';
      ctx.strokeStyle = own ? INK : LINE; ctx.lineWidth = Math.max(1, size * 0.05);
      ctx.beginPath(); ctx.moveTo(edge + size * 0.2, wanted[i]); ctx.lineTo(edge + size * 0.55, wanted[i]);
      ctx.lineTo(x - size * 0.45, ys[i]); ctx.lineTo(x - size * 0.2, ys[i]); ctx.stroke();
      ctx.font = font(400, size); ctx.fillStyle = MUTED; ctx.fillText(String(l.year), x, ys[i]);
      ctx.font = font(own ? 700 : 400, size); ctx.fillStyle = own ? INK : MUTED;
      ctx.fillText(fit(ctx, l.text, width - yearW), x + yearW, ys[i]);
    });
    if (dropped) {
      ctx.font = font(400, size); ctx.fillStyle = MUTED;
      ctx.fillText(`and ${dropped} more on the grid`, x, bottom);
    }
  }

  function drawScreen(canvas, m, cssWidth, dpr, opts) {
    const wide = cssWidth >= 760 && m.labels.length > 0;
    const W = Math.round(cssWidth * dpr), ageSize = (cssWidth < 500 ? 11 : 13) * dpr;
    const left = Math.round(ageSize * 2.2), labelW = wide ? Math.round(250 * dpr) : 0;
    const cell = Math.floor((W - left - labelW - 6 * dpr) / 52);
    const L = { x: left, y: Math.round(8 * dpr), cell, ageSize };
    canvas.width = W;
    canvas.height = Math.ceil(rowY(L, m.years - 1) + cell + 8 * dpr);
    canvas.style.height = canvas.height / dpr + 'px';
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, canvas.height);
    drawGrid(ctx, m, L, opts);
    if (wide) {
      const x = L.x + 52 * cell + 26 * dpr;
      drawLabels(ctx, m, L, x, W - x - 4 * dpr, Math.max(12 * dpr, cell * 0.95));
    }
    return L;
  }

  // The whole life squashed into four rows, one column per year. Shown beside the survey buttons on a phone.
  function drawStrip(canvas, m, dpr) {
    const W = Math.round(canvas.clientWidth * dpr), cell = Math.floor(W / m.years), left = col => Math.round(col * W / m.years);
    canvas.width = W; canvas.height = cell * 4 + 4;
    canvas.style.height = canvas.height / dpr + 'px';
    const ctx = canvas.getContext('2d'), now = Math.floor(m.current / 13);
    for (let i = 0; i < m.years * 4; i++) {
      const weeks = Array.from({ length: 13 }, (_, w) => i * 13 + w), week = weeks.find(w => m.fill[w]), stage = m.fill[week], under = m.under[week];
      const mine = weeks.some(w => (m.marks.get(w) || []).some(k => k.kind === 'milestone'));
      const x = left(Math.floor(i / 4)), y = 2 + (i % 4) * cell, s = cell - 1, plain = i === now || mine;
      const shade = st => i > now ? st ? tint(st.colour, 0.45) : '#DDE1E4' : st ? st.colour : BLANK;
      ctx.fillStyle = plain ? INK : shade(under || stage); ctx.fillRect(x, y, s, s);
      if (under && !plain) { ctx.fillStyle = shade(stage); ctx.beginPath(); ctx.moveTo(x, y + s); ctx.lineTo(x + s, y); ctx.lineTo(x + s, y + s); ctx.fill(); }
    }
  }

  function drawKey(ctx, x, y, size, m, right) {
    const has = k => m.labels.some(l => l.kind === k);
    const items = [['This week', { current: true }], ['Still to come', { future: true }]];
    if (has('milestone')) items.push(['Milestone', { kind: 'milestone' }]);
    if (has('event')) items.push(['World event', { kind: 'event', key: true }]);
    ctx.font = font(400, size); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const widths = items.map(([t]) => size * 1.5 + ctx.measureText(t).width + size * 1.4);
    let cx = right ? x - widths.reduce((a, b) => a + b, 0) + size * 1.4 : x;
    items.forEach(([t, o], i) => {
      square(ctx, Math.round(cx), Math.round(y - size / 2), Math.round(size), o);
      ctx.fillStyle = INK; ctx.fillText(t, cx + size * 1.5, y);
      cx += widths[i];
    });
  }

  // Pictures are laid out at full size. A smaller `width` gives a preview without the memory cost.
  const sheet = (w, h, width = w) => {
    const c = document.createElement('canvas');
    c.width = width; c.height = Math.round(h * width / w);
    const ctx = c.getContext('2d');
    ctx.scale(width / w, width / w);
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
    return [c, ctx];
  };
  const title = (m, priv) => m.name && !priv ? `${m.name}’s life by the week` : 'Life by the week';
  const livedText = m => m.lived === 1 ? 'week lived' : 'weeks lived';

  // A-series proportions. Kept under 16.7 million pixels, the most an iPhone canvas allows.
  const POSTER_COUNTS = 6;
  function drawPoster(m, { priv = false, goals = true, width } = {}) {
    const W = 3307, H = 4677, M = 190;
    const [c, ctx] = sheet(W, H, width);
    ctx.fillStyle = INK; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.font = font(700, 96); ctx.fillText(fit(ctx, title(m, priv), 1700), M, M + 80);
    ctx.font = font(700, 430); const big = num(m.lived); ctx.fillText(big, M - 12, M + 470);
    const bx = M + ctx.measureText(big).width + 50;
    ctx.font = font(700, 74); ctx.fillText(livedText(m), bx, M + 375);
    ctx.font = font(400, 74); ctx.fillText(`${num(m.toGo)} to go until ${m.years}`, bx, M + 470);

    if (m.stages.length && !priv) {
      const x0 = 2010, w = W - M - x0, n = m.stages.length, cols = n > 7 ? 2 : 1, rows = Math.ceil(n / cols);
      const step = Math.min(68, 470 / rows), size = step * 0.72;
      ctx.textBaseline = 'middle';
      m.stages.forEach((s, i) => {
        const x = x0 + Math.floor(i / rows) * (w / cols), y = M + 32 + (i % rows) * step;
        ctx.fillStyle = s.colour; ctx.fillRect(x, y - size / 2, size, size);
        ctx.font = font(400, size); ctx.fillStyle = INK;
        ctx.fillText(fit(ctx, s.label, w / cols - size * 2), x + size * 1.45, y);
      });
    }
    ctx.fillStyle = INK; ctx.fillRect(M, M + 540, W - 2 * M, 22);

    const tail = priv ? [] : m.tail.slice(0, POSTER_COUNTS), list = priv || !goals ? [] : m.goals;
    const band = 270, foot = 110 + (tail.length ? band : 0) + (list.length ? band + 40 : 0);
    const top = M + 640, room = H - M - foot - top, ages = 100, labelW = 800;
    const cell = Math.floor(Math.min(room / rowUnits(m.years), (W - 2 * M - ages - labelW) / 52));
    const L = { x: M + ages, y: top, cell, ageSize: 40 };
    drawGrid(ctx, m, L);
    const lx = L.x + 52 * cell + 90;
    if (!priv) {
      // As large as the crowding allows. At A3 this runs from about 7 to 11 point.
      const used = m.labels.length ? rowY(L, Math.min(m.years - 1, Math.floor(m.labels.at(-1).index / 52))) - L.y : 0;
      const size = Math.max(29, Math.min(44, used / (m.labels.length * 1.25 || 1)));
      drawLabels(ctx, m, L, lx, W - M - lx, size);
    }

    if (list.length) {
      const y = H - M - 340 - (tail.length ? band : 0), w = (W - 2 * M) / Math.max(3, list.length);
      ctx.fillStyle = INK; ctx.fillRect(M, y, W - 2 * M, 8);
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      ctx.font = font(400, 44); ctx.fillText('What matters most', M, y + 66);
      const small = Math.floor(44 * Math.min(1, ...list.map(g => (w - 100) / (ctx.measureText(g.detail).width || 1))));
      list.forEach((g, i) => {
        const x = M + i * w; ctx.font = font(700, 60); ctx.fillStyle = g.done ? MUTED : INK;
        ctx.fillText(String(i + 1), x, y + 146);
        const lines = twoLines(ctx, g.label, w - 100);
        lines.forEach((t, n) => ctx.fillText(t, x + 48, y + 146 + n * 60));
        ctx.font = font(400, small); ctx.fillStyle = MUTED;
        ctx.fillText(fit(ctx, g.detail, w - 100), x + 48, y + 146 + lines.length * 60);
      });
    }
    if (tail.length) {
      const y = H - M - 300, w = (W - 2 * M) / Math.max(4, tail.length);
      ctx.fillStyle = INK; ctx.fillRect(M, y, W - 2 * M, 8);
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      tail.forEach((t, i) => {
        ctx.font = font(700, 130); ctx.fillText(num(t.count), M + i * w, y + 135);
        ctx.font = font(400, 44); ctx.fillText(fit(ctx, t.caption, w - 30), M + i * w, y + 192);
      });
    }
    ctx.font = font(400, 44); ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('As at ' + D.formatDay(m.now), M, H - M - 22);
    drawKey(ctx, W - M, H - M - 22, 44, m, true);
    return c;
  }

  // 4:5, the tallest shape most feeds show without cropping.
  function drawShare(m, { priv = true, width } = {}) {
    const W = 2160, H = 2700, M = 110;
    const [c, ctx] = sheet(W, H, width);
    const cell = Math.floor(Math.min((H - 2 * M) / rowUnits(m.years), 1380 / 52));
    const gridW = 52 * cell, L = { x: W - M - gridW, y: M, cell, ageSize: 34 };
    drawGrid(ctx, m, L);
    const w = L.x - 90 - M - 40;
    ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const lines = m.name && !priv ? [`${m.name}’s`, 'life by', 'the week'] : ['Life', 'by the', 'week'];
    ctx.font = font(700, 118);
    lines.forEach((t, i) => ctx.fillText(fit(ctx, t, w), M - 6, M + 90 + i * 112));
    ctx.fillRect(M, M + 370, w, 16);
    const big = num(m.lived);
    let size = 300; ctx.font = font(700, size);
    size = Math.min(300, size * w / ctx.measureText(big).width);
    ctx.font = font(700, size); ctx.fillText(big, M - 6, M + 450 + size * 0.72);
    let y = M + 450 + size * 0.72 + 80;
    ctx.font = font(700, 62); ctx.fillText(livedText(m), M, y);
    ctx.font = font(400, 54); ctx.fillText(`${num(m.toGo)} to go`, M, y += 74); ctx.fillText(`until ${m.years}`, M, y += 62);
    if (!priv && m.stages.length) {
      y += 110; ctx.textBaseline = 'middle';
      const step = Math.min(62, (H - M - 330 - y) / m.stages.length), s = step * 0.7;
      for (const st of m.stages) {
        ctx.fillStyle = st.colour; ctx.fillRect(M, y - s / 2, s, s);
        ctx.fillStyle = INK; ctx.font = font(400, s); ctx.fillText(fit(ctx, st.label, w - s * 1.5), M + s * 1.45, y);
        y += step;
      }
    }
    ctx.fillStyle = INK; ctx.font = font(400, 42); ctx.textBaseline = 'alphabetic';
    ctx.fillText(D.formatDay(m.now), M, H - M - 8);
    return c;
  }

  root.LBW = root.LBW || {};
  root.LBW.draw = { COLOURS, POSTER_COUNTS, num, buildModel, markDay, overlapping, tailCount, drawScreen, drawStrip, drawPoster, drawShare, hit, near, place, rowUnits, rowY };
  if (typeof module !== 'undefined') module.exports = root.LBW.draw;
})(typeof globalThis !== 'undefined' ? globalThis : this);
