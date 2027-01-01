// Run from the repository root with playwright-core available to Node.
import { nifti } from './nifti-fixture.js';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { example, jpegFile } from './jpeg-fixtures.js';
import { element, makeFile, syntheticSbi, zip } from './fixtures.js';

const { chromium, firefox, webkit } = createRequire(import.meta.url)('playwright-core');
const production = process.env.TEST_PRODUCTION === '1';
const builds = ['build/baseline-0131', production ? 'dist' : 'build/preview'];
const assets = new Map();
for (const dir of builds) {
  const html = readFileSync(dir + '/index.html', 'utf8');
  assert.ok(html.includes("connect-src 'none'"));
  assert.equal(html.includes('id="preview-label"'), !production && dir === builds[1]);
  for (const file of readdirSync(dir + '/assets')) {
    if (['THIRD_PARTY.txt','LICENSE.txt'].includes(file)) continue;
    assert.match(file, /^[\w.-]+\.(js|css)$/);
    assets.set('/assets/' + file, readFileSync(dir + '/assets/' + file));
  }
}
let build;
const server = createServer(({ url, method }, res) => {
  const data = url.split('?')[0] === '/' ? readFileSync(build + '/index.html') : assets.get(url);
  if (!data || method !== 'GET') return res.writeHead(404).end();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', url.split('?')[0] === '/' ? 'text/html' : url.endsWith('.js') ? 'text/javascript' : 'text/css');
  res.end(data);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const sample = (name, buffer) => ({ name, buffer, mimeType: 'application/octet-stream' });
const multi = Buffer.from(await makeFile({ study: '2.4', id: '2.4.1', frames: 2,
  values: [0, 2047, 2048, 4095, 2047, 0, 2048, 4095] }).arrayBuffer());
const slices = [2,0,1].map(z => sample(z + '.dcm', syntheticSbi(z)));

async function check(context) {
  const issues = [];
  context.on('page', p => {
    p.on('pageerror', () => issues.push('page error'));
    p.on('dialog', d => d.accept());
  });
  await context.route('**/*', route => {
    const req = route.request();
    if ((req.url().startsWith(origin + '/') || req.url().startsWith('blob:' + origin + '/')) && req.method() === 'GET') return route.continue();
    issues.push('unexpected request');
    return route.abort();
  });
  const ready = p => p.waitForFunction(() => !document.querySelector('#files').disabled);
  const position = (p, value) => p.waitForFunction(v => document.querySelector('#canvas').width > 0 && document.querySelector('#position').textContent === v, value);
  const pixel = p => p.locator('#canvas').evaluate(c => c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[0]);
  async function visit(version) {
    build = builds[version];
    const p = await context.newPage();
    await p.bringToFront();
    await p.goto(origin);
    await ready(p);
    assert.equal(await p.locator('#preview-label').count(), production ? 0 : version);
    return p;
  }
  async function upload(p, files) {
    await p.bringToFront();
    await p.setInputFiles('#files', files);
    await p.waitForFunction(() => !document.querySelector('#files').files.length);
    await ready(p);
  }
  async function inspect(p) {
    await p.bringToFront();
    assert.equal(await p.locator('.study').count(), 2);
    await p.locator('.study button').filter({ hasText: '(3)' }).click();
    if (await p.locator('#find-series').count()) {
      await p.click('#previous');
      await p.click('#previous');
    }
    const pixels = [];
    for (let i=1; i<=3; i++) {
      if (i>1) await p.click('#next');
      await position(p, i+' / 3');
      pixels.push(await pixel(p));
    }
    assert.ok(pixels[0] < pixels[1] && pixels[1] < pixels[2]);
    await p.locator('.study button').filter({ hasText: '(2)' }).click();
    if (await p.locator('#find-series').count()) await p.click('#previous');
    await position(p, '1 / 2');
    await p.click('#next');
    await position(p, '2 / 2');
    pixels.push(await p.locator('#canvas').evaluate(c => c.getContext('2d').getImageData(0,0,1,1).data[0]));
    assert.ok(await p.evaluate(() => localStorage.getItem('dicom-view-1')));
    return pixels;
  }
  const old = await visit(0);
  await old.selectOption('#compression', 'medium');
  await upload(old, slices);
  assert.equal(await old.locator('.study').count(), 1, await old.textContent('#status'));
  await position(old, '1 / 3');
  await old.click('#show3');
  await old.click('#save3');
  await old.click('#close-volume');
  await old.selectOption('#compression', 'full');
  await upload(old, sample('series.zip', zip(multi)));
  const view = await old.evaluate(() => localStorage.getItem('dicom-view-1'));
  const before = await inspect(old);
  const next = await visit(1);
  assert.deepEqual(await inspect(next), before);
  await next.locator('.series').filter({hasText:'(3)'}).click();
  await position(next,'3 / 3');
  await next.focus('#library-toggle');
  await next.keyboard.press('Enter');
  assert.ok(await next.isHidden('#library'));
  await next.keyboard.press('Shift+ArrowLeft');
  await position(next,'3 / 3');
  await next.keyboard.press('0');
  await next.keyboard.press('Enter');
  assert.ok(await next.isVisible('#library'));
  assert.equal(await next.evaluate(() => document.activeElement.id), 'library');
  await next.locator('.series[aria-pressed=true] canvas[data-ready]').waitFor();
  await next.check('#hide-tech');
  assert.equal(await next.locator('.series:visible').count(),1);
  await next.fill('#find-series','nezname');
  assert.equal(await next.locator('.series:visible').count(),0);
  await next.click('#reset-filter');
  await next.fill('#find-series','vicesnimkovy');
  assert.equal(await next.locator('.series:visible').count(),1);
  await next.locator('.series:visible').click();
  await position(next,'2 / 2');
  await next.selectOption('#speed','0.25');
  await next.click('#play');
  await position(next,'1 / 2');
  await next.click('#play');
  assert.equal(await next.textContent('#play'),'Přehrát');
  await next.selectOption('#speed','2');
  await next.click('#play');
  await position(next,'2 / 2');
  assert.equal(await next.textContent('#play'),'Přehrát');
  await next.click('#news');
  assert.match(await next.textContent('#updates'),/Stabilní verze 0.21.2/);
  await next.click('#close-news');
  await next.reload();
  await ready(next);
  assert.deepEqual(await inspect(next), before);
  assert.deepEqual(await inspect(old), before);
  assert.match(await next.textContent('#status'), /Snímků: 5\./);
  const dicom = async opts => Buffer.from(await makeFile(opts).arrayBuffer());
  const jpeg = await dicom({ syntax: '1.2.840.10008.1.2.4.51' });
  const changed = Buffer.from(multi);
  changed[changed.length - 1] ^= 1;
  await upload(next, [
    slices[0], sample('copy.zip', zip(multi)), sample('changed.dcm', changed),
    sample('other.txt', Buffer.from('not DICOM')),
    sample('synthetic-secret.zip', zip(jpeg)),
    sample('unknown.dcm', await dicom({ syntax: 'SYNTHETIC-SECRET' })),
  ]);
  const codes = next.locator('#codes');
  const summary = await codes.inputValue();
  assert.match(summary, /^DICOM Viewer [0-9.a-z-]+\nDUPLICATE\nCONFLICT\nOTHER\nCODEC \/ JPEG Extended\nCODEC$/);
  assert.match(await next.textContent('#reasons'), /přeskočeny\. \(2\)/);
  await next.click('#issues summary');
  // Check exactly what a copy would write without touching the system clipboard.
  await next.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copiedCodes = text; } },
  }));
  await next.click('#copy-codes');
  assert.equal(await next.evaluate(() => window.copiedCodes), summary);
  await next.waitForFunction(() => document.querySelector('#copy-state').textContent.length > 0);
  await next.reload();
  await ready(next);
  assert.deepEqual(await inspect(next), before);
  // A file inserted in the still-open old tab is absent from the new tab's index.
  const concurrent = await dicom({ id: '2.4.2', study: '2.5' });
  await upload(old, sample('new.dcm', concurrent));
  await upload(next, sample('collision.dcm', await dicom({ id: '2.4.2', study: '2.6' })));
  assert.match(await codes.inputValue(), /UNVERIFIED/);
  const extra = old.locator('.study').filter({ hasText: '(1)' });
  await extra.getByText('Smazat studii').click();
  await old.waitForFunction(() => document.querySelectorAll('.study').length === 2);
  // Fail a write deterministically without filling a real disk.
  await next.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function () {
      IDBObjectStore.prototype.add = add;
      throw new DOMException('Simulated quota', 'QuotaExceededError');
    };
  });
  await upload(next, sample('quota.dcm', concurrent));
  assert.match(await codes.inputValue(), /STORAGE/);
  await next.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      IDBObjectStore.prototype.add = add;
      document.querySelector('#stop').click();
      return add.apply(this, args);
    };
  });
  await upload(next, [sample('first.dcm', concurrent), sample('second.dcm', await dicom({ id: '2.4.3', study: '2.7' }))]);
  assert.match(await next.textContent('#status'), /Import zastaven.*1 z 2/);
  await next.reload();
  await ready(next);
  assert.equal(await next.locator('.study').count(), 3);
  await next.locator('.study').filter({ hasText: '(1)' }).getByText('Smazat studii').click();
  await next.waitForFunction(() => document.querySelectorAll('.study').length === 2);
  await next.addInitScript(() => {
    if (!location.search.includes('mode=')) return;
    window.storageCalls = 0;
    for (const [object, method] of [[IDBFactory.prototype, 'open'], [Storage.prototype, 'setItem'], [Storage.prototype, 'removeItem']]) {
      object[method] = () => { window.storageCalls++; throw new Error('Unexpected storage access'); };
    }
  });
  const isolated = async () => {
    assert.equal(await next.evaluate(() => window.storageCalls), 0);
    assert.ok(await next.locator('#clear').isHidden());
  };
  await next.click('#temporary');
  await next.waitForURL('**/?mode=temp');
  await ready(next);
  assert.equal(await next.locator('.study').count(), 0);
  await upload(next, sample('series.zip', zip(multi)));
  await position(next, '1 / 2');
  await next.click('#next');
  await position(next, '2 / 2');
  await upload(next, slices);
  assert.equal(await next.locator('.study').count(), 2);
  await isolated();
  await next.reload();
  await ready(next);
  assert.equal(await next.locator('.study').count(), 0);
  await isolated();
  await next.click('#temporary');
  await next.waitForURL(origin + '/');
  await ready(next);
  assert.deepEqual(await inspect(next), before);
  assert.equal(await next.locator('#demo').count(), 0);
  await next.goto(origin + '/?mode=demo');
  await ready(next);
  await isolated();
  assert.equal(await next.locator('.study, #demo, .portrait').count(), 0);
  assert.match(await next.textContent('#mode-note'), /Jen teď/);
  await upload(next, slices);
  await position(next, '1 / 3');
  await next.click('#mpr');
  await next.locator('#panels canvas').first().waitFor();
  await next.click('#close-planes');
  await next.click('#show3');
  await next.locator('#cube3 polygon').first().waitFor();
  await next.selectOption('#direction3','4');
  await next.waitForFunction(()=>document.querySelector('#cube3 text')?.textContent==='Hlava');
  await next.click('#cube3 polygon');
  await next.uncheck('#orient3');
  assert.ok(await next.isHidden('#cube3'));
  await next.check('#orient3');
  await next.selectOption('#direction3','2');
  await next.waitForFunction(()=>document.querySelector('#cube3 text')?.textContent==='Zepředu');
  assert.ok(await next.locator('#map3').evaluate(c=>c.getContext('2d').getImageData(0,0,255,1).data[3]===255));
  await next.focus('#x1');
  await next.keyboard.press('Home');
  await next.focus('#threshold');
  await next.keyboard.press('End');
  await next.waitForFunction(()=>document.querySelector('#level3').textContent==='254');
  await next.waitForFunction(()=>document.querySelector('#volume-info').textContent.includes('V tomto záběru není objem vidět'));
  assert.ok(await next.isVisible('#projection'));
  assert.ok(await next.locator('#projection').evaluate(c=>{
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    return data.every((value,index)=>index%4!==3 || value===0);
  }));
  assert.equal(await next.textContent('#hint3'),'Spíš prázdné');
  await next.click('#reset3');
  assert.ok(await next.getByText('3D je ve vývoji.', { exact:false }).isVisible());
  await next.selectOption('#mode3', 'surface');
  await next.waitForFunction(() => document.querySelector('#volume-info').textContent.startsWith('Povrch'));
  assert.ok(await next.isVisible('#risk3'));
  assert.match(await next.textContent('#hint3'),/Sestaveno/);
  await next.selectOption('#mode3','volume');
  await next.waitForFunction(()=>document.querySelector('#hint3').textContent==='Hustší struktury' ||
    /útržky|Přechod|prázdné/.test(document.querySelector('#hint3').textContent));
  assert.ok(await next.isHidden('#risk3'));
  assert.ok(await next.locator('#save3').isHidden());
  await next.click('#close-volume');
  await isolated();
  await next.click('#temporary');
  await next.waitForURL(origin + '/');
  await ready(next);
  assert.deepEqual(await inspect(next), before);
  const rollback = await visit(0);
  assert.deepEqual(await inspect(rollback), before);
  assert.equal(await rollback.evaluate(() => localStorage.getItem('dicom-view-1')), view);
  await rollback.click('#clear');
  await rollback.waitForFunction(() => !document.querySelector('.study'));
  const empty = await visit(1);
  assert.equal(await empty.locator('.study').count(), 0);
  assert.ok(await empty.isVisible('#empty #once'));
  assert.ok(await empty.isVisible('#empty input[webkitdirectory]'));
  await empty.focus('#open-help');
  await empty.keyboard.press('Enter');
  await empty.keyboard.press('Escape');
  assert.equal(await empty.evaluate(() => document.activeElement.id), 'open-help');
  await empty.click('#open-help');
  await empty.locator('#help summary').filter({ hasText:'Kdy funguje 3D' }).click();
  assert.ok(await empty.getByText('Vlastní 3D rekonstrukce jsou ve vývoji.').isVisible());
  await empty.click('#mask-guide summary');
  assert.equal(await empty.locator('#mask-guide svg:visible').count(),2);
  assert.ok(await empty.locator('#mask-guide').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await empty.click('#close-help');
  const support = empty.locator('footer.support a');
  assert.equal(await support.getAttribute('href'), 'https://buymeacoffee.com/jelenabraum');
  assert.equal(await support.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(await support.getAttribute('target'), '_blank');
  const pairs = ['ybr','ybr420'].map(example);
  await upload(empty, sample('jpeg.zip', zip(await jpegFile({
    color: 'YBR_FULL_422', streams: pairs.map(p=>p[0]), table: false,
  }))));
  async function checkJpeg() {
    for (const [i,[,expected]] of pairs.entries()) {
      if (i) await empty.click('#next');
      await position(empty, (i+1)+' / 2');
      const rgb = await empty.locator('#canvas').evaluate(canvas =>
        Array.from(canvas.getContext('2d').getImageData(0,0,8,8).data).filter((_,j)=>j%4!==3));
      assert.ok(rgb.every((value,k)=>Math.abs(value-expected[k])<=3));
    }
  }
  await checkJpeg();
  const older = await visit(0);
  await ready(older);
  assert.equal(await older.locator('.study').count(),0);
  await older.close();
  build = builds[1];
  await empty.bringToFront();
  await empty.reload();
  await ready(empty);
  await checkJpeg();
  await empty.click('#clear');
  await empty.waitForFunction(() => !document.querySelector('.study'));
  await empty.click('#temporary');
  await empty.waitForURL('**/?mode=temp');
  await ready(empty);
  await upload(empty, sample('gray.dcm', await jpegFile({ color:'MONOCHROME1' })));
  await position(empty, '1 / 1');
  assert.ok(await empty.locator('#canvas').evaluate(c => {
    const data = c.getContext('2d').getImageData(0,0,8,8).data;
    return data[0] > data[252];
  }));
  await empty.reload();
  await ready(empty);
  const phantom=[];
  for (let z=0;z<8;z++) {
    const values=Array.from({length:4096},(_,i)=>Math.hypot(i%64-18,Math.floor(i/64)-32)<10?950:0);
    const bytes=Buffer.from(await makeFile({imageType:'ORIGINAL\\PRIMARY\\AXIAL',id:'2.25.19.'+z,rows:64,columns:64,values}).arrayBuffer());
    const offset=bytes.indexOf(Buffer.from([40,0,2,0,85,83]));
    phantom.push(sample(z+'.dcm',Buffer.concat([bytes.subarray(0,offset),
      element(32,19,'IS',String(z+1)),element(32,50,'DS','0\\0\\'+z),
      element(32,55,'DS','1\\0\\0\\0\\1\\0'),element(32,82,'UI','2.25.19'),
      element(40,48,'DS','1\\1'),bytes.subarray(offset)])));
  }
  await upload(empty,phantom);
  await position(empty,'1 / 8');
  await empty.click('#more');
  await empty.click('#mask-tools #mask-help');
  assert.ok(await empty.isVisible('#mask-guide[open] svg'));
  await empty.click('#close-help');
  await empty.click('#mask-tools #start-mr');
  assert.equal(await empty.getAttribute('#brush','aria-pressed'),'true');
  await empty.click('#mr-seeds');
  const ctLayer=empty.locator('#mask-layer');
  const ctBox=await ctLayer.boundingBox();
  for(const x of [18,41]) await empty.mouse.click(ctBox.x+ctBox.width*(x+.5)/64,ctBox.y+ctBox.height*32.5/64);
  const ctMarked=()=>ctLayer.evaluate(c=>c.getContext('2d').getImageData(18,32,1,1).data[3]>0);
  assert.ok(await ctMarked());
  await empty.click('#next');
  await position(empty,'2 / 8');
  assert.ok(!await ctMarked());
  await empty.click('#previous');
  await position(empty,'1 / 8');
  assert.ok(await ctMarked());
  await empty.click('#drop-mask');
  await empty.click('#mask-tools #surface-mask');
  assert.equal(await empty.inputValue('#mode3'),'surface');
  await empty.click('#make-mask');
  await empty.waitForSelector('#mask-layer');
  const masked=(x,y)=>empty.locator('#mask-layer').evaluate((c,[x,y])=>c.getContext('2d').getImageData(x,y,1,1).data[3]>0,[x,y]);
  assert.ok(await masked(18,32));
  assert.ok(await empty.isVisible('#mask-tools #brush'));
  await empty.click('#rotate');
  await empty.click('#mirror');
  await empty.click('#more');
  await empty.click('#erase');
  const layer=empty.locator('#mask-layer');
  await layer.scrollIntoViewIfNeeded();
  const box=await layer.boundingBox();
  await empty.mouse.click(box.x+box.width*32.5/64,box.y+box.height*18.5/64);
  assert.ok(!await masked(18,32));
  await empty.click('#next');
  await position(empty,'2 / 8');
  assert.ok(await masked(18,32));
  await empty.click('#undo');
  await position(empty,'1 / 8');
  assert.ok(await masked(18,32));
  await empty.click('#redo');
  assert.ok(!await masked(18,32));
  await empty.click('#brush');
  await layer.scrollIntoViewIfNeeded();
  const bounds=await layer.boundingBox();
  await empty.mouse.click(bounds.x+bounds.width*32.5/64,bounds.y+bounds.height*18.5/64);
  assert.ok(await masked(18,32));
  await empty.click('#show3');
  await empty.waitForSelector('#projection');
  assert.ok(await empty.isChecked('#overlay3'));
  await empty.uncheck('#overlay3');
  await empty.click('#close-volume');
  assert.ok(await empty.isHidden('#save-mask'));
  await empty.click('#drop-mask');
  assert.ok(await empty.isHidden('#editor'));
  await empty.click('#temporary');
  await empty.waitForURL(origin + '/');
  await ready(empty);
  assert.equal(await empty.locator('.study').count(), 0);
  await upload(empty,phantom);
  await position(empty,'1 / 8');
  await empty.click('#show3');
  await empty.selectOption('#mode3','surface');
  await empty.click('#make-mask');
  const point=async (x,y)=>{
    await layer.scrollIntoViewIfNeeded();
    const rect=await layer.boundingBox();
    await empty.mouse.click(rect.x+rect.width*(x+0.5)/64,rect.y+rect.height*(y+0.5)/64);
  };
  const green=()=>layer.evaluate(c=>c.getContext('2d').getImageData(23,32,1,1).data[1]>200);
  await empty.click('#split-mask');
  await point(13,32);
  await point(23,32);
  await empty.waitForFunction(()=>document.querySelector('#edit-note').textContent.includes('vrstvě 2'));
  assert.ok(await green());
  await empty.click('#undo');
  assert.ok(!await green());
  await empty.click('#redo');
  assert.ok(await green());
  await empty.selectOption('#active-layer','2');
  await empty.click('#mpr');
  await empty.waitForSelector('#panels canvas');
  const red=()=>empty.locator('#panels canvas').first().evaluate(c=>{
    const [r,g]=c.getContext('2d').getImageData(23,31,1,1).data;
    return r>g;
  });
  assert.ok(await red());
  await empty.uncheck('#mpr-mask');
  await empty.waitForFunction(()=>{
    const [r,g]=document.querySelector('#panels canvas').getContext('2d').getImageData(23,31,1,1).data;
    return r===g;
  });
  await empty.click('#close-planes');
  await empty.click('#show3');
  await empty.click('#center-crop');
  assert.equal(await empty.inputValue('#z0'),'25');
  await empty.click('#full-crop');
  assert.equal(await empty.inputValue('#x1'),'100');
  await empty.selectOption('#mode3','raw-mask');
  await empty.waitForFunction(()=>document.querySelector('#volume-info').textContent.startsWith('Bez vyhlazení'));
  await empty.selectOption('#mode3','smooth-mask');
  await empty.waitForFunction(()=>document.querySelector('#volume-info').textContent.startsWith('Vyhlazeno'));
  await empty.click('#close-volume');
  await empty.click('#save-mask');
  await empty.waitForSelector('#load-mask');
  await empty.reload();
  await ready(empty);
  await empty.click('#load-mask');
  await layer.waitFor();
  assert.ok(await green());
  const stale=await visit(1);
  await empty.bringToFront();
  await empty.click('#delete-mask');
  await empty.waitForSelector('#load-mask',{state:'hidden'});
  await stale.bringToFront();
  await stale.getByText('Smazat studii',{exact:true}).click();
  await stale.waitForFunction(()=>document.querySelector('#status').textContent.includes('nelze smazat'));
  await stale.close();
  await empty.bringToFront();
  assert.ok(await green());
  await empty.reload();
  await ready(empty);
  await position(empty,'1 / 8');
  assert.ok(await empty.isHidden('#load-mask'));
  await empty.click('#clear');
  await empty.waitForFunction(()=>!document.querySelector('.study'));
  const mr=phantom.map(file=>{
    const buffer=Buffer.from(file.buffer);
    const offset=buffer.indexOf(Buffer.from([8,0,96,0,67,83,2,0,67,84]));
    assert.ok(offset>0);
    buffer.write('MR',offset+8);
    return {...file,buffer};
  });
  await upload(empty,mr);
  await position(empty,'1 / 8');
  // Saturate the last slice, reverse, then mix wheel and button input before paint.
  await empty.evaluate(()=>{
    document.querySelector('#fit').focus();
    for(let i=0;i<80;i++) document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    document.querySelector('.canvas-wrap').dispatchEvent(new WheelEvent('wheel',{deltaY:-240,cancelable:true}));
    document.querySelector('#next').click();
  });
  await position(empty,'6 / 8');
  await empty.evaluate(()=>{for(let i=0;i<12;i++) document.querySelector('#previous').click()});
  await position(empty,'1 / 8');
  await empty.click('#more');
  await empty.click('#mask-tools #start-mr');
  await empty.click('#more');
  await empty.click('#mr-seeds');
  await point(18,32);
  await point(41,32);
  assert.ok(await masked(18,32));
  assert.ok(!await masked(41,32));
  await empty.evaluate(()=>{
    document.querySelector('#save-mask').click();
    document.querySelector('#undo').click();
  });
  await empty.waitForSelector('#load-mask:enabled');
  assert.ok(!await masked(18,32));
  await empty.click('#load-mask');
  await empty.waitForFunction(()=>document.querySelector('#mask-layer').getContext('2d').getImageData(18,32,1,1).data[3]>0);
  await empty.click('#clear');
  await empty.waitForFunction(()=>!document.querySelector('.study'));
  const scan=nifti({two:true});
  await upload(empty,sample('scan.nii.gz',gzipSync(scan)));
  await position(empty,'1 / 3');
  await empty.click('#more');
  assert.ok(await empty.isVisible('#mask-tools #start-mr'));
  await empty.click('#more');
  assert.equal(await empty.locator('.series').count(),2);
  await empty.locator('.series').nth(1).click();
  await empty.click('#next');
  await position(empty,'2 / 3');
  await empty.reload();
  await ready(empty);
  await upload(empty,sample('copy.nii',scan));
  assert.equal(await empty.locator('.series').count(),2);
  assert.equal(await empty.locator('.study').count(),1);
  await empty.click('#clear');
  await empty.waitForFunction(()=>!document.querySelector('.study'));
  await empty.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new Error('Blocked'); } }));
  await empty.reload();
  await ready(empty);
  assert.match(await empty.locator('#codes').inputValue(), /STORAGE/);
  assert.deepEqual(issues, []);
}

const browsers = {
  chrome: [chromium, { channel: 'chrome' }],
  edge: [chromium, { channel: 'msedge' }],
  firefox: [firefox, {}], webkit: [webkit, {}],
  mobile: [chromium, { channel: 'chrome' }, { isMobile: true, hasTouch: true, viewport: { width: 384, height: 854 } }],
};
try {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(browsers)) {
    const [engine, options, device] = browsers[name];
    const browser = await engine.launchPersistentContext('', { ...options, ...device, headless: true });
    try {
      await check(browser);
      console.log(name, 'OK');
    } finally { await browser.close(); }
  }
} finally { server.close(); }
