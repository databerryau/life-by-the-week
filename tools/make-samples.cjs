// node tools/make-samples.cjs [2026-12-31]
// Draws the made-up lives in tools/samples.html and saves them in samples/. Needs Edge or Chrome.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const browser = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'
].find(p => p && fs.existsSync(p));
if (!browser) { console.error('Set BROWSER_PATH to Edge or Chrome.'); process.exit(1); }

const page = pathToFileURL(path.join(__dirname, 'samples.html')).href + (process.argv[2] ? '?date=' + process.argv[2] : '');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lbw-samples-'));
const run = spawnSync(browser, ['--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--virtual-time-budget=15000',
  '--user-data-dir=' + profile, '--dump-dom', page], { encoding: 'utf8', maxBuffer: 2 ** 28, timeout: 60000 });
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser can hold its own temp folder for a moment */ }

const out = path.join(__dirname, '..', 'samples');
fs.mkdirSync(out, { recursive: true });
let n = 0;
for (const [, name, data] of (run.stdout || '').matchAll(/<img id="([a-z-]+)"[^>]*? src="data:image\/png;base64,([^"]+)"/g)) {
  const bytes = Buffer.from(data, 'base64');
  fs.writeFileSync(path.join(out, name + '.png'), bytes); n++;
  console.log(`${name}.png  ${bytes.readUInt32BE(16)} x ${bytes.readUInt32BE(20)}  ${Math.round(bytes.length / 1024)} KB`);
}
if (n !== 9) { console.error(`Expected 9 pictures, got ${n}.`); process.exit(1); }
