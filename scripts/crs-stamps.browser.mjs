// Run against a local development server with CRS_BASE_URL and optionally
// PLAYWRIGHT_CHANNEL=chrome. Only sends in-memory drafts to the sheet.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
await import('./test-typescript-loader.mjs');
const { default: data } = await import('../src/data/index.ts');
const { projectCharacterSheet, projectAdjustment } = await import('../src/lib/character-sheet-projection.ts');
const { migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('/character-creator/index.html?embed', process.env.CRS_BASE_URL || 'http://localhost:3000').href);
  const send = payload => page.evaluate(payload => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Sheet did not load')), 5000);
    function loaded(event) {
      if (event.data.type !== 'dxd-character-sheet-loaded') return;
      clearTimeout(timer);
      window.removeEventListener('message', loaded);
      resolve();
    }
    window.addEventListener('message', loaded);
    window.postMessage({ type: 'dxd-character-sheet', payload }, location.origin);
  }), payload);
  const draft = migrateCharacterDraft(JSON.parse(readFileSync(new URL(
    '../data/characters/66f68ff5-giovanna-manroad/character.json', import.meta.url))));
  draft.proficiencies.granted.push({ id: 'genetic', name: 'Leap', source: 'species', level: 1 });
  draft.proficiencies.additionalSkills.push({ id: 'learned', name: 'Leap', source: 'player', level: 3 });
  const { adjustments } = projectCharacterSheet(draft, data);
  const payload = { Name: 'Test', PML: 3, AffinityAttribute: 'REF', Adjustments: adjustments };
  await send(payload);
  await send(payload);
  assert.equal(await page.locator('.adjustment-stamp').count(), adjustments.length);
  assert.equal(await page.locator('#pml-stars img').count(), 3);
  assert.equal(await page.locator('#affinity-decal:visible').count(), 1);
  assert.equal(await page.locator('[data-target="Jumping"]').count(), 3);
  await page.evaluate(() => Promise.all([...document.querySelectorAll('.adjustment-stamp img')].map(img => img.decode())));
  for (const width of [480, 1200]) {
    await page.setViewportSize({ width, height: 900 });
    const before = await page.locator('#front').evaluate(sheet => sheet.getBoundingClientRect().width);
    await page.click(width === 480 ? '#zoom-out' : '#zoom-in');
    const after = await page.locator('#front').evaluate(sheet => sheet.getBoundingClientRect().width);
    assert.notEqual(before, after);
    for (const side of ['front', 'back']) {
      await page.click('#' + side + '-tab');
      const collisions = await page.evaluate(side => {
        const sheet = document.getElementById(side);
        const bounds = sheet.getBoundingClientRect();
        const boxes = [...sheet.querySelectorAll('.field, .adjustment-stamp, .adjustment-stamp small')];
        const failures = [];
        for (const stamp of sheet.querySelectorAll('.adjustment-stamp, .adjustment-stamp small')) {
          const a = stamp.getBoundingClientRect();
          if (a.left < bounds.left || a.right > bounds.right || a.top < bounds.top || a.bottom > bounds.bottom) failures.push('clipping');
          for (const other of boxes) {
            if (stamp.contains(other) || other.contains(stamp)) continue;
            const field = stamp.dataset.target?.replace(' Rate', '').replace(' ', '');
            if (field && other.dataset.field === field && side === 'front' && field !== 'ZED') {
              // The printed box starts slightly to the right of the input's padding.
              const edge = ['Manapool', 'FavorDice'].includes(field) ? 248.37 : 33.54;
              const overlap = (a.right - bounds.left - bounds.width * edge / 576) / a.width;
              if (overlap > 0 && Math.abs(overlap - .2) > .01) failures.push([field, overlap]);
              continue;
            }
            const b = other.getBoundingClientRect();
            if (field && stamp.dataset.target === other.dataset.target) {
              // Adjacent decals touch diagonally inside their transparent corners.
              if (Math.abs(a.x - b.x) < a.width && Math.abs(a.y - b.y) > .3 * a.height) continue;
            }
            if (Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)) {
              failures.push([stamp.parentElement.title || stamp.title, other.dataset.field || other.title]);
            }
          }
        }
        return failures;
      }, side);
      assert.deepEqual(collisions, [], side + ' at ' + width + 'px: ' + JSON.stringify(collisions));
    }
    await page.click('#front-tab');
  }
  const download = async () => {
    const result = page.waitForEvent('download', { timeout: 12000 });
    await page.click('#export-pdf');
    const pdf = readFileSync(await (await result).path()).toString('latin1');
    assert.equal(pdf.match(/\/Type \/Page\b/g)?.length, 2);
  };
  await download();
  await send({ Adjustments: [-6, 6].map(amount => projectAdjustment({
    target: amount < 0 ? 'Resistance' : 'Endurance', source: 'Test', amount, family: 'skill',
  })) });
  await page.evaluate(() => Promise.all([...document.querySelectorAll('.adjustment-stamp img')].map(img => img.decode())));
  assert.equal(await page.locator('.adjustment-stamp img[src*="decal-skill-"]').count(), 2);
  await download();
  await page.route('**/decals/decal-minus-4.png', route => route.abort());
  const sample = { target: 'Resistance', family: 'ordinary', source: 'Test' };
  await send({ Adjustments: [projectAdjustment({ ...sample, amount: -4 }),
    projectAdjustment({ ...sample, target: 'Bodypoints', amount: 7 })] });
  await page.click('#front-tab');
  await page.waitForFunction(() => document.querySelector('.adjustment-stamp img')?.complete);
  assert.deepEqual(await page.locator('.adjustment-stamp span:visible').allTextContents(), ['+7', '-4']);
  await download();
  await send({ Name: 'Reset', PML: 0 });
  assert.equal(await page.locator('.adjustment-stamp, #pml-stars img, #affinity-decal:visible').count(), 0);
  assert.deepEqual(errors, []);
  console.log('CRS stamp layout, refresh, PDF export, missing artwork and removal passed.');
} finally {
  await browser.close();
}
