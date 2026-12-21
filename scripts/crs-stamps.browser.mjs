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
  const payload = { Name: 'Test', PML: 3, AffinityAttribute: 'REF', Adjustments: adjustments,
    HistoryNotes: 'Equipment; Sword, Broad; Long Bow\nLanguages; [Coro 1], [Heimneshi 1], +[Stask 1], [Barter Stask 1], [War Stask 1], Pidgin-3 { War Vasikha }',
    SkillsTerms: [{ text: 'Expert 2 > Long swords', unresolved: true }, { text: 'Courtly Etiquette' }],
    TraitsTerms: [{ text: 'Sense of Duty' }, { text: '[Strange-2 > Disarming]' }],
    Features: 'Quick of Wite, [Claustrophobia], Beyond Zucked -3 ZED' };
  await send(payload);
  await page.evaluate(() => document.fonts.ready);
  const features = await page.locator('#front .feature-list span').evaluateAll(items =>
    items.map(item => ({ text: item.textContent, top: item.offsetTop, height: item.offsetHeight })));
  assert.equal(features[2].text, 'Beyond Zucked -3 ZED');
  assert.ok(features[2].top > features[1].top);
  assert.equal(features[2].height, features[0].height);
  const entries = name => page.locator('[data-rich-field="' + name + '"] > .sheet-list-entry');
  assert.deepEqual(await entries('Skills').allTextContents(), ['Expert 2 > Long swords,', 'Courtly Etiquette']);
  assert.equal(await entries('Skills').locator('.unresolved-specialization').textContent(), 'Expert 2 > Long swords');
  assert.deepEqual(await entries('Traits').allTextContents(), ['Sense of Duty,', '[Strange-2 > Disarming]']);
  assert.deepEqual(await entries('Equipment').allTextContents(), ['Long Bow,', 'Sword, Broad']);
  const languages = await entries('Languages').evaluateAll(items => items.map(item =>
    ({ text: item.textContent, top: item.offsetTop, height: item.offsetHeight })));
  assert.equal(languages.at(-1).text, 'Pidgin-3 { War Vasikha }');
  assert.ok(languages.at(-1).top > languages.at(-2).top);
  assert.equal(languages.at(-1).height, languages[0].height);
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
  const download = async (verifyAffinity = false) => {
    const result = page.waitForEvent('download', { timeout: 12000 });
    await page.click('#export-pdf');
    const pdf = readFileSync(await (await result).path()).toString('latin1');
    assert.equal(pdf.match(/\/Type \/Page\b/g)?.length, 2);
    if (verifyAffinity) {
      // Inspect the embedded front JPEG. A visible preview alone did not
      // catch the previous exporter's hard-coded canvas dimensions.
      const start = pdf.indexOf('stream\n') + 7;
      const jpeg = Buffer.from(pdf.slice(start, pdf.indexOf('endstream', start)), 'latin1');
      const hasInk = await page.evaluate(async data => {
        const front = document.querySelector('#front').getBoundingClientRect();
        const mark = document.querySelector('#affinity-decal').getBoundingClientRect();
        const image = new Image();
        image.src = 'data:image/jpeg;base64,' + data;
        await image.decode();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const sx = image.width / front.width, sy = image.height / front.height;
        ctx.drawImage(image, (mark.x-front.x)*sx, (mark.y-front.y)*sy, mark.width*sx, mark.height*sy, 0, 0, 32, 32);
        const pixels = ctx.getImageData(0, 0, 32, 32).data;
        return pixels.some((r, i) => i % 4 === 0 && r > pixels[i+1] + 60 && pixels[i+2] > pixels[i+1] + 60);
      }, jpeg.toString('base64'));
      assert.ok(hasInk, 'Affinity symbol must be visible in the exported front page');
    }
  };
  await download(true);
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
