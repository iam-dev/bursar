// #21.17: the presenter's live hero slide, checked with the network cut off. Serves the built
// presenter (out/presenter) on loopback and aborts every request to any other host, so it also
// shows the presentation runs offline. Run: npm run present:build && node scripts/check-hero-slide.cjs
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../out/presenter');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file)) return res.writeHead(404).end();
  const data = fs.readFileSync(file);
  const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
  const type = types[path.extname(file)] || 'application/octet-stream';
  if (range) {
    const start = Number(range[1]), end = range[2] ? Number(range[2]) : data.length - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    return res.end(data.subarray(start, end + 1));
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'Accept-Ranges': 'bytes' }).end(data);
});
(async () => {
  await new Promise((r) => server.listen(4198, '127.0.0.1', r));
  const base = 'http://127.0.0.1:4198/';
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const results = [];
  const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  const open = async (query) => {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const p = await ctx.newPage();
    const blocked = [], errors = [];
    await ctx.route('**/*', (route) => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : (blocked.push(route.request().url()), route.abort())));
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + query);
    await p.waitForTimeout(1500);
    await p.keyboard.press('h');
    await p.waitForSelector('[data-testid=hero-slide]', { timeout: 10000 });
    return { ctx, p, blocked, errors };
  };
  const state = (p) => p.textContent('[data-testid=hero-slide-state]');

  // Live scene.
  {
    const { ctx, p, blocked, errors } = await open('');
    await p.waitForSelector('[data-testid=hero-slide-live] canvas', { timeout: 15000 });
    await p.waitForTimeout(800);
    const shots = {};
    for (const k of ['1', '2', '3', '4', '5']) {
      await p.keyboard.press(k);
      await p.waitForTimeout(500);
      shots[k] = await p.locator('[data-testid=hero-slide-live]').screenshot({ path: `${process.argv[2] || '/tmp'}/hero-slide-${k}.png` });
      check(`L${k} key ${k} jumps to its state`, (await state(p)).startsWith(`${k} ·`), `(${await state(p)})`);
    }
    const text = await p.locator('[data-testid=hero-slide-live]').innerText();
    check('L6 state 5 shows the result and the disclosure', text.includes('+15.485792 USDC') && text.includes('Recorded local-fork execution'));
    check('L7 the five states look different', new Set(Object.values(shots).map((b) => b.toString('base64'))).size === 5);
    await p.waitForTimeout(700); // label fades (0.25 to 0.3 s) settle; they sit over the canvas
    const a = await p.locator('[data-testid=hero-slide-live] canvas').screenshot();
    await p.waitForTimeout(800);
    check('L8 a jump holds the frame', Buffer.compare(a, await p.locator('[data-testid=hero-slide-live] canvas').screenshot()) === 0);
    await p.keyboard.press('p');
    await p.waitForTimeout(1200);
    check('L9 P plays on from the state', Buffer.compare(a, await p.locator('[data-testid=hero-slide-live] canvas').screenshot()) !== 0);
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(400);
    check('L10 → leaves the slide for the interactive demo', (await p.locator('[data-testid=hero-slide]').count()) === 0 && (await p.locator('iframe[title="Bursar app"]').count()) === 1);
    await p.keyboard.press('ArrowLeft');
    await p.waitForTimeout(400);
    // Opened with H at the first step, so ← returns to the slides (the in-sequence path, hero then demo, is in rehearse-demo.cjs B7).
    check('L11 ← from the demo returns to the slides', (await p.locator('[data-testid=hero-slide]').count()) === 0 && (await p.locator('iframe[title="Bursar app"]').count()) === 0);
    check('L12 no page error', errors.length === 0, errors.join(' | '));
    check('L13 offline: only the demo app iframe tried another host', blocked.every((u) => u.startsWith('http://localhost:5173/')), blocked.join(' '));
    await ctx.close();
  }
  // Context loss keeps the moment and the play state (review P3).
  {
    const { ctx, p, errors } = await open('');
    await p.waitForSelector('[data-testid=hero-slide-live] canvas', { timeout: 15000 });
    await p.keyboard.press('2');
    await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('[data-testid=hero-slide-live] canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await p.waitForFunction(() => document.querySelector('[data-testid=hero-slide-video]')?.readyState >= 1, null, { timeout: 15000 });
    await p.waitForTimeout(500);
    const v = await p.locator('[data-testid=hero-slide-video]').evaluate((el) => [el.currentTime, el.paused]);
    check('C1 a lost context switches to the video at the same moment, still paused', Math.abs(v[0] - 7) < 0.1 && v[1] === true, `(${v})`);
    check('C2 no page error', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // Local video fallback.
  {
    const { ctx, p, blocked, errors } = await open('?offline=1');
    const v = p.locator('[data-testid=hero-slide-video]');
    await p.waitForFunction(() => document.querySelector('[data-testid=hero-slide-video]')?.readyState >= 2, null, { timeout: 15000 });
    const dims = await v.evaluate((el) => [el.videoWidth, el.videoHeight, el.duration]);
    check('V1 the local MP4 plays (1920×1080, 20 s)', dims[0] === 1920 && dims[1] === 1080 && Math.round(dims[2]) === 20, `(${dims})`);
    await p.keyboard.press('2');
    await p.waitForTimeout(400);
    const t = await v.evaluate((el) => [el.currentTime, el.paused]);
    check('V2 key 2 seeks to 7 s and pauses', Math.abs(t[0] - 7) < 0.1 && t[1] === true, `(${t})`);
    await v.screenshot({ path: `${process.argv[2] || '/tmp'}/hero-slide-video-2.png` });
    await p.keyboard.press('p');
    await p.waitForTimeout(700);
    check('V3 P plays it', (await v.evaluate((el) => el.paused)) === false);
    check('V4 no page error', errors.length === 0, errors.join(' | '));
    check('V5 offline: no request left the machine', blocked.length === 0, blocked.join(' '));
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log(results.join('\n'));
  process.exitCode = results.some((r) => r.startsWith('FAIL')) ? 1 : 0;
})();
