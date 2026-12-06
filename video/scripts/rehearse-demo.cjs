// Rehearsal of the presentation's interactive demo step (PR 53 follow-up review, F11).
// Needs the app on 5173 (`cd app && npm run dev`) and the built presenter on 4199
// (`npm run present:build && npx vite preview presenter --port 4199`). Since #21.17 the step after the
// Test section opens the live hero slide first, then the interactive demo. Run: node scripts/rehearse-demo.cjs <screenshot-dir>
const { chromium } = require('playwright');
const crypto = require('crypto');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  for (let i = 0; i < 60; i++) { try { await p.goto('http://localhost:4199/'); const r = await fetch('http://localhost:5173/'); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  await p.waitForTimeout(1500);
  const step = async () => (await p.locator('body').innerText()).match(/(Ready|step \d+ of \d+|Interactive demo · recorded local-fork evidence)/i)?.[0]?.toLowerCase();
  const shot = async () => crypto.createHash('md5').update(await p.screenshot({ clip: { x: 0, y: 0, width: 1600, height: 500 } })).digest('hex');
  const live = async () => (await p.locator('iframe[title="Bursar app"]').count()) > 0;
  const results = [];
  const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
  const waitIdle = async () => { await p.waitForTimeout(400); let a = await shot(); for (let i = 0; i < 60; i++) { await p.waitForTimeout(400); const c = await shot(); if (c === a) return; a = c; } };

  // A. L pressed during an animation
  await p.keyboard.press('ArrowRight'); await waitIdle();
  await p.keyboard.press('ArrowRight'); await waitIdle();
  const before = await step();
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(250); // step 3 animating
  await p.keyboard.press('l'); await p.waitForTimeout(300);
  check('A1 L during animation opens the demo', await live());
  await p.waitForTimeout(2500);
  await p.click('text=Back to slides'); await p.waitForTimeout(300);
  const h1 = await shot(); await p.waitForTimeout(1500); const h2 = await shot();
  check('A2 player stayed paused behind the demo', h1 === h2);
  check('A3 resumes at the start of the interrupted step', (await step()) === before, `(${before} -> ${await step()})`);
  await p.keyboard.press('ArrowRight'); await waitIdle();
  const afterReplay = await step();
  check('A4 next click replays the interrupted step', afterReplay !== before, `(${afterReplay})`);
  // toggle L several times while idle: no skipping
  for (let i = 0; i < 4; i++) { await p.keyboard.press('l'); await p.waitForTimeout(200); }
  check('A5 repeated L toggles keep the position', !(await live()) && (await step()) === afterReplay, `(${await step()})`);

  // B. walk to the demo step by clicking through
  let opened = false, presses = 0;
  for (; presses < 160; presses++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150); if (await live()) { opened = true; break; } }
  // the second press may have opened it; make sure we are on the demo
  check('B1 the demo step opens after the Test section', opened, `(${await step()})`);
  const heading = await p.locator('b', { hasText: 'Interactive demo — recorded local-fork evidence' }).count();
  check('B2 visible heading names recorded local-fork evidence', heading === 1);
  const f = p.frameLocator('iframe[title="Bursar app"]');
  await console.log('B at', await step()); await f.getByText('Demo Safe as configured').click({ timeout: 8000 }); await p.waitForTimeout(800);
  await f.getByText('Record', { exact: true }).first().click(); await p.waitForTimeout(300);
  await f.locator('body').press('ArrowRight'); await f.locator('body').press('l'); await p.waitForTimeout(500);
  check('B3 keys typed inside the app do not move the deck', await live());
  await f.getByText(/Modified: periodic refill/).click(); await p.waitForTimeout(800);
  const unknownShown = (await f.locator('body').innerText()).includes('unknown');
  check('B4 app interaction works (periodic refill shows unknown)', unknownShown);
  await p.click('text=Back to slides'); await p.waitForTimeout(500);
  const atReturn = await step(); const r1 = await shot(); await p.waitForTimeout(1200);
  check('B5 back to slides, paused, at the Test end', !(await live()) && r1 === (await shot()), `(${atReturn})`);
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
  check('B6 next click continues to Understand, not the demo again', !(await live()) && /4\. Understand/i.test(await p.locator('body').innerText()));
  await waitIdle();
  await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(400);
  check('B7a ← returns to the end of Test', !(await live()) && (await step()) === atReturn, `(${await step()})`);
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);
  check('B7b → from there opens the live hero slide again (#21.17)', (await p.locator('[data-testid=hero-slide]').count()) === 1);
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);
  check('B7c → then opens the demo again', await live());
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);
  check('B8 and → leaves it again', !(await live()));
  await p.screenshot({ path: process.argv[2] + '/rehearse-end.png' });
  console.log(results.join('\n'));
  await b.close();
})();
