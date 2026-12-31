// Date maths. Days are whole numbers since 1970 in UTC, so daylight saving never shifts a week.
(function (root) {
  const DAY = 86400000;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  const toDay = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY);
  const fromDay = n => {
    const t = new Date(n * DAY);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  };
  const today = () => {
    const t = new Date();
    return toDay(t.getFullYear(), t.getMonth() + 1, t.getDate());
  };
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  // People rarely remember exact days, so a date is {y, m, d} where m and d can be missing.
  function isValid(p) {
    if (!p || !Number.isInteger(p.y) || p.y < 1880 || p.y > 2200) return false;
    if (p.m == null) return p.d == null;
    if (!Number.isInteger(p.m) || p.m < 1 || p.m > 12) return false;
    return p.d == null || (Number.isInteger(p.d) && p.d >= 1 && p.d <= daysInMonth(p.y, p.m));
  }
  function resolve(p, role) {
    if (role === 'end') {
      const m = p.m || 12;
      return toDay(p.y, m, p.d || daysInMonth(p.y, m));
    }
    if (role === 'mark') return p.m ? toDay(p.y, p.m, p.d || 15) : toDay(p.y, 7, 1);
    return toDay(p.y, p.m || 1, p.d || 1);
  }
  const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; };
  const toIso = n => {
    const p = fromDay(n);
    return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  };

  // A 29 February birthday falls on 1 March in ordinary years.
  const birthday = (dob, age) => toDay(dob.y + age, dob.m, dob.d);

  // Each row starts on a birthday and has 52 squares. The last one takes the spare day or two.
  function weekIndex(dob, day) {
    let row = fromDay(day).y - dob.y;
    if (day < birthday(dob, row)) row--;
    const col = Math.min(51, Math.floor((day - birthday(dob, row)) / 7));
    return row * 52 + col;
  }
  function weekRange(dob, index) {
    const row = Math.floor(index / 52), col = index % 52;
    const start = birthday(dob, row) + col * 7;
    return [start, col === 51 ? birthday(dob, row + 1) - 1 : start + 6];
  }

  const format = p => [p.d, p.m && MONTHS[p.m - 1], p.y].filter(Boolean).join(' ');
  const formatDay = n => format(fromDay(n));
  function formatRange(a, b) {
    const p = fromDay(a), q = fromDay(b);
    if (p.y !== q.y) return `${format(p)} to ${format(q)}`;
    if (p.m !== q.m) return `${p.d} ${MONTHS[p.m - 1]} to ${format(q)}`;
    return `${p.d} to ${format(q)}`;
  }

  root.LBW = root.LBW || {};
  root.LBW.dates = { MONTHS, toDay, fromDay, today, daysInMonth, isValid, resolve, fromIso, toIso,
    birthday, weekIndex, weekRange, format, formatDay, formatRange };
  if (typeof module !== 'undefined') module.exports = root.LBW.dates;
})(typeof globalThis !== 'undefined' ? globalThis : this);
