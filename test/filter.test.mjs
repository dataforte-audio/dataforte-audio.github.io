/**
 * End-to-end check of the index page's filter and search.
 *
 * This exists because the failure mode is invisible: the filter sets the
 * `hidden` attribute, and any author rule that gives the card a `display`
 * silently wins over the user-agent `[hidden] { display: none }` — the page
 * looks fine and the buttons do nothing. Unit tests of the sorting helpers
 * cannot catch that, so this drives the built site in a real browser.
 *
 *   npm run test:ui        (expects dist/ to exist; builds nothing)
 *
 * No dependencies: a static server from node:http, and Chrome's DevTools
 * protocol over Node's global WebSocket.
 */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = join(ROOT, 'dist');
const CHROME = process.env.CHROME ?? 'google-chrome';

if (!existsSync(DIST)) {
  console.error('dist/ is missing — run `npm run build` first');
  process.exit(2);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8'
};

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- static server for dist/ ---------- */

const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  let file = join(DIST, normalize(url).replace(/^(\.\.[/\\])+/, ''));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});

const sitePort = await freePort();
await new Promise((resolve) => server.listen(sitePort, '127.0.0.1', resolve));

/* ---------- headless browser ---------- */

const cdpPort = await freePort();
const profile = mkdtempSync(join(tmpdir(), 'site-test-'));
const browser = spawn(
  CHROME,
  [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profile}`,
    'about:blank'
  ],
  { stdio: 'ignore' }
);

let failed = false;
const cleanup = () => {
  browser.kill('SIGKILL');
  server.close();
  rmSync(profile, { recursive: true, force: true });
};
process.on('exit', cleanup);

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch {}
    await sleep(250);
  }
  throw new Error('the browser did not expose a devtools target');
}

const page = await target();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  const resolve = pending.get(msg.id);
  if (resolve) {
    pending.delete(msg.id);
    resolve(msg.result);
  }
});

const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });

const evaluate = async (expression) => {
  const { result } = await send('Runtime.evaluate', { expression, returnByValue: true });
  return result?.value;
};

await send('Page.enable');
await send('Page.navigate', { url: `http://127.0.0.1:${sitePort}/` });
await sleep(1500);

/* ---------- assertions ---------- */

const visible = `[...document.querySelectorAll('#plugin-grid > li')]
  .filter((el) => getComputedStyle(el).display !== 'none').length`;

const names = await evaluate(
  `[...document.querySelectorAll('#plugin-grid .card-title')].map((h) => h.textContent.trim())`
);

const results = [];
const check = (name, actual, expected) => {
  const ok = actual === expected;
  results.push({ name, actual, expected, ok });
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${actual}${ok ? '' : ` (expected ${expected})`}`);
};

check('total cards', await evaluate(visible), names.length);

const sorted = [...names].sort((a, b) =>
  a.localeCompare(b, 'en', { sensitivity: 'base' })
);
check('alphabetical order', JSON.stringify(names), JSON.stringify(sorted));

await evaluate(`document.querySelector('#filters .chip[data-category="delay"]').click()`);
await sleep(150);
check('category filter (Delay)', await evaluate(visible), 1);

await evaluate(`document.querySelector('#filters .chip[data-category="*"]').click()`);
await evaluate(`(() => {
  const input = document.getElementById('plugin-search');
  input.value = 'coral';
  input.dispatchEvent(new Event('input', { bubbles: true }));
})()`);
await sleep(150);
check('name search (coral)', await evaluate(visible), 1);

await evaluate(`(() => {
  const input = document.getElementById('plugin-search');
  input.value = 'zzzz';
  input.dispatchEvent(new Event('input', { bubbles: true }));
})()`);
await sleep(150);
check('no-match shows the empty state', await evaluate(`!document.getElementById('no-results').hidden`), true);

failed = results.some((r) => !r.ok);
ws.close();
cleanup();
process.exit(failed ? 1 : 0);
