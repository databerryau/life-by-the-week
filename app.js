// The page: holds the saved state, redraws after every change, and runs the panels and dialogs.
(function () {
  const { dates: D, presets: P, draw: G, store: S, survey, ui, PACKS } = window.LBW;
  const { h, btn, field, group, textInput, numberInput, fault, check, credit, toast, dateFields } = ui;
  const $ = id => document.getElementById(id);
  const plural = (n, one) => `${G.num(n)} ${one}${n === 1 ? '' : 's'}`;
  const grid = $('grid'), panel = $('panel'), rail = $('rail'), menu = $('menu'), dialog = $('dialog');
  const WIDE = matchMedia('(min-width: 1000px)'), TOUCH = matchMedia('(pointer: coarse)'), STILL = matchMedia('(prefers-reduced-motion: reduce)');
  const APPLE = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  let state = S.load(), now, model, layout;
  let step = -1;         // survey question on screen, 0 once it's finished
  let selected = -1;     // chosen square
  let latest = -1;       // on a phone, the square last added to from a panel, for the Grid button to go to
  let atPanel = false;   // whether the middle of the screen is over the panel rather than the grid
  let tab = 'stages';
  let warned = false;    // said once that this browser won't store anything
  const picture = { kind: 'poster', labels: true, goals: true };

  // ---- Saving and redrawing ----
  function commit(msg, undo) {
    if (!S.save(state) && !warned) { warned = true; msg = 'This browser won’t store your grid. Save a backup file before you leave.'; undo = null; }
    render();
    if (msg) toast(msg, undo);
  }
  // Swaps in a whole new state, with a way back.
  function replaceState(next, msg) {
    const old = state;
    state = next; selected = latest = -1; tab = 'stages'; step = -1;
    commit(msg, msg && (() => { state = old; step = -1; commit(); }));
    scrollTo(0, 0);
  }
  // On a phone the grid is above the panel, so changing its height would slide the panel out from under a finger.
  function holdPanel(change) {
    const top = !WIDE.matches && atPanel && panel.getBoundingClientRect().top;
    change();
    if (top !== false) scrollBy(0, panel.getBoundingClientRect().top - top);
  }
  const render = () => holdPanel(redraw);
  function redraw() {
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
    const shown = model.stages.filter((s, i, all) => s.weeks && all.findIndex(x => x.label === s.label && x.colour === s.colour) === i);
    $('key').hidden = !ready || !shown.length;
    $('key').replaceChildren(...shown.map(s => h('li', null, h('span', { class: 'swatch', style: `background:${s.colour}` }), s.label)));
    draw(); renderReadout();
  }
  function draw() {
    const dpr = Math.min(3, window.devicePixelRatio || 1), strip = $('strip');
    if (grid.clientWidth) layout = G.drawScreen(grid, model, grid.clientWidth, dpr, { selected });
    if (strip && strip.clientWidth) G.drawStrip(strip, model, dpr);
  }
  const layerButtons = () => P.LAYERS.map(l => h('button', { type: 'button', 'aria-pressed': String(l.id === state.layer), onclick(ev) {
    const box = ev.currentTarget.parentElement.id;
    state.layer = l.id; latest = -1; commit();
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
    example() { replaceState(S.clean(P.EXAMPLE)); },
    load: () => $('file').click()
  });

  // ---- Reading one week ----
  // Squares are small on a phone, so these fix a near miss.
  const nudge = (by, sign, label, cls) => h('button', { type: 'button', class: cls, 'aria-label': label, title: label, disabled: !(selected + by >= 0 && selected + by < model.total), onclick() {
    select(selected + by);
    const again = $('readout').querySelector(`[aria-label="${label}"]`);
    if (again) again.focus({ preventScroll: true });
  } }, sign);
  function renderReadout(index = selected) { showWeek(index); makeRoom(); }
  // Leaves space under the grid for the week bar, which sits over the page on a phone.
  const makeRoom = () => $('grid').parentElement.style.setProperty('--week', $('readout').offsetHeight + 'px');
  function showWeek(index) {
    if (step) return;
    const picked = index >= 0 && index === selected, actions = $('week-actions'), steps = $('week-steps');
    const empty = !model.stages.length && `Nothing in ${P.LAYERS.find(l => l.id === state.layer).name} yet.`;
    $('readout').classList.toggle('picked', picked);
    actions.hidden = steps.hidden = !picked;
    if (index < 0) {
      $('week').replaceChildren(empty ? h('p', null, empty, ' ', btn('Add a stage', () => { $('tab-stages').click(); if (WIDE.matches) editStage(null); }, 'plain')) : h('p', null, 'Tap a square to see that week or add to it.'));
      return;
    }
    const [a, b] = D.weekRange(state.dob, index), stage = model.fill[index], date = D.fromDay(a);
    const found = [model.under[index] && model.under[index].label, stage && stage.label, ...(model.marks.get(index) || []).map(k => k.text + (k.date && !k.date.d ? ` (some time in ${D.format(k.date)})` : ''))].filter(Boolean);
    $('week').replaceChildren(...[
      h('strong', null, `Age ${Math.floor(index / 52)}, week ${index % 52 + 1}`),
      h('p', null, D.formatRange(a, b) + (index === model.current ? ' (this week)' : '')),
      found.length && h('p', null, found.join(', ')), empty && h('p', null, empty)
    ].filter(Boolean));
    if (!picked) return;
    actions.replaceChildren(
      btn(index > model.current ? 'Add a plan' : 'Add a milestone', () => editMark(null, { date })),
      btn('Start a stage', () => editStage(null, { start: date })),
      btn('Close', () => { select(-1); grid.focus({ preventScroll: true }); }, 'plain narrow'));
    steps.replaceChildren(nudge(-1, '←', 'Week before'), nudge(1, '→', 'Week after'), nudge(-52, '↑', 'Year before', 'narrow'), nudge(52, '↓', 'Year after', 'narrow'));
  }
  function select(index) { selected = index; latest = -1; draw(); renderReadout(); reveal(); }
  const BELOW_MESSAGE = 110;
  const glide = () => STILL.matches ? 'auto' : 'smooth';
  // On a phone the chosen week and the menu cover the bottom of the grid, so this scrolls the chosen row clear of them.
  // `clear` is how much to leave at the top. More than the usual 16 also puts the row in the middle if it has to move.
  function reveal(clear = 16) {
    if (WIDE.matches || selected < 0) return;
    const r = grid.getBoundingClientRect(), k = r.height / grid.height, size = layout.cell * k;
    const y = r.top + G.rowY(layout, Math.floor(selected / 52)) * k;
    const low = Math.max(80, menu.getBoundingClientRect().top - $('readout').offsetHeight);
    // The bar is hidden while a panel is across the middle of the screen, so choosing a week then always moves.
    if (!atPanel && y >= clear && y + size + 16 <= low) return;
    scrollBy({ top: atPanel || clear > 16 ? y - low / 2 : y < 16 ? y - 16 : y + size + 16 - low, behavior: glide() });
  }
  // On a phone, points to what was just added or changed: straight away on the grid, or when they next go back to it.
  function pointTo(day) {
    if (WIDE.matches) return;
    const index = D.weekIndex(state.dob, Math.max(day, D.birthday(state.dob, 0)));
    if (atPanel) latest = index; else { select(index); reveal(BELOW_MESSAGE); }
  }
  function indexAt(ev) {
    const r = grid.getBoundingClientRect(), k = grid.width / r.width;
    if (!layout) return -1;
    const x = (ev.clientX - r.left) * k, y = (ev.clientY - r.top) * k;
    // Zooming in is how people aim, so the pull towards marked squares shrinks with it.
    return TOUCH.matches ? G.near(layout, x, y, model, 10 * k / (window.visualViewport ? visualViewport.scale : 1)) : G.hit(layout, x, y, state.years);
  }
  grid.addEventListener('click', ev => { if (!step) select(indexAt(ev)); });
  grid.addEventListener('pointermove', ev => { if (!step && ev.pointerType === 'mouse' && selected < 0) renderReadout(indexAt(ev)); });
  grid.addEventListener('pointerleave', () => renderReadout());
  grid.addEventListener('keydown', ev => {
    if (step) return;
    if (ev.key === 'Escape') return select(-1);
    if (ev.key === 'Enter' && selected >= 0) {
      ev.preventDefault(); // or the same key press submits the dialog it opens
      return $('week-actions').querySelector('button').click();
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
    const form = h('form', { novalidate: true, onsubmit(ev) { ev.preventDefault(); if (check(form, error, onsubmit)) dialog.close(); } },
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
  const needsName = input => fault(input, 'Give it a name.');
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
      if (b.value && D.resolve(b.value, 'end') < D.resolve(a.value, 'start')) return fault(end.first, 'The end is before the start.');
      const off = offGrid(D.resolve(a.value, 'start'), b.value ? D.resolve(b.value, 'end') : Infinity); if (off) return fault(start.first, off);
      const stage = { id: item ? item.id : S.newId(), layer: layer.value, label, colour: Number(swatches.querySelector(':checked').value), start: a.value, end: b.value };
      state.layer = stage.layer;
      upsert(state.stages, stage);
      const clash = G.overlapping(G.buildModel(state, now), stage.id)[0];
      commit(!clash ? added(item, label) : state.split === false ? `“${label}” overlaps “${clash}”, so whichever started later shows on top.` : `“${label}” overlaps “${clash}”, so they share those squares.`);
      pointTo(D.resolve(stage.start, 'start'));
    }, { focus: !from.label ? name : !from.start && start.first });
  }
  // A dated goal is also a milestone with the same id, so its name has to match in both lists.
  function setMark(id, label, date) {
    upsert(state.marks, { id, label, date });
    const goal = state.goals.find(g => g.id === id);
    if (goal) goal.label = label;
  }
  function editGoal(item) {
    const mark = item && state.marks.find(m => m.id === item.id), name = textInput(item && item.label), when = dateFields(mark && mark.date);
    open(item ? 'Edit what matters' : 'What matters to you?', [
      field('Name', name), group('When (optional)', when.el), h('p', { class: 'small hint' }, 'Just a year is fine. Anything with a date shows on your grid too.')
    ], item ? 'Save changes' : 'Add to my list', () => {
      const label = name.value.trim(), id = item ? item.id : S.newId();
      if (!label) return needsName(name);
      if (state.goals.length >= S.MOST_GOALS && !state.goals.some(g => g.id === id)) return 'Five is the most. Take one off to add another.';
      const d = when.empty() ? { value: null } : when.read(); if (d.error) return d.error;
      const day = d.value && G.markDay(d.value, state.dob), off = d.value && offGrid(day); if (off) return fault(when.first, off);
      upsert(state.goals, { ...item, id, label });
      if (d.value) setMark(id, label, d.value); else state.marks = state.marks.filter(m => m.id !== id);
      commit(added(item, label));
      if (d.value) pointTo(day);
    }, { focus: !item && name, extra: item && btn('Take off my list', () => { dialog.close(); remove('goals', item); }, 'plain') });
  }
  function editMark(item, seed = {}) {
    const from = item || { label: '', ...seed }, name = textInput(from.label), when = dateFields(from.date);
    open(item ? 'Edit milestone' : 'Add a milestone', [
      field('Name', name), group('When', when.el), h('p', { class: 'small hint' }, 'The year is enough. Future dates show as plans.')
    ], item ? 'Save changes' : 'Add milestone', () => {
      const label = name.value.trim();
      if (!label) return needsName(name);
      const d = when.read(); if (d.error) return d.error;
      const day = G.markDay(d.value, state.dob), off = offGrid(day); if (off) return fault(when.first, off);
      setMark(item ? item.id : S.newId(), label, d.value);
      commit(added(item, label));
      pointTo(day);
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
      field('What', name), field('Times a year', per), h('label', { class: 'check field' }, shared, h('span', null, 'This is time with someone else')), person,
      !item && from.until < 30 && h('p', { class: 'small hint' }, 'Got more than one child? Add a count for each, with their name in it.')
    ], item ? 'Save changes' : 'Add count', () => {
      const label = name.value.trim(), n = Number(per.value.replace(',', '.'));
      if (!label) return needsName(name);
      if (!(n > 0 && n <= 1000)) return fault(per, 'Times a year needs to be a number up to 1,000.');
      // Keeps an exact rate, such as one election every three years, when the rounded number wasn't touched.
      const t = { id: item ? item.id : S.newId(), label, perYear: Math.abs(n - from.perYear) < 0.006 ? from.perYear : n };
      if (shared.checked) {
        const y = D.fromDay(now).y, age = y - Number(born.value);
        if (!/^\d{4}$/.test(born.value.trim()) || age < 0 || age > 115) return fault(born, 'Enter the year they were born.');
        if (!(Number(until.value) > age && Number(until.value) <= 120)) return fault(until, `They turn ${age} this year, so choose an older age.`);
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
      const r = dob.read(); if (r.error) return r.error;
      const wrong = S.dobProblem(r.value); if (wrong) return fault(dob.first, wrong);
      const least = S.minYears(r.value);
      if (Number(years.value) < least) return fault(years, `Choose at least ${least} years, so today fits on the grid.`);
      const moved = S.changeDob(state, r.value);
      Object.assign(state, { years: Number(years.value), name: name.value.trim() });
      selected = latest = -1; commit(moved ? 'Saved. Dates worked out from your birth date moved with it.' : 'Saved');
    });
  }
  function remove(key, item) {
    const i = state[key].findIndex(x => x.id === item.id);
    if (i < 0) return; // already removed in another tab
    state[key].splice(i, 1); latest = -1;
    // Something with a date can be on the list and the grid. Removing it from one leaves it on the other.
    const [other, left] = { goals: ['marks', 'is off your list. It’s still on your grid.'], marks: ['goals', 'is off your grid. It’s still on your list.'] }[key] || [];
    commit(other && state[other].some(x => x.id === item.id) ? `${item.label} ${left}` : `${item.label} removed`, () => { state[key].splice(i, 0, item); commit(); panel.focus({ preventScroll: true }); });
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

  function goalList() {
    const full = state.goals.length >= S.MOST_GOALS, plans = state.marks.filter(m => G.markDay(m.date, state.dob) > now && !state.goals.some(g => g.id === m.id));
    const change = (msg, id) => { commit(msg); ($(id) || panel).focus({ preventScroll: true }); };
    return [
      h('h2', null, 'What matters most'), h('p', null, 'Up to five things you really want to do, most important first.'),
      state.goals.length > 0 && h('ol', { class: 'items goals' }, state.goals.map((g, i) => h('li', { class: g.done && 'done' },
        h('label', { class: 'tick' }, h('input', { type: 'checkbox', id: 'done-' + g.id, checked: !!g.done, 'aria-label': `${g.label}, done`, onchange(ev) {
          if (ev.target.checked) g.done = true; else delete g.done;
          change('', 'done-' + g.id);
        } })),
        h('div', { class: 'what' }, h('strong', null, `${i + 1}. ${g.label}`), h('span', null, model.goals[i].detail)),
        i > 0 && h('button', { type: 'button', class: 'up', id: 'up-' + g.id, 'aria-label': `Move ${g.label} up to number ${i}`, title: 'Move up', onclick() {
          state.goals.splice(i - 1, 2, g, state.goals[i - 1]);
          change('', (i > 1 ? 'up-' : 'edit-') + g.id);
        } }, '↑'),
        h('button', { type: 'button', class: 'plain', id: 'edit-' + g.id, 'aria-label': 'Edit ' + g.label, onclick: () => editGoal(g) }, 'Edit')))),
      full ? h('p', { class: 'small hint' }, 'Five is the most. To take one off, tap Edit.') : [
        plans.length > 0 && h('h3', null, 'Choose from your plans'),
        plans.length > 0 && chips(plans, m => { state.goals.push({ id: m.id, label: m.label }); change(`${m.label} is on your list`, 'done-' + m.id); }),
        own(plans.length ? 'Add something else' : 'Add to my list', () => editGoal(null))
      ]
    ].flat();
  }

  const panels = {
    stages() {
      const layer = P.LAYERS.find(l => l.id === state.layer), mine = state.stages.filter(s => s.layer === layer.id);
      return [
        h('h2', null, `${layer.name} stages`), h('p', null, 'Things that overlap, like a job and a home, can go in different layers or share squares in the same one.'),
        layerPicker(),
        model.stages.length > 0 && h('ul', { class: 'items' }, model.stages.map(m => {
          const s = mine.find(x => x.id === m.id), from = D.format(s.start);
          const span = s.end ? `${from} to ${D.format(s.end)}` : m.a > now ? `${from} onwards` : `${from} to now`;
          return row(s, 'stages', editStage, `${span}, ${plural(m.weeks, 'week')}`, h('span', { class: 'swatch', style: `background:${m.colour}` }));
        })),
        model.overlap && h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'split', checked: state.split !== false, onchange(ev) {
          if (ev.target.checked) delete state.split; else state.split = false;
          commit(); $('split').focus({ preventScroll: true });
        } }), h('span', null, 'Split squares where stages overlap')),
        h('h3', null, 'Add from the list'),
        chips(layer.id === 'life' ? unused(layer.presets, mine) : layer.presets, p => editStage(null, { label: p.label, ...(p.guess && p.guess(state.dob)) })),
        own('Enter your own stage', () => editStage(null))
      ];
    },
    marks() {
      const when = m => G.markDay(m.date, state.dob), sorted = state.marks.slice().sort((a, b) => when(a) - when(b));
      const pick = p => editMark(null, { label: p.label, date: p.guess && p.guess(state.dob, D.fromDay(now)) });
      const done = m => state.goals.some(g => g.id === m.id && g.done);
      return [
        ...goalList(),
        h('h2', { class: 'next' }, 'Milestones and plans'),
        sorted.length > 0 && h('ul', { class: 'items' }, sorted.map(m => row(m, 'marks', editMark, D.format(m.date) + (done(m) ? ', done' : when(m) > now ? ', planned' : '')))),
        h('h3', null, 'Looking back'), chips(P.MILESTONES, pick),
        h('h3', null, 'Looking ahead'), chips(P.PLANS, pick),
        own('Enter your own milestone', () => editMark(null))
      ];
    },
    events() {
      const born = D.birthday(state.dob, 0);
      // `note` is said when it's ticked on a phone, where the grid is off screen.
      const box = (id, on, change, note, ...rest) => h('label', { class: 'check' }, h('input', { type: 'checkbox', id, checked: on, onchange(ev) {
        change(ev.target.checked); commit(ev.target.checked && !WIDE.matches && note); $(id).focus({ preventScroll: true });
      } }), ...rest);
      const flag = (map, key, on) => { if (on) map[key] = true; else delete map[key]; };
      return [
        h('h2', null, 'Events in your lifetime'), h('p', null, 'Turn on a pack, then untick anything you don’t want.'),
        PACKS.map(p => {
          const mine = p.events.filter(e => D.resolve(D.fromIso(e.date)) >= born), ticked = mine.filter(e => !state.hidden[e.id]).length;
          return h('div', { class: 'pack' },
            box('pack-' + p.id, !!state.packs[p.id], on => flag(state.packs, p.id, on), ticked && `${plural(ticked, 'event')} added to your grid`, h('span', null, p.name), h('span', { class: 'when' }, String(mine.length))),
            state.packs[p.id] && h('ul', null, mine.map(e => h('li', null,
              box(e.id, !state.hidden[e.id], on => flag(state.hidden, e.id, !on), '', h('span', { class: 'when' }, e.date.slice(0, 4)), h('span', null, e.label))))));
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
            onchange(ev) { picture.labels = ev.target.checked; refresh('labels'); } }), h('span', null, 'Include names and labels')),
          picture.kind === 'poster' && picture.labels && state.goals.length > 0 && h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'with-goals', checked: picture.goals,
            onchange(ev) { picture.goals = ev.target.checked; refresh('with-goals'); } }), h('span', null, 'Include the What matters most list at the bottom'))),
        preview, h('div', { class: 'actions' }, pictureButtons()),
        h('h3', null, 'Backup'),
        h('p', null, 'Your grid lives in this browser only. Safari can clear it if you don’t visit for a week. A backup file keeps it safe, and moves it to another device.'),
        h('div', { class: 'actions' }, btn('Save backup', saveBackup), btn('Load backup', () => $('file').click())),
        h('h3', null, 'Start again'), h('div', { class: 'actions' }, btn('Reset everything', reset)),
        credit()
      ];
    }
  };
  function renderPanel() {
    for (const b of menu.querySelectorAll('[role=tab]')) {
      const on = b.id === 'tab-' + tab;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', 'tab-' + tab);
    panel.replaceChildren(...panels[tab]().flat().filter(Boolean));
  }
  const tabs = menu.querySelector('[role=tablist]');
  tabs.addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    tab = b.id.slice(4); renderPanel(); rail.scrollTop = 0;
    if (!WIDE.matches) panel.scrollIntoView({ behavior: glide() });
  });
  $('to-grid').addEventListener('click', () => {
    if (latest >= 0) select(latest);
    if (selected >= 0) reveal(BELOW_MESSAGE); else scrollTo({ top: 0, behavior: glide() });
  });
  // Underlines Grid or the open panel, whichever is across the middle of a phone screen.
  new IntersectionObserver(seen => {
    atPanel = seen.at(-1).isIntersecting;
    menu.classList.toggle('on-grid', !atPanel); $('readout').classList.toggle('away', atPanel);
  }, { rootMargin: '-50% 0px' }).observe(panel);
  tabs.addEventListener('keydown', ev => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (!by) return;
    const all = [...tabs.children], next = all[(all.indexOf(document.activeElement) + by + all.length) % all.length];
    next.click(); next.focus({ preventScroll: true });
  });

  // ---- Files ----
  const drawPicture = width => (picture.kind === 'poster' ? G.drawPoster : G.drawShare)(model, { priv: !picture.labels, goals: picture.goals, width });
  const fileName = (what, type) => `life-by-the-week-${what}-${D.toIso(now)}.${type}`;
  const canSend = files => TOUCH.matches && !!navigator.canShare && navigator.canShare({ files });
  // `send` opens the phone's share sheet where there is one. Otherwise it's a download.
  async function deliver(blob, name, send) {
    const files = [new File([blob], name, { type: blob.type })];
    if (send && canSend(files)) {
      // InvalidStateError is a second tap while the sheet is already open.
      try { await navigator.share({ files }); return; } catch (err) { if (err.name === 'AbortError' || err.name === 'InvalidStateError') return; }
    }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(TOUCH.matches ? `Look in your downloads for ${name}` : `Saved ${name}`);
  }
  // An iPhone's share sheet is the only way into its photos. Android's may not offer to save, so there it gets a button of its own.
  function pictureButtons() {
    if (!canSend([new File(['x'], 'x.png', { type: 'image/png' })])) return btn('Save PNG', () => savePicture(), 'solid');
    if (APPLE) return btn('Save or send picture', () => savePicture(true), 'solid');
    return [btn('Save picture', () => savePicture(), 'solid'), btn('Send to someone', () => savePicture(true))];
  }
  function savePicture(send) {
    // canvas.toBlob waits for idle time, over a second for a poster. By then a phone may refuse to open its share sheet.
    const data = atob(drawPicture().toDataURL('image/png').split(',')[1] || '');
    if (!data) return toast('The picture was too big for this browser. Try the sharing image.');
    deliver(new Blob([Uint8Array.from(data, c => c.charCodeAt(0))], { type: 'image/png' }), fileName(picture.kind, 'png'), send);
  }
  const saveBackup = () => deliver(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }), fileName('backup', 'json'), APPLE);
  $('file').addEventListener('change', async ev => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    let next = null;
    try { if (file.size < 2e6) next = S.clean(JSON.parse(await file.text())); } catch { /* not JSON, so next stays null */ }
    if (!next) return toast('That isn’t a Life by the Week backup.');
    open('Load this backup?', h('p', { class: 'field' }, `It has ${plural(next.stages.length, 'stage')} and ${plural(next.marks.length, 'milestone')}${next.goals.length ? `, with ${plural(next.goals.length, 'thing')} on the What matters most list` : ''}. It replaces what’s here now.`),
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
  new ResizeObserver(() => {
    if (grid.clientWidth === lastWidth) return;
    lastWidth = grid.clientWidth;
    holdPanel(() => { draw(); makeRoom(); });
    if (!atPanel) reveal();
  }).observe(grid);
  WIDE.addEventListener('change', draw);
  // A tab left open overnight, or changed in another tab, catches up when it's looked at again.
  const reread = () => { state = S.load(); selected = latest = -1; step = -1; render(); };
  addEventListener('storage', ev => {
    if (ev.key !== null && ev.key !== S.KEY) return;
    const { goals, dob } = state;
    reread();
    // A tab still running the version before goals saves without them, so put them back.
    if (goals.length && state.dob && D.birthday(state.dob, 0) === D.birthday(dob, 0) && !('goals' in JSON.parse(stored()))) {
      state.goals = goals; state = S.clean(state); commit();
    }
  });
  // The Back button can bring this page back whole. Rereading then would lose half-typed answers, so only do it if the saved copy has changed.
  const stored = () => { try { return localStorage.getItem(S.KEY); } catch { return null; } };
  let left;
  addEventListener('pagehide', () => { left = stored(); });
  addEventListener('pageshow', ev => { if (ev.persisted && stored() !== left) reread(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && D.today() !== now) render(); });
  render();
  // Canvas text doesn't wait for web fonts, so draw again once they arrive.
  Promise.all(['400 20px "Barlow Condensed"', '700 20px "Barlow Condensed"'].map(f => document.fonts.load(f))).then(render, () => {});
})();
