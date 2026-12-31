(function () {
  const { dates: D, presets: P, draw: G, store: S, PACKS } = window.LBW;
  const $ = id => document.getElementById(id);
  let state = S.load(), model, layout, selected = -1, tab = 'stages', now = D.today(), warned = false, drawnStep = -1;
  const look = { kind: 'poster', labels: true };

  // Builds elements without innerHTML, so nothing a person types can run as code.
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter(x => x != null && x !== false));
    return el;
  }
  const btn = (label, onclick, cls) => h('button', { type: 'button', class: cls, onclick }, label);
  const plural = (n, one, many) => `${G.num(n)} ${n === 1 ? one : many || one + 's'}`;

  let toastTimer;
  function toast(msg) {
    $('toast').textContent = msg; $('toast').classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3500);
  }

  // ---- Date fields: day and month are optional unless the whole date is needed ----
  function dateFields(value, whole) {
    const v = value || {};
    const d = h('input', { inputmode: 'numeric', autocomplete: whole ? 'bday-day' : 'off', maxlength: '2', value: v.d ? String(v.d) : '' });
    const m = h('select', { autocomplete: whole ? 'bday-month' : 'off' }, h('option', { value: '' }, whole ? 'Month' : 'Any'),
      D.MONTHS.map((name, i) => h('option', { value: String(i + 1) }, name)));
    m.value = v.m ? String(v.m) : '';
    const y = h('input', { inputmode: 'numeric', autocomplete: whole ? 'bday-year' : 'off', maxlength: '4', value: v.y ? String(v.y) : '' });
    const el = h('div', { class: 'date' }, h('label', null, 'Day', d), h('label', null, 'Month', m), h('label', null, 'Year', y));
    return {
      el, first: whole ? d : y,
      empty: () => !d.value.trim() && !m.value && !y.value.trim(),
      set(p) { d.value = p && p.d || ''; m.value = p && p.m || ''; y.value = p && p.y || ''; },
      // Returns a date, or a message saying what to fix.
      read() {
        for (const f of [d, m, y]) f.removeAttribute('aria-invalid');
        const bad = (f, msg) => { f.setAttribute('aria-invalid', 'true'); f.focus(); return { error: msg }; };
        if (whole && !d.value.trim()) return bad(d, 'Enter the day.');
        if (whole && !m.value) return bad(m, 'Choose the month.');
        if (!/^\d{4}$/.test(y.value.trim())) return bad(y, 'Enter the year as four digits.');
        const p = { y: Number(y.value) };
        if (m.value) p.m = Number(m.value);
        if (d.value.trim()) {
          if (!p.m) return bad(m, 'Choose the month, or leave the day empty.');
          p.d = Number(d.value);
        }
        if (!D.isValid(p)) return p.d ? bad(d, 'That day isn’t in the calendar.') : bad(y, 'Check the year.');
        return { value: p };
      }
    };
  }
  function checkDob(r) {
    if (r.error) return r.error;
    const born = D.birthday(r.value, 0);
    if (born > now) return 'That date is in the future.';
    if (now - born > 366 * 115) return 'Check the year. That’s more than 115 years ago.';
    return '';
  }

  // ---- Saving and redrawing ----
  function commit(msg) {
    if (!S.save(state) && !warned) { warned = true; msg = 'This browser won’t store your grid. Save a backup file before you leave.'; }
    render();
    if (msg) toast(msg);
  }
  function render() {
    now = D.today();
    model = G.buildModel(state, now);
    // Step 1 to 6 is the opening survey. 0 means it's finished.
    const step = state.dob ? state.step || 0 : 1, ready = !step;
    $('survey').hidden = ready; $('numbers').hidden = !state.dob; $('layers').hidden = !ready;
    $('rail').hidden = !ready; $('setup-open').hidden = !ready; $('readout').hidden = !ready;
    $('example-note').hidden = !state.example;
    if (state.dob) {
      $('lived').textContent = G.num(model.lived);
      $('lived-label').textContent = model.lived === 1 ? 'week lived' : 'weeks lived';
      $('to-go').textContent = `${G.num(model.toGo)} to go until ${state.years}`;
    }
    if (step !== drawnStep) { drawnStep = step; renderSurvey(step); }
    if (ready) {
      $('layers').replaceChildren(...P.LAYERS.map(l => h('button', {
        type: 'button', 'aria-pressed': String(l.id === state.layer),
        onclick: () => { state.layer = l.id; commit(); $('layers').querySelector('[aria-pressed=true]').focus(); }
      }, l.name)));
      renderPanel();
    }
    drawGrid(); renderReadout();
  }
  function drawGrid() {
    const w = $('grid').clientWidth;
    if (w) layout = G.drawScreen($('grid'), model, w, Math.min(3, window.devicePixelRatio || 1), { selected });
  }

  // ---- Reading one week ----
  // Squares are small on a phone, so these fix a near miss.
  const nudge = (step, sign, label) => h('button', { type: 'button', 'aria-label': label, title: label, disabled: !(selected + step >= 0 && selected + step < model.total),
    onclick() { select(selected + step); const b = $('readout').querySelector(`[aria-label="${label}"]`); if (b) b.focus(); } }, sign);
  function renderReadout(index = selected) {
    const box = $('readout');
    if (!state.dob || state.step) return;
    if (index < 0) { box.replaceChildren(h('p', null, 'Tap any square to see that week or add something to it.')); return; }
    const [a, b] = D.weekRange(state.dob, index), stage = model.fill[index], marks = model.marks.get(index) || [];
    const found = [stage && stage.label, ...marks.map(k => k.text)].filter(Boolean);
    const age = Math.floor(index / 52), date = D.fromDay(a);
    box.replaceChildren(...[
      h('strong', null, `Age ${age}, week ${index % 52 + 1}`),
      h('p', null, D.formatRange(a, b) + (index === model.current ? ' (this week)' : '')),
      found.length ? h('p', null, found.join(', ')) : null,
      index === selected && h('div', { class: 'actions' },
        btn(index > model.current ? 'Add a plan' : 'Add a milestone', () => editMark(null, { date })),
        btn('Start a stage', () => editStage(null, { start: date })),
        nudge(-1, '←', 'Week before'), nudge(1, '→', 'Week after'))
    ].filter(Boolean));
  }
  const grid = $('grid');
  function indexAt(ev) {
    const r = grid.getBoundingClientRect(), k = grid.width / r.width;
    return layout ? G.hit(layout, (ev.clientX - r.left) * k, (ev.clientY - r.top) * k, state.years) : -1;
  }
  function select(i) { selected = i; drawGrid(); renderReadout(); }
  grid.addEventListener('click', ev => { if (state.dob && !state.step) select(indexAt(ev)); });
  grid.addEventListener('pointermove', ev => {
    if (!state.dob || state.step || ev.pointerType !== 'mouse' || selected >= 0) return;
    renderReadout(indexAt(ev));
  });
  grid.addEventListener('pointerleave', () => renderReadout());
  grid.addEventListener('keydown', ev => {
    if (!state.dob || state.step) return;
    if (ev.key === 'Escape') return select(-1);
    if (ev.key === 'Enter' && selected >= 0) return $('readout').querySelector('button').click();
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -52, ArrowDown: 52 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    const next = selected < 0 ? Math.min(model.current, model.total - 1) : selected + step;
    if (next >= 0 && next < model.total) select(next);
  });

  // ---- Dialogs ----
  const dialog = $('dialog');
  function open(title, body, submitLabel, onsubmit, { extra, focus, risky } = {}) {
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const form = h('form', { novalidate: true, onsubmit(ev) {
      ev.preventDefault();
      const msg = onsubmit();
      if (msg) { error.textContent = msg; error.hidden = false; } else dialog.close();
    } }, h('h2', { id: 'dialog-title', tabindex: '-1' }, title), body, error,
      h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'solid' }, submitLabel), btn('Cancel', () => dialog.close()), extra));
    dialog.replaceChildren(form);
    dialog.showModal();
    // Risky dialogs start on Cancel, so a stray Enter does no harm. Filled-in ones start on the heading, so a phone keyboard doesn't cover them.
    (risky ? form.querySelector('.actions button:not([type=submit])') : focus || form.querySelector('h2')).focus();
  }
  const field = (label, control) => h('label', { class: 'field', style: 'display:block' }, h('span', { class: 'label' }, label), control);
  const group = (label, el) => h('fieldset', { class: 'field' }, h('legend', null, label), el);
  const labelInput = value => h('input', { maxlength: '60', autocomplete: 'off', value: value || '' });
  const upsert = (list, item) => { const i = list.findIndex(x => x.id === item.id); if (i < 0) list.push(item); else list[i] = item; };

  function nextColour() {
    const used = state.stages.filter(s => s.layer === state.layer).map(s => s.colour);
    const free = G.COLOURS.findIndex((_, i) => !used.includes(i));
    return free >= 0 ? free : used.length % G.COLOURS.length;
  }
  function editStage(item, seed = {}) {
    const from = item || { label: '', colour: nextColour(), layer: state.layer, ...seed };
    const name = labelInput(from.label), start = dateFields(from.start), end = dateFields(from.end);
    const layer = h('select', null, P.LAYERS.map(l => h('option', { value: l.id }, l.name)));
    layer.value = from.layer;
    const swatches = h('div', { class: 'swatches' }, G.COLOURS.map((c, i) => h('label', { title: c.name },
      h('input', { type: 'radio', name: 'colour', value: String(i), 'aria-label': c.name, checked: i === from.colour }),
      h('span', { style: `background:${c.hex}` }))));
    open(item ? 'Edit stage' : 'Add a stage', [
      field('Name', name), group('Started', start.el), group('Ended', end.el),
      h('p', { class: 'small hint' }, 'The year is enough. Leave the end empty if it’s still going. Future dates show as plans.'),
      group('Colour', swatches), field('Layer', layer)
    ], item ? 'Save changes' : 'Add stage', () => {
      if (!name.value.trim()) { name.focus(); return 'Give it a name.'; }
      const a = start.read(); if (a.error) return a.error;
      const b = end.empty() ? { value: null } : end.read(); if (b.error) return b.error;
      if (b.value && D.resolve(b.value, 'end') < D.resolve(a.value, 'start')) return 'The end is before the start.';
      state.layer = layer.value;
      upsert(state.stages, { id: item ? item.id : S.newId(), layer: layer.value, label: name.value.trim(),
        colour: Number(swatches.querySelector(':checked').value), start: a.value, end: b.value });
      commit(item ? 'Saved' : `${name.value.trim()} added`);
    }, { focus: !from.label ? name : !from.start && start.first });
  }
  function editMark(item, seed = {}) {
    const from = item || { label: '', ...seed };
    const name = labelInput(from.label), when = dateFields(from.date);
    open(item ? 'Edit milestone' : 'Add a milestone', [
      field('Name', name), group('When', when.el), h('p', { class: 'small hint' }, 'The year is enough. Future dates show as plans.')
    ], item ? 'Save changes' : 'Add milestone', () => {
      if (!name.value.trim()) { name.focus(); return 'Give it a name.'; }
      const d = when.read(); if (d.error) return d.error;
      upsert(state.marks, { id: item ? item.id : S.newId(), label: name.value.trim(), date: d.value });
      commit(item ? 'Saved' : `${name.value.trim()} added`);
    }, { focus: !from.label ? name : !from.date && when.first });
  }
  function editTail(item, seed = {}) {
    const from = item || { label: '', perYear: 1, ...seed };
    const name = labelInput(from.label), per = h('input', { inputmode: 'decimal', value: String(Math.round(from.perYear * 100) / 100) });
    const withPerson = h('input', { type: 'checkbox', checked: !!(from.born || from.person) });
    const born = h('input', { inputmode: 'numeric', maxlength: '4', value: from.born ? String(from.born) : '' });
    const until = h('input', { inputmode: 'numeric', maxlength: '3', value: String(from.until || 90) });
    const person = h('div', null, field('Year they were born', born), field('Count until they turn', until));
    const sync = () => { person.hidden = !withPerson.checked; };
    withPerson.addEventListener('change', sync); sync();
    open(item ? 'Edit count' : 'Count what’s left', [
      field('What', name), field('Times a year', per),
      h('label', { class: 'check field' }, withPerson, h('span', null, 'This is time with someone else')), person
    ], item ? 'Save changes' : 'Add count', () => {
      if (!name.value.trim()) { name.focus(); return 'Give it a name.'; }
      const n = Number(per.value.replace(',', '.'));
      if (!(n > 0 && n <= 1000)) { per.focus(); return 'Times a year needs to be a number from 0.1 to 1,000.'; }
      // Keeps an exact rate such as one election every three years when the rounded number is untouched.
      const same = Math.abs(n - from.perYear) < 0.006;
      const t = { id: item ? item.id : S.newId(), label: name.value.trim(), perYear: same ? from.perYear : n };
      if (withPerson.checked) {
        t.born = Number(born.value); t.until = Number(until.value);
        const y = D.fromDay(now).y;
        if (!/^\d{4}$/.test(born.value.trim()) || t.born < y - 115 || t.born > y) { born.focus(); return 'Enter the year they were born.'; }
        if (!(t.until > y - t.born && t.until <= 120)) { until.focus(); return `They turn ${y - t.born} this year, so choose an older age.`; }
      }
      upsert(state.tail, t); commit(item ? 'Saved' : `${t.label} added`);
    }, { focus: !from.label ? name : from.person && born });
  }
  function setup() {
    const name = h('input', { maxlength: '30', autocomplete: 'given-name', value: state.name }), dob = dateFields(state.dob, true);
    const years = h('select', null, [70, 75, 80, 85, 90, 95, 100, 105, 110].map(n => h('option', { value: String(n) }, `${n} years`)));
    years.value = String(state.years);
    open('Birth date and length', [group('Birth date', dob.el), field('Grid length', years), field('Name for the poster (optional)', name)], 'Save changes', () => {
      const r = dob.read(), msg = checkDob(r); if (msg) return msg;
      Object.assign(state, { dob: r.value, years: Number(years.value), name: name.value.trim() });
      selected = -1; commit('Saved');
    });
  }
  function remove(key, item) {
    const list = state[key], i = list.indexOf(item);
    list.splice(i, 1); commit(`${item.label} removed`); $('panel').focus();
  }

  // ---- Panels ----
  const row = (item, detail, edit, key, swatch) => h('li', null, swatch,
    h('div', { class: 'what' }, h('strong', null, item.label), h('span', null, detail)),
    h('button', { type: 'button', class: 'plain', 'aria-label': `Edit ${item.label}`, onclick: edit }, 'Edit'),
    h('button', { type: 'button', class: 'plain', 'aria-label': `Remove ${item.label}`, onclick: () => remove(key, item) }, 'Remove'));
  const chips = (list, pick) => h('div', { class: 'chips' }, list.map(p => btn(p.label, () => pick(p))));

  const panels = {
    stages() {
      const layer = P.LAYERS.find(l => l.id === state.layer), byId = new Map(state.stages.map(s => [s.id, s]));
      const used = new Set(state.stages.filter(s => s.layer === layer.id).map(s => s.label));
      return [
        h('h2', null, `${layer.name} stages`),
        h('p', null, 'Each layer has its own stages. Switch layers above the grid.'),
        model.stages.length ? h('ul', { class: 'items' }, model.stages.map(m => {
          const s = byId.get(m.id), end = s.end ? D.format(s.end) : m.a > now ? 'onwards' : 'now';
          return row(s, `${D.format(s.start)} to ${end}, ${plural(m.weeks, 'week')}`.replace('to onwards', 'onwards'),
            () => editStage(s), 'stages', h('span', { class: 'swatch', style: `background:${m.colour}` }));
        })) : null,
        h('h3', null, 'Add from the list'),
        chips(layer.presets.filter(p => !used.has(p.label)), p => editStage(null, { label: p.label, ...(p.guess ? p.guess(state.dob) : {}) })),
        h('div', { class: 'actions' }, btn('Enter your own stage', () => editStage(null), 'solid'))
      ];
    },
    marks() {
      const today = D.fromDay(now), used = new Set(state.marks.map(m => m.label));
      const sorted = state.marks.slice().sort((a, b) => D.resolve(a.date, 'mark') - D.resolve(b.date, 'mark'));
      const pick = p => editMark(null, { label: p.label, date: p.guess && p.guess(state.dob, today) });
      return [
        h('h2', null, 'Milestones and plans'),
        sorted.length ? h('ul', { class: 'items' }, sorted.map(m => row(m,
          D.format(m.date) + (D.resolve(m.date, 'mark') > now ? ', planned' : ''), () => editMark(m), 'marks'))) : null,
        h('h3', null, 'Looking back'), chips(P.MILESTONES.filter(p => !used.has(p.label)), pick),
        h('h3', null, 'Looking ahead'), chips(P.PLANS.filter(p => !used.has(p.label)), pick),
        h('div', { class: 'actions' }, btn('Enter your own milestone', () => editMark(null), 'solid'))
      ];
    },
    events() {
      const born = D.birthday(state.dob, 0);
      return [
        h('h2', null, 'Events in your lifetime'),
        h('p', null, 'Turn on a pack, then untick anything you don’t want.'),
        PACKS.map(p => {
          const mine = p.events.filter(e => D.resolve(D.fromIso(e.date), 'mark') >= born);
          return h('div', { class: 'pack' },
            h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'pack-' + p.id, checked: !!state.packs[p.id], onchange(ev) {
              if (ev.target.checked) state.packs[p.id] = true; else delete state.packs[p.id];
              commit(); $('pack-' + p.id).focus();
            } }), h('span', null, p.name), h('span', { class: 'when' }, String(mine.length))),
            state.packs[p.id] ? h('ul', null, mine.map(e => h('li', null, h('label', { class: 'check' },
              h('input', { type: 'checkbox', id: e.id, checked: !state.hidden[e.id], onchange(ev) {
                if (ev.target.checked) delete state.hidden[e.id]; else state.hidden[e.id] = true;
                commit(); $(e.id).focus();
              } }), h('span', { class: 'when' }, e.date.slice(0, 4)), h('span', null, e.label))))) : null);
        })
      ];
    },
    tail() {
      const used = new Set(state.tail.map(t => t.label));
      return [
        h('h2', null, `What’s left if you reach ${state.years}`),
        h('p', null, 'Rough counts, based on how often you do each thing now.'),
        state.tail.map((t, i) => {
          const n = model.tail[i].count, each = n > 1500 ? 100 : n > 150 ? 10 : 1;
          return h('div', { class: 'left' }, h('p', { class: 'count' }, G.num(n)), h('p', null, h('strong', null, t.label)),
            h('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: Math.ceil(n / each) }, () => h('i'))),
            h('p', { class: 'small' }, (t.perYear === 1 ? 'Once a year' : `${G.num(Math.round(t.perYear * 100) / 100)} times a year`) +
              (t.born ? `, until they turn ${t.until}` : '') + (each > 1 ? `. Each square is ${each}.` : '.')),
            h('button', { type: 'button', class: 'plain', 'aria-label': `Edit ${t.label}`, onclick: () => editTail(t) }, 'Edit'), ' ',
            h('button', { type: 'button', class: 'plain', 'aria-label': `Remove ${t.label}`, onclick: () => remove('tail', t) }, 'Remove'));
        }),
        h('h3', null, 'Add from the list'),
        chips(P.TAIL.filter(p => !used.has(p.label)), p => editTail(null, { label: p.label, perYear: p.perYear, person: p.person })),
        h('div', { class: 'actions' }, btn('Enter your own count', () => editTail(null), 'solid'))
      ];
    },
    save() {
      const radio = (id, label) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'kind', checked: look.kind === id,
        onchange() { look.kind = id; look.labels = id === 'poster'; renderPanel(); $('panel').querySelector('[name=kind]:checked').focus(); } }), h('span', null, label));
      const pic = h('img', { class: 'preview', alt: `Preview of the ${look.kind === 'poster' ? 'poster' : 'sharing image'}` });
      const full = picture(), small = h('canvas', { width: 540, height: Math.round(540 * full.height / full.width) });
      small.getContext('2d').drawImage(full, 0, 0, small.width, small.height);
      pic.src = small.toDataURL();
      full.width = full.height = 0; // hands the memory back straight away, which matters on phones
      return [
        h('h2', null, 'Save a picture'),
        h('p', null, `Shows the ${P.LAYERS.find(l => l.id === state.layer).name} layer. Switch layers above the grid.`),
        h('div', { class: 'field' }, radio('poster', 'Poster, prints up to A2'), radio('share', 'Sharing image, 4:5'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'labels', checked: look.labels,
            onchange(ev) { look.labels = ev.target.checked; renderPanel(); $('labels').focus(); } }), h('span', null, 'Include names and labels'))),
        pic, h('div', { class: 'actions' }, btn('Save PNG', savePicture, 'solid')),
        h('h3', null, 'Backup'),
        h('p', null, 'Your grid lives in this browser only. Safari can clear it if you don’t visit for a week, so keep a backup file. It also moves your grid to another device.'),
        h('div', { class: 'actions' }, btn('Save backup', saveBackup), btn('Load backup', () => $('file').click())),
        h('h3', null, 'Start again'),
        h('div', { class: 'actions' }, btn('Reset everything', reset))
      ];
    }
  };
  function renderPanel() {
    for (const b of document.querySelectorAll('.tabs button')) {
      const on = b.id === 'tab-' + tab;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      if (on) $('panel').setAttribute('aria-labelledby', b.id);
    }
    $('panel').replaceChildren(...panels[tab]().flat().filter(Boolean));
  }
  document.querySelector('.tabs').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    tab = b.id.slice(4); renderPanel(); $('rail').scrollTop = 0;
    if ($('rail').getBoundingClientRect().top < 0) $('rail').scrollIntoView();
  });
  document.querySelector('.tabs').addEventListener('keydown', ev => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (!step) return;
    const all = [...document.querySelectorAll('.tabs button')], next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    next.click(); next.focus();
  });

  // ---- The opening survey ----
  // Answers go straight into the real grid, so it fills in as people go and nothing is lost if they stop early.
  const byLabel = (list, labels) => labels.map(l => list.find(p => p.label === l));
  const SURVEY = {
    2: { title: 'What has filled your years?', hint: 'Rough years are fine. Leave the second one empty if it’s still going.',
      key: 'stages', options: () => P.LAYERS[0].presets, start: ['Early childhood', 'Primary school', 'High school'],
      // One per option, picked so stages that usually follow each other stay easy to tell apart, colour-blind readers included.
      colours: [0, 1, 2, 0, 7, 3, 6, 4, 5] },
    3: { title: 'Which moments stand out?', hint: 'Just the year. You can add exact dates and more of your own later.',
      key: 'marks', options: () => byLabel(P.MILESTONES, ['Got my licence', 'Moved out', 'Met my partner', 'Got married', 'Child born', 'Bought a home', 'Changed careers', 'Big trip']) },
    4: { title: 'What are you looking forward to?', hint: 'A guess at the year is enough.', key: 'marks', options: () => P.PLANS },
    5: { title: 'What would you like to count?', hint: 'We’ll work out roughly how many you have left.',
      key: 'tail', options: () => byLabel(P.TAIL, ['Summers', 'Books', 'Beach swims', 'Dinners with old friends', 'Overseas trips', 'Visits with Mum', 'Visits with Dad']) },
    6: { title: 'What was going on around you?', hint: 'Pick any sets of events to mark on your grid.' }
  };
  const LAST = 6;

  function goTo(step) {
    if (step > LAST) delete state.step; else state.step = step;
    commit(); scrollTo(0, 0);
    const heading = $(step > LAST ? 'panel' : 'survey').querySelector('h2');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }
  function renderSurvey(step) {
    if (!step) { $('survey').replaceChildren(); return; }
    const q = SURVEY[step], error = h('p', { class: 'error', role: 'alert', hidden: true });
    const body = step === 1 ? askBirth() : step === LAST ? askPacks() : askList(q);
    $('survey').replaceChildren(h('form', { novalidate: true, onsubmit(ev) {
      ev.preventDefault();
      const msg = body.done();
      error.textContent = msg || ''; error.hidden = !msg;
      if (!msg) goTo(step + 1);
    } },
      h('div', { class: 'progress', role: 'img', 'aria-label': `Question ${step} of ${LAST}` },
        Array.from({ length: LAST }, (_, i) => h('i', { class: i < step ? 'on' : null }))),
      h('h2', null, step === 1 ? 'When were you born?' : q.title), h('p', { class: 'small' }, step === 1 ? 'Six quick questions, and your life fills in as you go.' : q.hint),
      body.el, error,
      h('div', { class: 'actions' },
        h('button', { type: 'submit', class: 'solid' }, step === LAST ? 'Show my grid' : 'Next'),
        step > 1 && btn('Back', () => goTo(step - 1)),
        step > 1 && step < LAST && btn('Skip the rest', () => goTo(LAST + 1), 'plain'),
        step === 1 && !state.dob && btn('See an example', () => { state = S.clean(P.EXAMPLE); commit(); }, 'plain')),
      step === 1 && h('p', { class: 'small' }, 'Your answers stay in this browser. Nothing is sent anywhere.')));
  }
  function askBirth() {
    const dob = dateFields(state.dob, true), name = h('input', { maxlength: '30', autocomplete: 'given-name', value: state.name });
    return {
      el: h('div', null, h('fieldset', { class: 'field' }, h('legend', { class: 'sr' }, 'Birth date'), dob.el), field('First name for your poster (optional)', name)),
      done() {
        const r = dob.read(), msg = checkDob(r); if (msg) return msg;
        // A different birth date makes every guessed year wrong, so those questions start again.
        if (state.dob && JSON.stringify(state.dob) !== JSON.stringify(r.value)) Object.assign(state, { stages: [], marks: [], tail: [] });
        Object.assign(state, { dob: r.value, name: name.value.trim() });
      }
    };
  }
  function askPacks() {
    return { done() {}, el: h('div', { class: 'options' }, PACKS.map(p => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !!state.packs[p.id], onchange(ev) {
        if (ev.target.checked) state.packs[p.id] = true; else delete state.packs[p.id];
        commit();
      } }), h('span', null, p.name)))) };
  }
  function askList(q) {
    const list = state[q.key], today = D.fromDay(now), fresh = q.start && !list.length;
    const rows = q.options().map(p => {
      const old = list.find(x => x.label === p.label && (q.key !== 'stages' || x.layer === 'life'));
      const guess = old || (q.key === 'stages' ? p.guess && p.guess(state.dob) : q.key === 'marks' ? p.guess && { date: p.guess(state.dob, today) } : p) || {};
      const small = (label, value, width) => h('input', { inputmode: 'numeric', autocomplete: 'off', maxlength: '4', class: width, 'aria-label': `${p.label}, ${label}`, value: value ? String(value) : '', oninput: sync });
      const tick = h('input', { type: 'checkbox', checked: !!old || !!fresh && q.start.includes(p.label), onchange() { sync(); if (tick.checked && !one.value) one.focus(); } });
      const from = guess.start || guess.date, one = q.key === 'tail' ? small('times a year', p.person ? guess.perYear : Math.round(guess.perYear * 100) / 100) : small('year' + (q.key === 'stages' ? ' started' : ''), from && from.y);
      const two = q.key === 'stages' ? small('year ended', guess.end && guess.end.y) : p.person ? small('year they were born', guess.born) : null;
      const parts = q.key === 'stages' ? [one, 'to', two] : q.key === 'marks' ? [one] : p.person ? [one, 'a year, born', two] : [one, 'a year'];
      const extra = h('span', { class: 'years' }, parts);
      const id = old ? old.id : S.newId(), isYear = v => /^\d{4}$/.test(v) && v >= state.dob.y && v <= 2200;
      // Keeps the month of a guess when only its year is changed.
      const withYear = (part, y) => ({ ...(part && part.m ? { m: part.m } : {}), ...(part && part.d && part.y === y ? { d: part.d } : {}), y });
      function read() {
        const a = one.value.trim(), b = two ? two.value.trim() : '';
        if (q.key === 'tail') {
          const n = Number(a.replace(',', '.'));
          if (!(n > 0 && n <= 1000)) return { bad: one, msg: `How many times a year for “${p.label}”?` };
          const t = { id, label: p.label, perYear: n };
          if (p.person) {
            if (!/^\d{4}$/.test(b) || b > today.y || b < today.y - 115) return { bad: two, msg: `Add the year they were born for “${p.label}”.` };
            t.born = Number(b); t.until = old && old.until || Math.max(90, today.y - t.born + 5);
          }
          return { item: t };
        }
        if (!isYear(a)) return { bad: one, msg: a.length === 4 && a < state.dob.y ? `“${p.label}” is before you were born.` : `Add a year for “${p.label}”, or untick it.` };
        if (q.key === 'marks') return { item: { id, label: p.label, date: withYear(guess.date, Number(a)) } };
        if (b && !isYear(b)) return { bad: two, msg: `Check the end year for “${p.label}”.` };
        const item = { id, label: p.label, layer: 'life', colour: 0, start: withYear(guess.start, Number(a)), end: b ? withYear(guess.end, Number(b)) : null };
        if (item.end && D.resolve(item.end, 'end') < D.resolve(item.start, 'start')) return { bad: two, msg: `“${p.label}” ends before it starts.` };
        return { item };
      }
      return { p, tick, extra, read, inputs: [one, two].filter(Boolean),
        el: h('div', { class: 'option' }, h('label', { class: 'check' }, tick, h('span', null, p.label)), extra) };
    });
    function sync() {
      const asked = new Set(rows.map(r => r.p.label)), error = $('survey').querySelector('.error');
      if (error) error.hidden = true;
      state[q.key] = state[q.key].filter(x => !(asked.has(x.label) && (q.key !== 'stages' || x.layer === 'life')));
      rows.forEach((r, i) => {
        r.extra.hidden = !r.tick.checked; r.inputs.forEach(f => f.removeAttribute('aria-invalid'));
        const got = r.tick.checked && r.read();
        if (!got || !got.item) return;
        if (q.colours) got.item.colour = q.colours[i];
        state[q.key].push(got.item);
      });
      commit();
    }
    rows.forEach(r => { r.extra.hidden = !r.tick.checked; });
    if (fresh) queueMicrotask(sync);
    return { el: h('div', { class: 'options' }, rows.map(r => r.el)), done() {
      for (const r of rows) {
        const got = r.tick.checked && r.read();
        if (got && got.bad) { got.bad.setAttribute('aria-invalid', 'true'); got.bad.focus(); return got.msg; }
      }
    } };
  }

  // ---- Files ----
  const picture = () => look.kind === 'poster' ? G.drawPoster(model, { priv: !look.labels }) : G.drawShare(model, { priv: !look.labels });
  function download(blob, name) {
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  // On a claude.ai page ordinary downloads are blocked, so files go through its own save prompt.
  const hosted = window.claude && typeof window.claude.use === 'function' ? window.claude.use('downloads').catch(() => null) : null;
  async function deliver(blob, name) {
    if (hosted) {
      const saver = await hosted;
      if (!saver) return toast('This page can’t save files here. Try opening it in a browser.');
      try { await saver.save({ filename: name, data: blob }); toast(`Saved ${name}`); }
      catch (err) { if (!err || err.code !== 'declined') toast('That didn’t save. Try opening this page in a browser.'); }
      return;
    }
    const file = new File([blob], name, { type: blob.type });
    // On phones the share sheet is the only way to reach the photo library.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    download(blob, name); toast(`Saved ${name}`);
  }
  function savePicture() {
    // canvas.toBlob waits for idle time, over a second for a poster. By then a phone may refuse to open its share sheet.
    const data = atob(picture().toDataURL('image/png').split(',')[1] || '');
    if (!data) return toast('The picture was too big for this browser. Try the sharing image.');
    deliver(new Blob([Uint8Array.from(data, c => c.charCodeAt(0))], { type: 'image/png' }), `life-by-the-week-${look.kind}-${D.toIso(now)}.png`);
  }
  const saveBackup = () => deliver(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }), `life-by-the-week-backup-${D.toIso(now)}.json`);
  $('file').addEventListener('change', async ev => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    let next = null;
    try { if (file.size < 2e6) next = S.clean(JSON.parse(await file.text())); } catch { /* not JSON, handled below */ }
    if (!next) return toast('That isn’t a Life by the Week backup.');
    open('Load this backup?', h('p', { class: 'field' }, `It has ${plural(next.stages.length, 'stage')} and ${plural(next.marks.length, 'milestone')}. It replaces what’s here now.`),
      'Load backup', () => { state = next; selected = -1; commit('Backup loaded'); }, { risky: true });
  });
  function reset() {
    open('Reset everything?', h('p', { class: 'field' }, 'This clears your birth date and everything you’ve added from this browser. You can’t undo it, so save a backup first if you might want it.'),
      'Reset everything', startOver, { risky: true, extra: btn('Save backup', saveBackup) });
  }
  function startOver() { S.clear(); state = S.blank(); selected = -1; tab = 'stages'; render(); scrollTo(0, 0); }

  // ---- Start ----
  $('example-end').addEventListener('click', startOver);
  $('setup-open').addEventListener('click', setup);
  let lastWidth = 0;
  new ResizeObserver(() => { const w = grid.clientWidth; if (w !== lastWidth) { lastWidth = w; drawGrid(); } }).observe(grid);
  // A tab left open overnight, or changed in another tab, catches up when it is looked at again.
  addEventListener('storage', () => { state = S.load(); selected = -1; render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && D.today() !== now) render(); });
  render();
  // Canvas text does not wait for web fonts, so draw again once they arrive.
  Promise.all(['400 20px "Barlow Condensed"', '700 20px "Barlow Condensed"'].map(f => document.fonts.load(f))).then(render, () => {});
})();
