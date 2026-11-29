// Screenshots + checks for PLAN.md's verification list. Usage: node e2e/shots.mjs <baseUrl> <outDir>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdir } from 'node:fs/promises';
import { installMocks } from './mocks.mjs';

const base = process.argv[2] ?? 'http://localhost:4173/areareport/';
const out = process.argv[3] ?? './shots';
await mkdir(out, { recursive: true });
const CHIPS = ['Commute', 'Food', 'Daily needs', 'Crime', 'Noise', 'Parking'];
const ADDRS = [['boston', 'Huntington'], ['cambridge', 'Brattle'], ['brookline', 'Harvard St']];
const browser = await chromium.launch();
const problems = [];

async function settle(page) {
  await page.waitForSelector('.badge-load', { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('.badge-load'), null, { timeout: 30000 }).catch(() => problems.push('layers still loading'));
  await page.waitForTimeout(900);
}

async function run(vp, name) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => problems.push(`${name}: pageerror ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${name}: console ${m.text()}`); });
  await installMocks(page);
  await page.goto(base);
  await page.waitForSelector('.intro');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${name}-landing.png` });
  for (const [city, q] of ADDRS) {
    await page.fill('#search', q);
    await page.waitForSelector('.suggest li');
    const t0 = Date.now();
    await page.click('.suggest li');
    if (city === 'boston' && await page.waitForSelector('.modal', { timeout: 3000 }).catch(() => null)) {
      await page.screenshot({ path: `${out}/${name}-prompt.png` });
      await page.fill('#primary-search', 'Kendall');
      await page.waitForSelector('#primary-search-list li');
      await page.click('#primary-search-list li');
    }
    await settle(page);
    console.log(`${name} ${city}: report ready in ${Date.now() - t0} ms`);
    for (const chip of CHIPS) {
      await page.click(`.chip:has-text("${chip}")`);
      await page.waitForTimeout(chip === 'Commute' ? 1200 : 700);
      await page.screenshot({ path: `${out}/${name}-${city}-${chip.toLowerCase().replace(' ', '-')}.png` });
      if (!(await page.$('.legend')) && !(chip === 'Crime' && city === 'brookline')) problems.push(`${name} ${city} ${chip}: no legend`);
    }
    const overall = await page.textContent('.overall-num');
    const note = await page.textContent('.overall-note').catch(() => '');
    console.log(`  overall ${overall} ${note ?? ''}`);
    if (city === 'brookline' && !/Crime/.test(note ?? '')) problems.push('brookline: crime not listed as left out');
  }
  // Panel scrolled to summary, full sheet on phone
  if (vp.width < 900) {
    await page.click('.grab'); await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${name}-sheet-full.png` });
  }
  // Save + compare
  await page.click('.chip:has-text("Food")');
  const saveBtn = await page.$('button:has-text("Save apartment")');
  if (saveBtn) { await saveBtn.click(); await page.fill('input[type=url]', 'https://www.apartments.com/9-harvard-st/abc123/'); await page.click('form button[type=submit]'); }
  await page.fill('#search', 'Huntington'); await page.waitForSelector('.suggest li'); await page.click('.suggest li'); await settle(page);
  if (await page.$('button:has-text("Save apartment")')) { await page.click('button:has-text("Save apartment")'); await page.click('form button[type=submit]'); }
  await page.click('.tabs button:has-text("Saved")');
  await page.screenshot({ path: `${out}/${name}-saved.png` });
  await page.click('button:has-text("Compare")');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${name}-compare.png` });
  await page.click('.compare .btn:has-text("Close")');
  // Share link round trip in a fresh context
  const shareUrl = await page.evaluate(() => new Promise(res => { navigator.clipboard.writeText = t => { res(t); return Promise.resolve(); }; document.querySelector('.panel-head .btn').click(); }));
  const ctx2 = await browser.newContext({ viewport: vp });
  const p2 = await ctx2.newPage(); await installMocks(p2); await p2.goto(shareUrl); await settle(p2);
  const savedCount = await p2.textContent('.tabs .count');
  console.log(`  share link → fresh browser has ${savedCount} saved`);
  if (savedCount !== '2') problems.push(`${name}: share import got ${savedCount} saved, wanted 2`);
  await p2.screenshot({ path: `${out}/${name}-shared.png` });
  await ctx2.close();
  await ctx.close();
}

async function failing(vp, name) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  await installMocks(page, { fail: ['tiledimageservices.arcgis.com', 'noise-grid.json'] });
  await page.goto(base);
  await page.click('.example');
  if (await page.waitForSelector('.modal', { timeout: 3000 }).catch(() => null)) await page.click('.skip');
  await settle(page);
  await page.click('.chip:has-text("Noise")'); await page.waitForTimeout(500);
  const retry = await page.$$('text=Couldn’t load — retry');
  const note = await page.textContent('.overall-note').catch(() => '');
  console.log(`failure mode: ${retry.length} retry buttons; note: ${note}`);
  if (!retry.length) problems.push('failure mode: no retry button');
  if (!/Noise \(couldn’t load\)/.test(note ?? '')) problems.push('failure mode: overall note missing noise');
  await page.screenshot({ path: `${out}/${name}-noise-failed.png` });
  await ctx.close();
}

await run({ width: 1440, height: 900 }, 'desktop');
await run({ width: 390, height: 844 }, 'phone');
await failing({ width: 1440, height: 900 }, 'desktop');
await browser.close();
console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : 'no problems');
