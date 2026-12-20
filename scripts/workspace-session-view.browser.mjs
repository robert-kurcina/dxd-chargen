import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const idName = '480c0db9-zoey-the-short';
const draft = JSON.parse(await readFile(`data/characters/${idName}/character.json`, 'utf8'));
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 740 } });
  await page.addInitScript(payload => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    localStorage.setItem('dxd-character-pending-file-load-v1', JSON.stringify(payload));
  }, { idName, draft });
  await page.goto(new URL('/profile', process.env.BASE_URL || 'http://localhost:3000').href);
  await page.getByRole('button', { name: /Edit Attributes in Design/ }).click();
  const table = page.locator('.attribute-assignment-table');
  await table.waitFor();
  const scroll = page.locator('[data-view-scroll="assignment"]');
  await page.mouse.move(600, 420);
  await page.mouse.wheel(0, 170);
  await page.waitForFunction(() => document.querySelector('[data-view-scroll="assignment"]').scrollTop > 0);
  const offset = await scroll.evaluate(panel => panel.scrollTop);
  await page.reload();
  await table.waitFor();
  await page.waitForFunction(y => document.querySelector('[data-view-scroll="assignment"]').scrollTop === y, offset);

  await page.getByRole('button', { name: /Help with CCA adjustments/ }).click();
  await page.locator('dialog[open]').waitFor();
  await page.reload();
  await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save As...', exact: true }).click();
  const name = page.getByLabel('Character display name');
  await name.fill('Unsaved refresh test');
  await page.reload();
  assert.equal(await name.inputValue(), 'Unsaved refresh test');
  console.log('Restored step, panel scroll, help dialog and Save As draft.');
} finally {
  await browser.close();
}
