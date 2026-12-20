import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

registerHooks({ resolve(name, context, next) {
  if (name === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
  return next(name === 'next/server' ? 'next/server.js' : name, context);
} });

test('Save As groups sibling variations and keeps separate histories', async t => {
  const cwd = process.cwd();
  const draft = JSON.parse(await readFile('data/characters/480c0db9-zoey-the-short/character.json', 'utf8'));
  const dir = await mkdtemp(path.join(tmpdir(), 'dxd-variations-'));
  t.after(async () => {
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  const { POST, GET } = await import('../src/app/api/character-files/route.ts');
  const history = await import('../src/app/api/character-files/[idName]/versions/route.ts');
  const save = async (name, options = {}) => {
    const body = { draft: { ...draft, utilities: { ...draft.utilities, name } }, ...options };
    const response = await POST(new Request('http://localhost/', { method: 'POST', body: JSON.stringify(body) }));
    assert.equal(response.status, 200);
    return (await response.json()).idName;
  };
  const parent = await save('Original');
  const first = await save('First', { variationOf: parent });
  const second = await save('Second', { variationOf: first });
  assert.equal(await save('First', { idName: first }), first);
  const { characters } = await (await GET()).json();
  assert.equal(characters.length, 1);
  assert.equal(characters[0].variationCount, 2);
  assert.equal(characters[0].versionCount, 4);
  const { versions } = await (await history.GET(null, { params: { idName: parent } })).json();
  assert.deepEqual(versions.map(row => row.idName).sort(), [parent, first, first, second].sort());
  assert.equal(versions.find(row => !row.isCurrent).idName, first);
  assert.equal(versions.find(row => row.idName === parent).name, 'Original');
});
