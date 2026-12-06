const { chromium } = require('playwright');
const B='http://127.0.0.1:5179/';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const box = async loc => loc.evaluate(e => { const r=e.getBoundingClientRect(); return {x:r.left, y:r.top+scrollY, w:r.width, b:r.bottom+scrollY}; });
  const col = async () => box(p.locator('.page').first());
  // tight region: content column (pad 24) from y0 to y1; padded to 16:9 later
  const shot = async (name, y0, y1) => { const c = await col(); await p.screenshot({ path: `shots/raw-${name}.png`, fullPage: true, clip: { x: c.x, y: Math.round(y0), width: c.w, height: Math.round(y1 - y0) } }); };
  await p.goto(B); await p.waitForTimeout(1500);
  await p.waitForFunction(() => /simulates it first/i.test(document.querySelector('.h3-stage')?.textContent||''), null, { timeout: 30000 }).catch(()=>{});
  await p.waitForTimeout(1500);
  await p.locator('.h3-stage').first().screenshot({ path: 'shots/raw-01-hero-animation.png' });
  const ev = await box(p.getByText('Recorded execution evidence', { exact: true }));
  const foot = await box(p.getByText('Know what the evidence supports', { exact: false }));
  const pan = await box(p.getByText('Recorded execution evidence', { exact: true }).locator('xpath=..')); await shot('07-agent-evidence', pan.y - 12, foot.b + 24);
  await p.goto(B + '#/inspect'); await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Load example' }).click(); await p.waitForTimeout(600);
  await shot('02-three-findings', (await box(p.getByTestId('recorded-banner'))).y - 20, (await box(p.getByTestId('card-overall'))).b + 20);
  const ctl = await box(p.getByTestId('controls'));
  const hd = await box(p.getByText('What the agent tried', { exact: true })); await shot('03-execution-controls', hd.y - 16, ctl.b + 16);
  const over = p.getByTestId('control-over-allowance');
  await over.getByText('Record').click(); await p.waitForTimeout(300);
  const o = await box(over);
  await shot('04-decoded-rejection', o.y - 1, o.y - 1 + 560);
  for (const [ex, id, name] of [['example-revocation','revocation','05-revocation'],['example-drift','drift','06-permission-drift']]) {
    await p.goto(B + '#/inspect'); await p.waitForTimeout(600);
    await p.getByTestId(ex).click(); await p.waitForTimeout(600);
    const s = await box(p.getByTestId(id));
    await shot(name, s.y - 20, s.b + 16);
  }
  await b.close();
})();
