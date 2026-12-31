// The page: holds the saved state, redraws after every change, and runs the panels and dialogs.
(function () {
  const { dates: D, presets: P, draw: G, store: S, survey, ui, PACKS } = window.LBW;
  const { h, btn, field, group, textInput, numberInput, markBad, toast, dateFields } = ui;
  const $ = id => document.getElementById(id);
  const plural = (n, one) => `${G.num(n)} ${one}${n === 1 ? '' : 's'}`;
  const grid = $('grid'), panel = $('panel'), rail = $('rail'), dialog = $('dialog');
  const WIDE = matchMedia('(min-width: 1000px)');

  let state = S.load(), now, model, layout;
  let step = -1;         // survey question on screen, 0 once it's finished
  let selected = -1;     // chosen square
  let tab = 'stages';
  let warned = false;    // said once that this browser won't store anything
  const picture = { kind: 'poster', labels: true };

  // ---- Saving and redrawing ----
  function commit(msg, undo) {
    if (!S.save(state) && !warned) { warned = true; msg = 'This browser won’t store your grid. Save a backup file before you leave.'; undo = null; }
    render();
    if (msg) toast(msg, undo);
  }
  // Swaps in a whole new state, with a way back.
  function replaceState(next, msg) {
    const old = state;
    state = next; selected = -1; tab = 'stages'; step = -1;
    commit(msg, msg && (() => { state = old; step = -1; commit(); }));
    scrollTo(0, 0);
  }
  function render() {
    now = D.today();
    model = G.buildModel(state, now);
    const next = state.dob ? state.step || 0 : 1, ready = !next;
    if (next !== step) { step = next; showQuestion(step); }

    $('survey').hidden = ready;
    for (const id of ['layers', 'rail', 'setup-open', 'readout']) $(id).hidden = !ready;
    $('numbers').hidden = !state.dob;
    $('example-note').hidden = !state.example;
    if (state.example) $('setup-open').hidden = true; // Sam's birth date isn't theirs to change
    grid.tabIndex = ready ? 0 : -1;
    grid.setAttribute('role', ready ? 'application' : 'img');
    grid.setAttribute('aria-label', ready ? 'Grid of weeks. Use the arrow keys to move between weeks.' : 'Your life as a grid of weeks');

    if (state.dob) {
      $('lived').textContent = G.num(model.lived);
      $('lived-label').textContent = model.lived === 1 ? 'week lived' : 'weeks lived';
      $('to-go').textContent = `${G.num(model.toGo)} to go until ${state.years}`;
    }
    if (ready) { $('layers').replaceChildren(...layerButtons()); renderPanel(); }
    draw(); renderReadout();
  }
  function draw() {
    const dpr = Math.min(3, window.devicePixelRatio || 1), strip = $('strip');
    if (grid.clientWidth) layout = G.drawScreen(grid, model, grid.clientWidth, dpr, { selected });
    if (strip && strip.clientWidth) G.drawStrip(strip, model, dpr);
  }
  const layerButtons = () => P.LAYERS.map(l => h('button', { type: 'button', 'aria-pressed': String(l.id === state.layer), onclick(ev) {
    const box = ev.currentTarget.parentElement.id;
    state.layer = l.id; commit();
    $(box).querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  } }, l.name));

  // ---- Survey ----
  const showQuestion = survey.mount($('survey'), {
    state: () => state,
    commit,
    go(to) {
      if (to) state.step = to; else delete state.step;
      commit(); scrollTo(0, 0);
      (to ? $('survey').querySelector('h2') : grid).focus({ preventScroll: true });
    },
    example() { replaceState(S.clean(P.EXAMPLE)); }
  });

  // ---- Reading one week ----
  // Squares are small on a phone, so these fix a near miss.
  const nudge = (by, sign, label) => h('button', { type: 'button', 'aria-label': label, title: label, disabled: !(selected + by >= 0 && selected + by < model.total), onclick() {
    select(selected + by);
    const again = $('readout').querySelector(`[aria-label="${label}"]`);
    if (again) again.focus();
  } }, sign);
  function renderReadout(index = selected) {
    const box = $('readout');
    if (step) return;
    if (index < 0) { box.replaceChildren(h('p', null, 'Tap any square to see that week or add something to it.')); return; }
    const [a, b] = D.weekRange(state.dob, index), stage = model.fill[index], date = D.fromDay(a);
    const found = [stage && stage.label, ...(model.marks.get(index) || []).map(k => k.text)].filter(Boolean);
    box.replaceChildren(...[
      h('strong', null, `Age ${Math.floor(index / 52)}, week ${index % 52 + 1}`),
      h('p', null, D.formatRange(a, b) + (index === model.current ? ' (this week)' : '')),
      found.length && h('p', null, found.join(', ')),
      index === selected && h('div', { class: 'actions' },
        btn(index > model.current ? 'Add a plan' : 'Add a milestone', () => editMark(null, { date })),
        btn('Start a stage', () => editStage(null, { start: date })),
        nudge(-1, '←', 'Week before'), nudge(1, '→', 'Week after'))
    ].filter(Boolean));
  }
  function select(index) { selected = index; draw(); renderReadout(); }
  function indexAt(ev) {
    const r = grid.getBoundingClientRect(), k = grid.width / r.width;
    return layout ? G.hit(layout, (ev.clientX - r.left) * k, (ev.clientY - r.top) * k, state.years) : -1;
  }
  grid.addEventListener('click', ev => { if (!step) select(indexAt(ev)); });
  grid.addEventListener('pointermove', ev => { if (!step && ev.pointerType === 'mouse' && selected < 0) renderReadout(indexAt(ev)); });
  grid.addEventListener('pointerleave', () => renderReadout());
  grid.addEventListener('keydown', ev => {
    if (step) return;
    if (ev.key === 'Escape') return select(-1);
    if (ev.key === 'Enter' && selected >= 0) {
      ev.preventDefault(); // or the same key press submits the dialog it opens
      return $('readout').querySelector('button').click();
    }
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -52, ArrowDown: 52 }[ev.key];
    if (!by) return;
    ev.preventDefault();
    const next = selected < 0 ? Math.min(model.current, model.total - 1) : selected + by;
    if (next >= 0 && next < model.total) select(next);
  });

  // ---- Dialogs ----
  // onsubmit returns a message to keep the dialog open, or nothing to close it.
  function open(title, body, submitLabel, onsubmit, { extra, focus, risky } = {}) {
    const from = $('readout').contains(document.activeElement) ? grid : panel;
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const form = h('form', { novalidate: true, onsubmit(ev) {
      ev.preventDefault();
      const msg = onsubmit();
      if (!msg) return dialog.close();
      error.textContent = msg; error.hidden = false;
    } },
      h('h2', { id: 'dialog-title', tabindex: '-1' }, title), body, error,
      h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'solid' }, submitLabel), btn('Cancel', () => dialog.close()), extra));
    dialog.replaceChildren(form);
    dialog.showModal();
    // Risky dialogs start on Cancel, so a stray Enter does no harm. Filled-in ones start on the heading, so a phone keyboard doesn't cover them.
    (risky ? form.querySelector('.actions button:not([type=submit])') : focus || form.querySelector('h2')).focus();
    // Saving redraws the button that opened this, so the browser can't put focus back by itself.
    dialog.onclose = () => {
      const at = document.activeElement;
      if (at === document.body || dialog.contains(at)) from.focus({ preventScroll: true });
    };
  }
  function upsert(list, item) {
    const i = list.findIndex(x => x.id === item.id);
    if (i < 0) list.push(item); else list[i] = item;
  }
  // Says why a date can't be drawn, or nothing when it can.
  function offGrid(first, last = first) {
    if (last < D.birthday(state.dob, 0)) return 'That’s before you were born, so it can’t go on the grid.';
    if (first >= D.birthday(state.dob, state.years)) return `That’s past the end of your grid at ${state.years}. You can make it longer in “Birth date and length”.`;
    return '';
  }
  const needsName = input => { markBad(input); return 'Give it a name.'; };
  const added = (item, label) => item ? 'Saved' : `${label} added`;

  function nextColour() {
    const used = state.stages.filter(s => s.layer === state.layer).map(s => s.colour);
    const free = G.COLOURS.findIndex((_, i) => !used.includes(i));
    return free >= 0 ? free : used.length % G.COLOURS.length;
  }
  function editStage(item, seed = {}) {
    const from = item || { label: '', colour: nextColour(), layer: state.layer, ...seed };
    const name = textInput(from.label), start = dateFields(from.start), end = dateFields(from.end);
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
      const label = name.value.trim();
      if (!label) return needsName(name);
      const a = start.read(); if (a.error) return a.error;
      const b = end.empty() ? { value: null } : end.read(); if (b.error) return b.error;
      if (b.value && D.resolve(b.value, 'end') < D.resolve(a.value, 'start')) return 'The end is before the start.';
      const off = offGrid(D.resolve(a.value, 'start'), b.value ? D.resolve(b.value, 'end') : Infinity); if (off) return off;
      const stage = { id: item ? item.id : S.newId(), layer: layer.value, label, colour: Number(swatches.querySelector(':checked').value), start: a.value, end: b.value };
      state.layer = stage.layer;
      upsert(state.stages, stage);
      const clash = G.overlapping(G.buildModel(state, now), stage.id)[0];
      commit(clash ? `“${label}” overlaps “${clash}”, so whichever started later shows on top. Use another layer to see both.` : added(item, label));
    }, { focus: !from.label ? name : !from.start && start.first });
  }
  function editMark(item, seed = {}) {
    const from = item || { label: '', ...seed }, name = textInput(from.label), when = dateFields(from.date);
    open(item ? 'Edit milestone' : 'Add a milestone', [
      field('Name', name), group('When', when.el), h('p', { class: 'small hint' }, 'The year is enough. Future dates show as plans.')
    ], item ? 'Save changes' : 'Add milestone', () => {
      const label = name.value.trim();
      if (!label) return needsName(name);
      const d = when.read(); if (d.error) return d.error;
      const off = offGrid(G.markDay(d.value, state.dob)); if (off) return off;
      upsert(state.marks, { id: item ? item.id : S.newId(), label, date: d.value });
      commit(added(item, label));
    }, { focus: !from.label ? name : !from.date && when.first });
  }
  function editTail(item, seed = {}) {
    const from = item || { label: '', perYear: 1, ...seed };
    const name = textInput(from.label), per = numberInput(Math.round(from.perYear * 100) / 100, 6);
    per.inputMode = 'decimal';
    const shared = h('input', { type: 'checkbox', checked: !!(from.born || from.person), onchange() { person.hidden = !shared.checked; } });
    const born = numberInput(from.born), until = numberInput(from.until || 90, 3);
    const person = h('div', { hidden: !shared.checked }, field('Year they were born', born), field('Count until they turn', until));
    open(item ? 'Edit count' : 'Count what’s left', [
      field('What', name), field('Times a year', per), h('label', { class: 'check field' }, shared, h('span', null, 'This is time with someone else')), person
    ], item ? 'Save changes' : 'Add count', () => {
      const label = name.value.trim(), n = Number(per.value.replace(',', '.'));
      if (!label) return needsName(name);
      if (!(n > 0 && n <= 1000)) { markBad(per); return 'Times a year needs to be a number up to 1,000.'; }
      // Keeps an exact rate, such as one election every three years, when the rounded number wasn't touched.
      const t = { id: item ? item.id : S.newId(), label, perYear: Math.abs(n - from.perYear) < 0.006 ? from.perYear : n };
      if (shared.checked) {
        const y = D.fromDay(now).y, age = y - Number(born.value);
        if (!/^\d{4}$/.test(born.value.trim()) || age < 0 || age > 115) { markBad(born); return 'Enter the year they were born.'; }
        if (!(Number(until.value) > age && Number(until.value) <= 120)) { markBad(until); return `They turn ${age} this year, so choose an older age.`; }
        t.born = Number(born.value); t.until = Number(until.value);
      }
      upsert(state.tail, t); commit(added(item, label));
    }, { focus: !from.label ? name : from.person && born });
  }
  function setup() {
    const name = textInput(state.name, 30), dob = dateFields(state.dob, true);
    const years = h('select', null, S.LENGTHS.map(n => h('option', { value: String(n) }, `${n} years`)));
    years.value = String(state.years);
    open('Birth date and length', [group('Birth date', dob.el), field('Grid length', years), field('Name for the poster (optional)', name)], 'Save changes', () => {
      const r = dob.read(), msg = r.error || S.dobProblem(r.value);
      if (msg) return msg;
      const least = S.minYears(r.value);
      if (Number(years.value) < least) { markBad(years); return `Choose at least ${least} years, so today fits on the grid.`; }
      const moved = S.changeDob(state, r.value);
      Object.assign(state, { years: Number(years.value), name: name.value.trim() });
      selected = -1; commit(moved ? 'Saved. Dates worked out from your birth date moved with it.' : 'Saved');
    });
  }
  function remove(key, item) {
    const i = state[key].findIndex(x => x.id === item.id);
    state[key].splice(i, 1);
    commit(`${item.label} removed`, () => { state[key].splice(i, 0, item); commit(); panel.focus({ preventScroll: true }); });
    panel.focus({ preventScroll: true });
  }

  // ---- Panels ----
  const links = (item, key, edit) => [['Edit', edit], ['Remove', remove.bind(null, key)]].map(([word, act]) =>
    h('button', { type: 'button', class: 'plain', 'aria-label': `${word} ${item.label}`, onclick: () => act(item) }, word));
  const row = (item, key, edit, detail, swatch) => h('li', null, swatch,
    h('div', { class: 'what' }, h('strong', null, item.label), h('span', null, detail)), links(item, key, edit));
  const chips = (list, pick) => h('div', { class: 'chips' }, list.map(p => btn(p.label, () => pick(p))));
  const own = (label, act) => h('div', { class: 'actions' }, btn(label, act, 'solid'));
  const layerPicker = () => h('div', { id: 'panel-layers', class: 'layers', role: 'group', 'aria-label': 'Layer' }, layerButtons());
  // Leaves out anything already added, for lists where a second one makes no sense.
  const unused = (list, have) => list.filter(p => !have.some(x => x.label === p.label));

  const short = n => G.num(Math.round(n * 100) / 100);
  const often = n => n === 1 ? 'Once a year' : n < 1 ? `Once every ${short(1 / n)} years` : `${short(n)} times a year`;

  const panels = {
    stages() {
      const layer = P.LAYERS.find(l => l.id === state.layer), mine = state.stages.filter(s => s.layer === layer.id);
      return [
        h('h2', null, `${layer.name} stages`), h('p', null, 'Things that overlap, like a job and a home, go in different layers.'),
        layerPicker(),
        model.stages.length > 0 && h('ul', { class: 'items' }, model.stages.map(m => {
          const s = mine.find(x => x.id === m.id), from = D.format(s.start);
          const span = s.end ? `${from} to ${D.format(s.end)}` : m.a > now ? `${from} onwards` : `${from} to now`;
          return row(s, 'stages', editStage, `${span}, ${plural(m.weeks, 'week')}`, h('span', { class: 'swatch', style: `background:${m.colour}` }));
        })),
        h('h3', null, 'Add from the list'),
        chips(layer.id === 'life' ? unused(layer.presets, mine) : layer.presets, p => editStage(null, { label: p.label, ...(p.guess && p.guess(state.dob)) })),
        own('Enter your own stage', () => editStage(null))
      ];
    },
    marks() {
      const when = m => G.markDay(m.date, state.dob), sorted = state.marks.slice().sort((a, b) => when(a) - when(b));
      const pick = p => editMark(null, { label: p.label, date: p.guess && p.guess(state.dob, D.fromDay(now)) });
      return [
        h('h2', null, 'Milestones and plans'),
        sorted.length > 0 && h('ul', { class: 'items' }, sorted.map(m => row(m, 'marks', editMark, D.format(m.date) + (when(m) > now ? ', planned' : '')))),
        h('h3', null, 'Looking back'), chips(P.MILESTONES, pick),
        h('h3', null, 'Looking ahead'), chips(P.PLANS, pick),
        own('Enter your own milestone', () => editMark(null))
      ];
    },
    events() {
      const born = D.birthday(state.dob, 0);
      const box = (id, on, change, ...rest) => h('label', { class: 'check' }, h('input', { type: 'checkbox', id, checked: on, onchange(ev) {
        change(ev.target.checked); commit(); $(id).focus({ preventScroll: true });
      } }), ...rest);
      const flag = (map, key, on) => { if (on) map[key] = true; else delete map[key]; };
      return [
        h('h2', null, 'Events in your lifetime'), h('p', null, 'Turn on a pack, then untick anything you don’t want.'),
        PACKS.map(p => {
          const mine = p.events.filter(e => D.resolve(D.fromIso(e.date)) >= born);
          return h('div', { class: 'pack' },
            box('pack-' + p.id, !!state.packs[p.id], on => flag(state.packs, p.id, on), h('span', null, p.name), h('span', { class: 'when' }, String(mine.length))),
            state.packs[p.id] && h('ul', null, mine.map(e => h('li', null,
              box(e.id, !state.hidden[e.id], on => flag(state.hidden, e.id, !on), h('span', { class: 'when' }, e.date.slice(0, 4)), h('span', null, e.label))))));
        })
      ];
    },
    tail() {
      return [
        h('h2', null, `What’s left if you reach ${state.years}`), h('p', null, 'Rough counts, based on how often you do each thing now.'),
        state.tail.map((t, i) => {
          const n = model.tail[i].count, each = n > 1500 ? 100 : n > 150 ? 10 : 1;
          return h('div', { class: 'left' }, h('p', { class: 'count' }, G.num(n)), h('p', null, t.label),
            h('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: Math.ceil(n / each) }, () => h('i'))),
            h('p', { class: 'small' }, often(t.perYear) + (t.born ? `, until they turn ${t.until}` : '') + (each > 1 ? `. Each square is ${each}.` : '.')),
            links(t, 'tail', editTail));
        }),
        state.tail.length > G.POSTER_COUNTS && h('p', { class: 'small hint' }, `The poster has room for the first ${G.POSTER_COUNTS}.`),
        h('h3', null, 'Add from the list'), chips(unused(P.TAIL, state.tail), p => editTail(null, p)),
        own('Enter your own count', () => editTail(null))
      ];
    },
    save() {
      const refresh = id => { renderPanel(); $(id).focus({ preventScroll: true }); };
      const kind = (id, label) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'kind', id: 'kind-' + id, checked: picture.kind === id,
        onchange() { picture.kind = id; picture.labels = id === 'poster'; refresh('kind-' + id); } }), h('span', null, label));
      const preview = drawPicture(540);
      preview.className = 'preview'; preview.setAttribute('role', 'img');
      preview.setAttribute('aria-label', `Preview of the ${picture.kind === 'poster' ? 'poster' : 'sharing image'}`);
      return [
        h('h2', null, 'Save a picture'), layerPicker(),
        h('div', { class: 'field' }, kind('poster', 'Poster, prints up to A2'), kind('share', 'Sharing image, 4:5'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'labels', checked: picture.labels,
            onchange(ev) { picture.labels = ev.target.checked; refresh('labels'); } }), h('span', null, 'Include names and labels'))),
        preview, own('Save PNG', savePicture),
        h('h3', null, 'Backup'),
        h('p', null, 'Your grid lives in this browser only. Safari can clear it if you don’t visit for a week. A backup file keeps it safe, and moves it to another device.'),
        h('div', { class: 'actions' }, btn('Save backup', saveBackup), btn('Load backup', () => $('file').click())),
        h('h3', null, 'Start again'), h('div', { class: 'actions' }, btn('Reset everything', reset))
      ];
    }
  };
  function renderPanel() {
    for (const b of document.querySelectorAll('.tabs button')) {
      const on = b.id === 'tab-' + tab;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', 'tab-' + tab);
    panel.replaceChildren(...panels[tab]().flat().filter(Boolean));
  }
  const tabs = document.querySelector('.tabs');
  tabs.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    tab = b.id.slice(4); renderPanel(); rail.scrollTop = 0;
    if (rail.getBoundingClientRect().top < 0) rail.scrollIntoView();
  });
  tabs.addEventListener('keydown', ev => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (!by) return;
    const all = [...tabs.children], next = all[(all.indexOf(document.activeElement) + by + all.length) % all.length];
    next.click(); next.focus();
  });

  // ---- Files ----
  const drawPicture = width => (picture.kind === 'poster' ? G.drawPoster : G.drawShare)(model, { priv: !picture.labels, width });
  const fileName = (what, type) => `life-by-the-week-${what}-${D.toIso(now)}.${type}`;
  async function deliver(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    // On phones the share sheet is the only way to reach the photo library.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(`Saved ${name}`);
  }
  function savePicture() {
    // canvas.toBlob waits for idle time, over a second for a poster. By then a phone may refuse to open its share sheet.
    const data = atob(drawPicture().toDataURL('image/png').split(',')[1] || '');
    if (!data) return toast('The picture was too big for this browser. Try the sharing image.');
    deliver(new Blob([Uint8Array.from(data, c => c.charCodeAt(0))], { type: 'image/png' }), fileName(picture.kind, 'png'));
  }
  const saveBackup = () => deliver(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }), fileName('backup', 'json'));
  $('file').addEventListener('change', async ev => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    let next = null;
    try { if (file.size < 2e6) next = S.clean(JSON.parse(await file.text())); } catch { /* not JSON, so next stays null */ }
    if (!next) return toast('That isn’t a Life by the Week backup.');
    open('Load this backup?', h('p', { class: 'field' }, `It has ${plural(next.stages.length, 'stage')} and ${plural(next.marks.length, 'milestone')}. It replaces what’s here now.`),
      'Load backup', () => replaceState(next, 'Backup loaded'), { risky: true });
  });
  const reset = () => open('Reset everything?',
    h('p', { class: 'field' }, 'This clears your birth date and everything you’ve added from this browser. Save a backup first if you might want it again.'),
    'Reset everything', startOver, { risky: true, extra: btn('Save backup', saveBackup) });
  function startOver() { replaceState(S.blank(), 'Everything cleared'); S.clear(); }

  // ---- Start ----
  $('example-end').addEventListener('click', () => { replaceState(S.blank(), 'Example cleared'); S.clear(); });
  $('setup-open').addEventListener('click', setup);
  let lastWidth = 0;
  new ResizeObserver(() => { if (grid.clientWidth !== lastWidth) { lastWidth = grid.clientWidth; draw(); } }).observe(grid);
  WIDE.addEventListener('change', draw);
  // A tab left open overnight, or changed in another tab, catches up when it's looked at again.
  addEventListener('storage', ev => { if (ev.key === null || ev.key === S.KEY) { state = S.load(); selected = -1; step = -1; render(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && D.today() !== now) render(); });
  render();
  // Canvas text doesn't wait for web fonts, so draw again once they arrive.
  Promise.all(['400 20px "Barlow Condensed"', '700 20px "Barlow Condensed"'].map(f => document.fonts.load(f))).then(render, () => {});
})();
