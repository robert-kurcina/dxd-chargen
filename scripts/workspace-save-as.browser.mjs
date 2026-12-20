import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => localStorage.setItem('dxd-selected-campaign-v1', '7841aa01-33f4-4a90-8d13-000000000002'));
  const writes = [];
  await page.route('**/api/character-files', route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { characters: [] } });
    const body = route.request().postDataJSON();
    writes.push(body);
    const characterId = String(writes.length).padStart(8, '0');
    return route.fulfill({ json: { idName: characterId + '-' + body.draft.utilities.name, draft: { ...body.draft, characterId } } });
  });
  await page.goto('http://localhost:3000/');
  const open = page.getByRole('button', { name: 'Save As...', exact: true });
  await open.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal(writes.length, 0);
  for (const name of ['First', 'Second']) {
    await open.click();
    await page.getByLabel('Character display name', { exact: true }).fill(name);
    await page.getByRole('button', { name: /^Save (copy|variation)$/, exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(writes.at(-1).idName, null);
    assert.equal(writes.at(-1).variationOf, writes.length === 1 ? null : '00000001-First');
    assert.equal(writes.at(-1).draft.characterId, null);
    assert.equal(writes.at(-1).draft.utilities.name, name);
  }
  await page.waitForFunction(() => {
    const library = JSON.parse(localStorage.getItem('dxd-character-library-v1'));
    return library?.entries.find(entry => entry.id === library.activeId)?.fileId === '00000002-Second';
  });
  const library = await page.evaluate(() => JSON.parse(localStorage.getItem('dxd-character-library-v1')));
  assert.equal(library.entries.find(entry => entry.fileId === '00000001-First').draft.utilities.name, 'First');
  console.log('PASS Save As cancellation, distinct file identities and active copy');
  const source = library.entries.find(entry => entry.id === library.activeId);
  delete source.fileId;
  source.serverRecord = { id: '7841aa01-33f4-4a90-8d13-000000000003', version: 2, mode: 'copy', isPrivate: true };
  await page.evaluate(value => localStorage.setItem('dxd-character-library-v1', JSON.stringify(value)), library);
  const requests = [];
  await page.route('**/api/auth/characters**', route => {
    requests.push(route.request());
    return route.fulfill({ json: { id: '7841aa01-33f4-4a90-8d13-000000000003', version: 3 } });
  });
  await page.reload();
  await open.click();
  await page.getByLabel('Character display name', { exact: true }).fill('Third');
  await page.getByRole('button', { name: 'Save variation', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method(), 'PUT');
  assert.equal(new URL(requests[0].url()).pathname, '/api/auth/characters/' + source.serverRecord.id);
  const body = requests[0].postDataJSON();
  assert.equal(body.private, true);
  assert.equal(body.expectedVersion, 2);
  assert.equal(body.draft.utilities.name, 'Third');
  console.log('PASS private account variation preserves the record');
} finally {
  await browser.close();
}
