// Small helpers for building the page. Nothing here knows about the app's data.
(function (root) {
  const D = root.LBW.dates;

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
  const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control);
  const group = (label, el) => h('fieldset', { class: 'field' }, h('legend', null, label), el);
  const textInput = (value, maxlength = 60) => h('input', { maxlength: String(maxlength), autocomplete: 'off', value: value || '' });
  const numberInput = (value, maxlength = 4) => h('input', { inputmode: 'numeric', autocomplete: 'off', maxlength: String(maxlength), value: value == null ? '' : String(value) });
  // Marks the box that needs fixing, moves to it, and passes the message on.
  const fault = (input, msg) => { input.setAttribute('aria-invalid', 'true'); input.focus(); return msg; };
  // Runs a form's checks and says whether it passed. A message goes right under the box it's about, so a phone keyboard doesn't hide it.
  function check(form, error, test) {
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    const msg = test() || '', box = msg && form.querySelector('[aria-invalid]'), spot = box && box.closest('.option, .field');
    if (spot) spot.after(error); else form.querySelector('.actions').before(error);
    error.textContent = msg; error.hidden = !msg;
    return !msg;
  }

  const credit = () => h('p', { class: 'small credit' }, 'Based on ', h('a', { href: 'https://waitbutwhy.com/2014/05/life-weeks.html', target: '_blank', rel: 'noopener' }, 'Your Life in Weeks'), ' by Tim Urban of Wait But Why.');

  let timer;
  function toast(msg, undo) {
    const box = document.getElementById('toast');
    const hide = () => box.classList.remove('on');
    box.replaceChildren(h('span', null, msg), ...(undo ? [btn('Undo', () => { hide(); undo(); })] : []));
    // As a popover it can show over an open dialog. Older browsers skip this and still show it over the page.
    if (box.showPopover) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); }
    box.classList.add('on');
    clearTimeout(timer);
    timer = setTimeout(hide, undo ? 8000 : 3000 + msg.length * 40);
  }

  // Day, month and year boxes. Only the year is needed, unless `whole` asks for the full date.
  function dateFields(value, whole) {
    const v = value || {};
    const d = numberInput(v.d, 2), y = numberInput(v.y);
    const m = h('select', null, h('option', { value: '' }, whole ? 'Month' : 'Any'),
      D.MONTHS.map((name, i) => h('option', { value: String(i + 1) }, name)));
    m.value = v.m ? String(v.m) : '';
    if (whole) [[d, 'bday-day'], [m, 'bday-month'], [y, 'bday-year']].forEach(([el, hint]) => el.setAttribute('autocomplete', hint));
    const bad = (input, error) => ({ error: fault(input, error) });
    return {
      el: h('div', { class: 'date' }, h('label', null, 'Day', d), h('label', null, 'Month', m), h('label', null, 'Year', y)),
      first: whole ? d : y,
      empty: () => !d.value.trim() && !m.value && !y.value.trim(),
      // Returns { value } or { error }, a message saying what to fix.
      read() {
        for (const f of [d, m, y]) f.removeAttribute('aria-invalid');
        const day = d.value.trim(), year = y.value.trim();
        if (whole && !day) return bad(d, 'Enter the day.');
        if (whole && !m.value) return bad(m, 'Choose the month.');
        if (!/^\d{4}$/.test(year)) return bad(y, 'Enter the year as four digits.');
        if (day && !m.value) return bad(m, 'Choose the month, or leave the day empty.');
        const p = { y: Number(year) };
        if (m.value) p.m = Number(m.value);
        if (day) p.d = Number(day);
        if (!D.isValid(p)) return p.d != null ? bad(d, 'That day isn’t in the calendar.') : bad(y, 'Check the year.');
        return { value: p };
      }
    };
  }

  root.LBW.ui = { h, btn, field, group, textInput, numberInput, fault, check, credit, toast, dateFields };
})(globalThis);
