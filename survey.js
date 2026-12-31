// The opening questions. Answers go straight into the real grid, so it fills in as people go
// and nothing is lost if they stop early.
(function (root) {
  const D = root.LBW && root.LBW.dates || require('./dates.js');
  const P = root.LBW && root.LBW.presets || require('./presets.js');
  const PACKS = root.LBW && root.LBW.PACKS || require('./events.js');
  const S = root.LBW && root.LBW.store || require('./store.js');

  const pick = (list, labels) => labels.map(l => list.find(p => p.label === l));
  const QUESTIONS = [
    { title: 'When were you born?', hint: 'Six quick questions, and your life fills in as you go.', kind: 'birth' },
    { title: 'What has filled your years?', hint: 'Rough years are fine. If it’s still going, guess the year it will end, or leave that box empty.', kind: 'stages',
      options: P.LAYERS[0].presets },
    { title: 'Which moments stand out?', hint: 'Just the year. You can add exact dates, more children and your own moments later.', kind: 'marks',
      options: pick(P.MILESTONES, ['Got my licence', 'Moved out', 'Met my partner', 'Got married', 'Child born', 'Bought a home', 'Changed careers', 'Big trip']) },
    { title: 'What are you looking forward to?', hint: 'A guess at the year is enough.', kind: 'marks', options: P.PLANS },
    { title: 'What would you like to count?', hint: 'We’ll work out roughly how many you have left. You’ll find them under What’s left.', kind: 'tail',
      options: pick(P.TAIL, ['Summers', 'Books', 'Beach swims', 'Dinners with old friends', 'Overseas trips', 'Visits with Mum', 'Visits with Dad']) },
    { title: 'What was going on around you?', hint: 'Pick any sets of events to mark on your grid.', kind: 'packs' }
  ];

  // Everyone gets these three to start with, so the grid has some life in it from the second question.
  const schooling = dob => P.LAYERS[0].presets.slice(0, 3).map(p => ({ id: S.newId(), layer: 'life', label: p.label, colour: p.colour, end: null, ...p.guess(dob) }));

  // Keeps the month of a guess when only its year is changed, and the day when nothing is.
  function withYear(guess, y) {
    if (!guess || !guess.m) return { y };
    return guess.d && guess.y === y ? { y, m: guess.m, d: guess.d } : { y, m: guess.m };
  }
  function yearProblem(label, text, { dob, years }) {
    if (!/^\d{4}$/.test(text)) return `Add a year for “${label}”, or untick it.`;
    if (text < dob.y) return `“${label}” is before you were born.`;
    return text >= dob.y + years ? `“${label}” is past the end of your grid.` : '';
  }

  // One entry per kind of list. `fields` gives the boxes to show, as [name, value] or plain words between them.
  // `read` turns what was typed into an item to save, or says which box is wrong and why.
  const KINDS = {
    stages: {
      same: (x, p) => x.label === p.label && x.layer === 'life',
      guess: (p, dob) => p.guess ? p.guess(dob) : {},
      fields: g => [['year started', g.start && g.start.y], 'to', ['year ended', g.end && g.end.y]],
      read(p, [from, to], g, context) {
        const wrong = yearProblem(p.label, from, context);
        if (wrong) return { at: 0, msg: wrong };
        if (to && !(/^\d{4}$/.test(to) && to <= 2200)) return { at: 1, msg: `Check the end year for “${p.label}”.` };
        let start = withYear(g.start, Number(from)), end = to ? withYear(g.end, Number(to)) : null;
        if (end && end.y < start.y) return { at: 1, msg: `“${p.label}” ends before it starts.` };
        // Guessed months can clash inside one year, and the person only gave us years.
        if (end && D.resolve(end, 'end') < D.resolve(start, 'start')) { start = { y: start.y }; end = { y: end.y }; }
        return { item: { label: p.label, layer: 'life', colour: p.colour, start, end } };
      }
    },
    marks: {
      same: (x, p) => x.label === p.label,
      guess: (p, dob, today) => p.guess ? { date: p.guess(dob, today) } : {},
      fields: g => [['year', g.date && g.date.y]],
      read(p, [year], g, context) {
        const wrong = yearProblem(p.label, year, context);
        return wrong ? { at: 0, msg: wrong } : { item: { label: p.label, date: withYear(g.date, Number(year)) } };
      }
    },
    tail: {
      same: (x, p) => x.label === p.label,
      guess: p => p,
      fields: (g, p) => p.person ? [['times a year', g.perYear, 'decimal'], `a year. ${p.label.split(' ').pop()} was born in`, ['year they were born', g.born]] : [['times a year', g.perYear, 'decimal'], 'a year'],
      read(p, [times, born], g, { today }) {
        const perYear = Number(times.replace(',', '.'));
        if (!(perYear > 0 && perYear <= 1000)) return { at: 0, msg: `How many times a year for “${p.label}”?` };
        if (!p.person) return { item: { label: p.label, perYear } };
        const age = today.y - Number(born);
        if (!/^\d{4}$/.test(born) || age < 0 || age > 115) return { at: 1, msg: `Add the year they were born for “${p.label}”.` };
        return { item: { label: p.label, perYear, born: Number(born), until: g.until || Math.max(90, age + 5) } };
      }
    }
  };

  // app: { state(), commit(), go(step), example(), load() }
  function mount(box, app) {
    const { h, btn, field, textInput, numberInput, fault, check, credit, dateFields } = root.LBW.ui;

    const asks = {
      birth() {
        const state = app.state(), dob = dateFields(state.dob, true), name = textInput(state.name, 30);
        name.setAttribute('autocomplete', 'given-name');
        return {
          el: [h('fieldset', { class: 'field' }, h('legend', { class: 'sr' }, 'Birth date'), dob.el), field('First name for your poster (optional)', name)],
          done() {
            const got = dob.read(); if (got.error) return got.error;
            const wrong = S.dobProblem(got.value); if (wrong) return fault(dob.first, wrong);
            if (state.dob) S.changeDob(state, got.value); else state.stages = schooling(got.value);
            Object.assign(state, { dob: got.value, name: name.value.trim(), years: S.suggestYears(got.value) });
          }
        };
      },
      packs() {
        const state = app.state();
        return { el: h('div', { class: 'options' }, PACKS.map(p => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: !!state.packs[p.id], onchange(ev) {
            if (ev.target.checked) state.packs[p.id] = true; else delete state.packs[p.id];
            app.commit();
          } }), h('span', null, p.name)))) };
      },
      list(q, clearError) {
        const state = app.state(), kind = KINDS[q.kind], context = { dob: state.dob, years: state.years, today: D.fromDay(D.today()) };
        const rows = q.options.map(p => {
          const saved = state[q.kind].find(x => kind.same(x, p)), guess = saved || kind.guess(p, context.dob, context.today);
          const id = saved ? saved.id : S.newId(), inputs = [];
          const boxes = h('span', { class: 'years' }, kind.fields(guess, p).map(f => {
            if (typeof f === 'string') return f;
            const input = numberInput(f[1]);
            input.setAttribute('aria-label', `${p.label}, ${f[0]}`);
            if (f[2]) input.inputMode = f[2];
            input.addEventListener('input', update);
            inputs.push(input);
            return input;
          }));
          const tick = h('input', { type: 'checkbox', checked: !!saved, onchange() { update(); if (tick.checked && !inputs[0].value) inputs[0].focus(); } });
          boxes.hidden = !saved;
          return { p, tick, boxes, inputs,
            el: h('div', { class: 'option' }, h('label', { class: 'check' }, tick, h('span', null, p.label)), boxes),
            read() {
              const got = kind.read(p, inputs.map(i => i.value.trim()), guess, context);
              return got.item ? { item: { id, ...got.item } } : got;
            } };
        });
        function update() {
          clearError();
          const items = [];
          for (const r of rows) {
            r.boxes.hidden = !r.tick.checked;
            r.inputs.forEach(i => i.removeAttribute('aria-invalid'));
            const got = r.tick.checked && r.read();
            if (got && got.item) items.push(got.item);
          }
          state[q.kind] = state[q.kind].filter(x => !rows.some(r => kind.same(x, r.p))).concat(items);
          app.commit();
        }
        return { el: h('div', { class: 'options' }, rows.map(r => r.el)), done() {
          for (const r of rows) {
            const got = r.tick.checked && r.read();
            if (got && got.msg) return fault(r.inputs[got.at], got.msg);
          }
        } };
      }
    };

    // Draws one question. Step 0 means the survey is finished.
    return function show(step) {
      if (!step) return box.replaceChildren();
      const q = QUESTIONS[step - 1], last = step === QUESTIONS.length;
      const error = h('p', { class: 'error', role: 'alert', hidden: true });
      const body = (asks[q.kind] || asks.list)(q, () => { error.hidden = true; });
      const leave = to => { if (check(form, error, () => body.done && body.done())) app.go(to); };
      const form = h('form', { novalidate: true, onsubmit(ev) { ev.preventDefault(); leave(last ? 0 : step + 1); } },
        h('div', { class: 'progress', role: 'img', 'aria-label': `Question ${step} of ${QUESTIONS.length}` },
          QUESTIONS.map((_, i) => h('i', { class: i < step ? 'on' : '' }))),
        h('h2', { tabindex: '-1' }, q.title), h('p', { class: 'small' }, q.hint), body.el, error,
        h('div', { class: 'foot' },
          step > 1 && h('canvas', { id: 'strip', 'aria-hidden': 'true' }),
          h('div', { class: 'actions' },
            h('button', { type: 'submit', class: 'solid' }, last ? 'Show my grid' : 'Next'),
            step > 1 && btn('Back', () => app.go(step - 1)),
            step > 1 && !last && btn('Skip the rest', () => leave(0), 'plain'),
            step === 1 && !app.state().dob && btn('See an example', app.example, 'plain'))),
        step === 1 && h('p', { class: 'small' }, 'Your answers are kept in this browser only. Nothing is sent anywhere.'),
        step === 1 && !app.state().dob && h('p', { class: 'small' }, 'Been here before? ', btn('Load a backup', app.load, 'plain')),
        step === 1 && credit());
      box.replaceChildren(form);
    };
  }

  root.LBW = root.LBW || {};
  root.LBW.survey = { QUESTIONS, KINDS, schooling, mount };
  if (typeof module !== 'undefined') module.exports = root.LBW.survey;
})(typeof globalThis !== 'undefined' ? globalThis : this);
