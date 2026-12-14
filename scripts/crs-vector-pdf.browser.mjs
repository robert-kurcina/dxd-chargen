// Test-only prototype. Run against a trusted local dxd-chargen server.
// CRS_BASE_URL=http://localhost:3000 node scripts/crs-vector-pdf.browser.mjs
// Requires Playwright Chromium plus Poppler (pdfinfo, pdftotext, pdfimages, pdftoppm).
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
await import('./test-typescript-loader.mjs');
const { default: data } = await import('../src/data/index.ts');
const { migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { projectCharacterSheet } = await import('../src/lib/character-sheet-projection.ts');
// The existing test loader handles TS but not TSX. Extend only this process.
const src = fileURLToPath(new URL('../src/', import.meta.url));
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) {
      const candidate = resolve(src, specifier.slice(2) + '.tsx');
      if (existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.tsx')) return { format: 'module', shortCircuit: true,
      source: ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
      }).outputText };
    return next(url, context);
  }
});
const { buildCharacterSheetPayload } = await import('../src/app/expanded-character-sheet.tsx');

const base = new URL(process.env.CRS_BASE_URL || 'http://localhost:3000');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use a trusted local server');
const out = resolve(process.env.CRS_PDF_OUTPUT || '.cache/crs-vector-pdf');
mkdirSync(out, { recursive: true });
const poppler = (tool, args) => execFileSync(tool, args, { encoding: 'utf8' });
for (const tool of ['pdfinfo', 'pdftotext', 'pdfimages', 'pdftoppm', 'pdffonts', 'pdfunite']) poppler(tool, ['-v']);
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
const fixtures = [
  ['margiela', '720b1724-margiela', false],
  ['giovanna', '66f68ff5-giovanna-manroad', false],
  ['giovanna-stacked', '66f68ff5-giovanna-manroad', true],
];
const report = [];
const failures = [];
const files = [];
const printCss = `
@page { size: 8in 10.5in; margin: 0; }
html, body { margin: 0 !important; padding: 0 !important; width: 768px !important; height: auto !important; overflow: visible !important; background: white !important; }
body > :not(main) { display: none !important; }
main { margin: 0 !important; padding: 0 !important; width: 768px !important; height: auto !important; overflow: visible !important; }
.sheet-shell { margin: 0 !important; width: 768px !important; }
.sheet-page { display: block !important; position: relative !important; inset: auto !important; width: 768px !important; height: 1008px !important; margin: 0 !important; box-shadow: none !important; break-inside: avoid; break-after: page; }
.sheet-page:last-child { break-after: auto; }
* { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
`;
function inspect(file, expectedPages, names) {
  const info = poppler('pdfinfo', [file]);
  assert.match(info, new RegExp('Pages:\\s+' + expectedPages + '\\b'));
  assert.match(info, /Page size:\s+576 x 756 pts/);
  const text = poppler('pdftotext', ['-layout', file, '-']);
  for (const name of names) assert.ok(text.toLowerCase().includes(name), 'Expected selectable character text: ' + name);
  const images = poppler('pdfimages', ['-list', file]);
  // Reject an image occupying most of the physical page, regardless of DPI.
  for (const line of images.split('\n').slice(2)) {
    const c = line.trim().split(/\s+/);
    if (c.length < 14) continue;
    const [w,h,xppi,yppi] = [c[3],c[4],c[12],c[13]].map(Number);
    if (xppi > 0 && yppi > 0) assert.ok(!(w/xppi >= 7.6 && h/yppi >= 9.975), 'Full-page raster detected: ' + line);
  }
  writeFileSync(file + '.images.txt', images);
  const fontInventory = poppler('pdffonts', [file]);
  writeFileSync(file + '.fonts.txt', fontInventory);
  for (const weight of ['Regular','Bold']) {
    const row = fontInventory.split('\n').find(line => new RegExp('ComicNeue[- ]?'+weight,'i').test(line));
    assert.ok(row && /\byes\s+(yes|no)\s+(yes|no)\s+\d+\s+\d+\s*$/.test(row), 'Expected embedded Comic Neue '+weight);
  }
  writeFileSync(file + '.text.txt', text);
  poppler('pdftoppm', ['-r', '300', '-png', file, file + '.render']);
}
try {
  for (const [id, folder, synthetic] of fixtures) {
    const draft = migrateCharacterDraft(JSON.parse(readFileSync(new URL('../data/characters/' + folder + '/character.json', import.meta.url))));
    // Synthetic qualification only: do not save or promote historical references to grants.
    if (synthetic) {
      draft.proficiencies.granted.push({ id: 'pdf-genetic', name: 'Leap', source: 'species', level: 1 });
      draft.proficiencies.additionalSkills.push({ id: 'pdf-learned', name: 'Leap', source: 'player', level: 3 });
    }
    const payload = buildCharacterSheetPayload(draft, projectCharacterSheet(draft, data), data);
    // Use the stored portrait through the same-origin local asset route when present.
    if (!payload.Portrait && existsSync(new URL('../data/characters/' + folder + '/portrait.jpg', import.meta.url))) {
      payload.Portrait = 'data:image/jpeg;base64,' + readFileSync(new URL('../data/characters/' + folder + '/portrait.jpg', import.meta.url)).toString('base64');
    }
    const page = await browser.newPage({ viewport: { width: 768, height: 1008 }, deviceScaleFactor: 4 });
    try {
      await page.goto(new URL('/character-creator/index.html?embed=1', base).href);
      await page.evaluate(payload => new Promise((resolve, reject) => {
        const timer = setTimeout(() => { window.removeEventListener('message', loaded); reject(new Error('Sheet did not load')); }, 10000);
        function loaded(event) {
          if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'dxd-character-sheet-loaded') return;
          clearTimeout(timer); window.removeEventListener('message', loaded); resolve();
        }
        window.addEventListener('message', loaded);
        window.postMessage({ type: 'dxd-character-sheet', payload }, location.origin);
      }), payload);
      const loadedFaces = await page.evaluate(async () => {
        const groups = await Promise.all([400,700].map(weight => document.fonts.load(weight + ' 16px "Comic Neue"')));
        await document.fonts.ready;
        return groups.map(group => group.map(face => ({family:face.family,weight:face.weight,status:face.status})));
      });
      writeFileSync(join(out,id+'.loaded-fonts.json'), JSON.stringify(loadedFaces,null,2));
      for (const [index,weight] of [400,700].entries()) {
        assert.ok(loadedFaces[index].some(face => face.family.replaceAll('"','') === 'Comic Neue' && face.weight === String(weight) && face.status === 'loaded'), 'Missing Comic Neue weight '+weight);
      }
      // Capture actual existing export before applying test-only print styles.
      const pending = page.waitForEvent('download', { timeout: 30000 });
      await page.locator('#export-pdf').click();
      await (await pending).saveAs(join(out, id + '.legacy.pdf'));
      await page.addStyleTag({ content: printCss });
      await page.evaluate(async () => {
        for (const sheet of document.querySelectorAll('.sheet-page')) { sheet.hidden = false; sheet.classList.add('active'); }
        await document.fonts.ready;
        await Promise.all([...document.querySelectorAll('.sheet-page img')].filter(img => img.getClientRects().length && img.src).map(img => img.decode()));
        window.dispatchEvent(new Event('resize'));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await document.fonts.ready;
      });
      const geometry = () => page.evaluate(() => [...document.querySelectorAll('.sheet-page')].map(sheet => {
        const b = sheet.getBoundingClientRect();
        return { id: sheet.id, width: b.width, height: b.height, fields: [...sheet.querySelectorAll('.field,.history-rich,.adjustment-stamp')].map(el => {
          const r = el.getBoundingClientRect(), s = getComputedStyle(el);
          const rendered = el.getClientRects().length > 0;
          return { key: el.dataset.field || el.dataset.target || el.className, rendered, ...(rendered ? { x: r.x-b.x, y:r.y-b.y, w:r.width,h:r.height } : {}),font:s.fontFamily,size:s.fontSize,weight:s.fontWeight,line:s.lineHeight,spacing:s.letterSpacing };
        }) };
      }));
      await page.emulateMedia({ media: 'screen' });
      const screen = await geometry();
      // CSS declarations are not proof of the fonts Chromium actually uses.
      const session = await page.context().newCDPSession(page);
      await session.send('DOM.enable');
      await session.send('CSS.enable');
      const { root } = await session.send('DOM.getDocument');
      const { nodeIds } = await session.send('DOM.querySelectorAll', { nodeId:root.nodeId, selector:'.sheet-page .field, .sheet-page .history-rich, .sheet-page .equipment-properties-rich, .sheet-page .back-notes-rich' });
      const resolvedFonts = [];
      for (const nodeId of nodeIds) {
        const { attributes } = await session.send('DOM.getAttributes', {nodeId});
        const { fonts } = await session.send('CSS.getPlatformFontsForNode', {nodeId});
        if (fonts.length) resolvedFonts.push({attributes,fonts});
      }
      await session.detach();
      writeFileSync(join(out,id+'.resolved-fonts.json'), JSON.stringify(resolvedFonts,null,2));
      for (const side of ['front','back']) await page.locator('#'+side).screenshot({ path: join(out,id+'.'+side+'.screen.png') });
      await page.emulateMedia({ media: 'print' });
      const print = await geometry();
      // Hidden elements have no layout box; their viewport-relative zero rect
      // is not a sheet-relative position. Keep their visibility in the comparison.
      // Chromium fractional coordinate noise is not a visual regression.
      const differences = [];
      function compare(a, b, path = '') {
        if (typeof a === 'number' && typeof b === 'number') {
          if (Math.abs(a-b) > 0.02) differences.push({ path, screen:a, print:b });
        } else if (a && b && typeof a === 'object' && typeof b === 'object') {
          for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) compare(a[key], b[key], path + '/' + key);
        } else if (a !== b) differences.push({ path, screen:a, print:b });
      }
      compare(screen, print);
      writeFileSync(join(out,id+'.geometry.json'), JSON.stringify({screen,print,differences},null,2));
      const file = join(out,id+'.vector.pdf');
      await page.pdf({ path:file, preferCSSPageSize:true, printBackground:true, displayHeaderFooter:false });
      // Preserve full-resolution print evidence, including the raster control.
      for (const side of [1,2]) {
        for (const [kind, source] of [['legacy',join(out,id+'.legacy.pdf')],['vector',file]]) {
          poppler('pdftoppm', ['-f',String(side),'-l',String(side),'-r','600','-png',source,join(out,id+'.'+kind+'.600dpi')]);
        }
      }
      files.push(file);
      let structuralError = null;
      try { inspect(file, 2, [id.split('-')[0]]); }
      catch (error) { structuralError = error.message; }
      if (differences.length || structuralError) failures.push(id);
      report.push({ id, differences, structuralError, status: differences.length || structuralError ? 'failed' : 'structural and CSS checks passed; visual inspection pending' });
      console.log(id, 'geometry differences:', differences.length, 'structural error:', structuralError);
    } catch (error) {
      failures.push(id);
      report.push({id, status:'failed', error:error.message});
      console.error(id, error.message);
    } finally {
      await page.close();
    }
  }
  // Test-only PDF concatenation, not a production batch implementation.
  const batch = join(out,'two-character.vector.pdf');
  try {
    const pair = ['margiela','giovanna'].map(id => join(out,id+'.vector.pdf'));
    assert.ok(pair.every(file => files.includes(file)), 'Both individual PDFs required for batch');
    poppler('pdfunite', [...pair, batch]);
    inspect(batch, 4, ['margiela','giovanna']);
  } catch (error) {
    failures.push('batch');
    report.push({id:'batch',status:'failed',error:error.message});
  }
  assert.equal(failures.length, 0, 'Qualification failures: ' + failures.join(', '));
  console.log('Prototype artifacts:', out, 'Manual visual and vector path inspection still required.');
} finally {
  writeFileSync(join(out,'report.json'), JSON.stringify(report,null,2));
  await browser.close();
}
