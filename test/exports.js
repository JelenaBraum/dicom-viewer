// Browser integration audit; provide playwright-core through NODE_PATH.
// Optional BASELINE_BUILD checks an older build on the same isolated origin.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { makeFile } from './fixtures.js';
import { zipEntries, extractEntry } from '../src/zip.js';

const {chromium,firefox,webkit}=createRequire(import.meta.url)('playwright-core');
const production=process.env.TEST_PRODUCTION==='1';
const current=production?'dist':'build/preview', baseline=process.env.BASELINE_BUILD;
let build=current;
const assets=new Map();
for (const dir of [current,baseline].filter(Boolean)) {
  for (const file of readdirSync(dir+'/assets')) assets.set('/assets/'+file,readFileSync(dir+'/assets/'+file));
}
const server=createServer((req,res)=>{
  const data=req.url==='/'?readFileSync(build+'/index.html'):
    ['/assets/LICENSE.txt','/assets/THIRD_PARTY.txt'].includes(req.url)?readFileSync(build+req.url):assets.get(req.url);
  if (!data || req.method!=='GET') return res.writeHead(404).end();
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type',req.url==='/'?'text/html':req.url.endsWith('.js')?'text/javascript':req.url.endsWith('.txt')?'text/plain; charset=utf-8':'text/css');
  res.end(data);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const phantom=[];
for (let z=0;z<8;z++) {
  const values=Array.from({length:16*24},(_,i)=>{
    const x=i%24,y=Math.floor(i/24);
    return x>=4 && x<12 && y>=3 && y<12 && z>=1 && z<7 ? 900 : 0;
  });
  const file=makeFile({study:'2.25.2104',id:`2.25.2104.${z+1}`,rows:16,columns:24,
    imageType:'ORIGINAL\\PRIMARY\\AXIAL',spatial:{position:[0,0,z*3]},date:'20261224',values});
  phantom.push({name:`phantom-${z}.dcm`,mimeType:'application/octet-stream',buffer:Buffer.from(await file.arrayBuffer())});
}
const engines={chrome:[chromium,{channel:'chrome'}],edge:[chromium,{channel:'msedge'}],
  firefox:[firefox,{}],webkit:[webkit,{}],
  mobile:[chromium,{channel:'chrome',isMobile:true,hasTouch:true,viewport:{width:384,height:854}}]};
mkdirSync('local/audit-021',{recursive:true});
try {
  for (const name of process.argv.slice(2).length?process.argv.slice(2):Object.keys(engines)) {
    const [engine,options]=engines[name];
    const context=await engine.launchPersistentContext('',{...options,headless:true,acceptDownloads:true});
    try {
      const issues=[],requests=[];
      await context.route('**/*',route=>{
        const request=route.request();requests.push(request.url());
        if (request.method()==='GET' && (request.url().startsWith(origin+'/') ||
            request.url().startsWith('blob:'+origin+'/'))) return route.continue();
        issues.push('unexpected network request');
        return route.abort();
      });
      const page=await context.newPage();
      page.setDefaultTimeout(30000);
      page.on('pageerror',error=>issues.push(error.message));
      page.on('dialog',dialog=>dialog.accept());
      const ready=()=>page.waitForFunction(()=>!document.querySelector('#files').disabled);
      const load=async dir=>{
        build=dir; await page.goto(origin); await ready();
        assert.equal(await page.locator('#preview-label').count(),dir===current && !production?1:0);
        if(dir===current){
          const version=JSON.parse(readFileSync('package.json','utf8')).version;
          const expected=production?'Vydaná verze':version.includes('-')?'TEST vývojové verze':'TEST vydané verze';
          assert.equal(await page.textContent('#app-version'),`v${version} · ${expected}`);
        }
      };
      const download=async(selector,suffix)=>{
        const [file]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]).catch(async error=>{
          console.error(name,selector,await page.locator('#status').innerText(),issues);
          await page.screenshot({path:`local/audit-021/${name}-export-failure.png`});
          throw error;
        });
        assert.equal(await file.failure(),null);
        assert.ok(file.suggestedFilename().endsWith(suffix),file.suggestedFilename());
        const bytes=readFileSync(await file.path());
        writeFileSync(`local/audit-021/${name}-${suffix}`,bytes);
        return {name:file.suggestedFilename(),bytes};
      };
      await load(current);
      await page.click('#open-help');
      for (const [label, expected] of [['Licence EUPL 1.2','EUROPEAN UNION PUBLIC LICENCE'],['Licence knihoven','dicom-parser 1.8.21']]) {
        const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link',{name:label,exact:true}).click()]);
        await popup.waitForLoadState();
        assert.ok((await popup.locator('body').innerText()).includes(expected));
        await popup.close();
      }
      assert.ok((await page.getByRole('link',{name:'Zdrojové kódy této verze'}).getAttribute('href')).endsWith('/develop'));
      await page.locator('#help').getByRole('button',{name:'Zavřít',exact:true}).click();
      await load(baseline || current);
      await page.setInputFiles('#files',phantom);
      await page.waitForFunction(()=>document.querySelector('#position').textContent==='1 / 8').catch(async error=>{
        console.error(name,await page.locator('#status').innerText(),await page.locator('#codes').inputValue(),issues);
        await page.screenshot({path:`local/audit-021/${name}-import-failure.png`});
        throw error;
      });
      if (baseline) await load(current);
      await page.waitForFunction(()=>document.querySelector('#download-2d-png')?.disabled===false);
      assert.match(await page.locator('.series').innerText(),/2026/);
      const original=await download('#download-2d-png','snimek-00001.png');
      assert.notEqual(original.name,'snimek-00001.png');
      await page.getByText('Název a poznámka',{exact:true}).click();
      await page.getByRole('textbox',{name:'Vlastní název série',exact:true}).fill('Moje rameno');
      await page.getByRole('textbox',{name:'Vlastní poznámka k sérii',exact:true}).fill('Syntetická kontrola');
      await page.getByRole('button',{name:'Uložit popis',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('.series').textContent.includes('Moje rameno'));
      await page.reload(); await ready();
      assert.match(await page.locator('.series').innerText(),/Moje rameno/);
      const png=await download('#download-2d-png','snimek-00001.png');
      assert.equal(png.name,'Moje rameno-snimek-00001.png');
      assert.deepEqual(png.bytes,original.bytes,'Saving a description must preserve the rendered image after reload.');
      assert.equal(png.bytes.readUInt32BE(16),24); assert.equal(png.bytes.readUInt32BE(20),16);
      await page.click('#more'); await page.click('#rotate'); await page.click('#mirror');
      const rotated=await download('#download-2d-png','snimek-00001.png');
      assert.equal(rotated.bytes.readUInt32BE(16),16); assert.equal(rotated.bytes.readUInt32BE(20),24);
      await page.click('#fit');
      const zip=await download('button:has-text("Stáhnout sérii (ZIP PNG)")','snimky.zip');
      assert.equal(zip.name,'Moje rameno-snimky.zip');
      const archive=new Blob([zip.bytes]), entries=await zipEntries(archive);
      assert.equal(entries.filter(entry=>entry.name.endsWith('.png')).length,8);
      for (const entry of entries) await extractEntry(archive,entry); // Includes CRC checks.
      const notes=await download('#export-descriptions','popisy-serii.json');
      assert.equal(JSON.parse(notes.bytes).series[0].note,'Syntetická kontrola');
      await page.click('#mpr');
      const mpr=await download('#download-mpr-png','tri-rezy.png');
      assert.equal(mpr.name,'Moje rameno-tri-rezy.png');
      assert.equal(mpr.bytes.readUInt32BE(16),1616); assert.equal(mpr.bytes.readUInt32BE(20),590);
      await page.click('#close-planes');
      assert.ok(!requests.some(url=>url.includes('/surface-gpu-')),'GPU module must remain lazy in 2D/MPR');
      await page.click('#show3');
      await page.waitForFunction(()=>document.querySelector('#volume-info').textContent.startsWith('3D ·'));
      const volumePng=await download('#download-3d-png','pohled-3d.png');
      await page.selectOption('#backend3','cpu');
      await page.waitForFunction(()=>document.querySelector('#renderer3').textContent==='CPU'&&document.querySelector('#volume-info').textContent.startsWith('3D ·'));
      const cpuVolumePng=await download('#download-3d-png','pohled-3d.png');
      const comparePng=(a,b)=>page.evaluate(async([a,b])=>{
        const decode=async bytes=>{const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const c=canvas.getContext('2d');c.drawImage(bitmap,0,0);bitmap.close();return {width:canvas.width,height:canvas.height,pixels:c.getImageData(0,0,canvas.width,canvas.height).data};};
        const x=await decode(a),y=await decode(b);if(x.width!==y.width||x.height!==y.height)return Infinity;
        let error=0;for(let i=0;i<x.pixels.length;i++)error+=Math.abs(x.pixels[i]-y.pixels[i]);return error/x.pixels.length;
      },[Array.from(a.bytes),Array.from(b.bytes)]);
      const delta=await comparePng(volumePng,cpuVolumePng);
      assert.ok(delta<1,'GPU and CPU volume PNG must match');
      for(const colorMode of ['intensity','rainbow']){
        await page.selectOption('#backend3','auto');await page.selectOption('#color-mode3',colorMode);
        await page.waitForFunction(()=>!document.querySelector('#color-legend3').hidden&&document.querySelector('#volume-info').textContent.startsWith('3D ·'));
        assert.ok(await page.locator('#palette').isDisabled());
        const colored=await download('#download-3d-png','pohled-3d.png');
        assert.equal(colored.bytes.readUInt32BE(20),await page.locator('#projection').evaluate(c=>c.height+70));
        await page.selectOption('#backend3','cpu');await page.waitForFunction(()=>document.querySelector('#renderer3').textContent==='CPU'&&document.querySelector('#volume-info').textContent.startsWith('3D ·'));
        const reference=await download('#download-3d-png','pohled-3d.png');assert.ok(await comparePng(colored,reference)<1);
      }
      await page.check('#transfer-enabled3');
      await page.locator('#transfer-2').evaluate(el=>{el.value='75';});await page.locator('#transfer-2').dispatchEvent('input');
      await page.waitForFunction(()=>document.querySelector('#volume-info').textContent.startsWith('3D ·'));
      const curvePng=await download('#download-3d-png','pohled-3d.png');
      assert.equal(curvePng.bytes.readUInt32BE(20),await page.locator('#projection').evaluate(c=>c.height+170));
      await page.click('#save3');await page.uncheck('#transfer-enabled3');await page.selectOption('#color-mode3','none');await page.waitForFunction(()=>document.querySelector('#color-legend3').hidden);
      await page.click('#load3');await page.waitForFunction(()=>!document.querySelector('#color-legend3').hidden);
      assert.equal(await page.inputValue('#color-mode3'),'rainbow');
      assert.ok(await page.locator('#transfer-enabled3').isChecked());assert.equal(await page.inputValue('#transfer-2'),'75');
      await page.screenshot({path:`local/audit-021/${name}-colours.png`});
      await page.selectOption('#backend3','auto');await page.selectOption('#mode3','surface');
      await page.waitForFunction(()=>!document.querySelector('#download-stl').disabled);
      assert.match(await page.locator('#renderer3').innerText(),/^(GPU · WebGL2|CPU)/);
      await page.selectOption('#backend3','cpu');
      await page.waitForFunction(()=>document.querySelector('#renderer3').textContent==='CPU'&&!document.querySelector('#download-stl').disabled);
      await page.selectOption('#backend3','auto');
      await page.waitForFunction(()=>document.querySelector('#renderer3').textContent!=='CPU'&&!document.querySelector('#download-stl').disabled);
      assert.ok(await page.locator('#color-legend3').isVisible());
      assert.ok(await page.locator('#palette').isDisabled());
      assert.ok(await page.locator('#transfer3').isHidden());
      const stl=await download('#download-stl','model-3d.stl');
      const glb=await download('#download-glb','model-3d.glb');
      assert.equal(stl.name,'Moje rameno-model-3d.stl'); assert.equal(glb.name,'Moje rameno-model-3d.glb');
      assert.ok(stl.bytes.readUInt32LE(80)>0);
      assert.equal(stl.bytes.length,84+50*stl.bytes.readUInt32LE(80));
      assert.equal(glb.bytes.readUInt32LE(8),glb.bytes.length);
      await download('#download-3d-png','pohled-3d.png');
      await page.waitForSelector('#navigator3:not([hidden])');
      const projection=page.locator('#projection');
      const proportions=()=>projection.evaluate(c=>{
        const bounds=c.getBoundingClientRect();return Math.abs(c.width/c.height-bounds.width/bounds.height);
      });
      await page.waitForFunction(()=>{
        const c=document.querySelector('#projection'),r=c.getBoundingClientRect();
        return Math.abs(c.width/c.height-r.width/r.height)<0.03;
      });
      assert.ok(await proportions()<0.03,'3D framebuffer must match the viewport');
      const rectX=()=>page.locator('#nav-rect3').getAttribute('x');
      const originalRect=await rectX();
      const originalView=await download('#download-3d-png','pohled-3d.png');
      await page.click('#pan-right3');
      await page.waitForFunction(x=>document.querySelector('#nav-rect3').getAttribute('x')!==x,originalRect);
      const shiftedView=await download('#download-3d-png','pohled-3d.png');
      assert.notDeepEqual(shiftedView.bytes,originalView.bytes);
      const movedStl=await download('#download-stl','model-3d.stl');
      assert.deepEqual(movedStl.bytes,stl.bytes,'Moving the camera must not crop the exported model');
      await page.click('#pan3');
      assert.equal(await page.getAttribute('#pan3','aria-pressed'),'true');
      const bounds=await projection.boundingBox(),beforeDrag=await rectX();
      await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
      await page.mouse.down();await page.mouse.move(bounds.x+bounds.width/2+30,bounds.y+bounds.height/2,{steps:4});await page.mouse.up();
      await page.waitForFunction(x=>document.querySelector('#nav-rect3').getAttribute('x')!==x,beforeDrag);
      await page.click('#fit3');
      assert.equal(await page.inputValue('#zoom3'),'100');
      const nav=page.locator('#nav-map3');
      await nav.click({position:{x:105,y:72}});
      await page.waitForFunction(()=>{
        const r=document.querySelector('#nav-rect3');return Number(r.getAttribute('x'))+Number(r.getAttribute('width'))/2>80;
      });
      const savedRect=await rectX();
      await page.click('#save3');await page.click('#fit3');await page.click('#load3');
      await page.waitForFunction(x=>document.querySelector('#nav-rect3').getAttribute('x')===x,savedRect);
      await page.click('#fit3');await page.click('#rotate3');
      const viewport=page.viewportSize();
      await page.setViewportSize({width:1100,height:800});
      await page.waitForFunction(()=>{
        const c=document.querySelector('#projection'),r=c.getBoundingClientRect();
        return Math.abs(c.width/c.height-r.width/r.height)<0.02;
      });
      await page.locator('#zoom3').evaluate(el=>{el.value=250;el.dispatchEvent(new Event('input',{bubbles:true}));});
      await page.waitForFunction(()=>Number(document.querySelector('#nav-rect3').getAttribute('height'))<60);
      await page.screenshot({path:`local/audit-021/${name}-navigation.png`});
      await page.setViewportSize(viewport);
      await page.click('#fit3');
      await page.click('#make-mask');
      await page.waitForSelector('#mask-layer');
      await download('#download-2d-png','snimek-00001.png');
      // Move to an interior slice so the generated mask is present.
      await page.click('#next');
      await page.waitForFunction(()=>document.querySelector('#position').textContent==='2 / 8');
      await download('#download-2d-png','snimek-00002.png');
      await page.click('#mpr'); await page.check('#mpr-mask');
      const masked=await download('#download-mpr-png','tri-rezy.png');
      assert.notDeepEqual(masked.bytes,mpr.bytes);
      await page.click('#close-planes'); await page.click('#drop-mask');
      if (baseline) {
        await load(baseline);
        assert.equal(await page.locator('.series').count(),1);
        await page.click('#next');
        await load(current);
        assert.match(await page.locator('.series').innerText(),/Moje rameno/);
      }
      await page.click('#clear');
      await page.waitForFunction(()=>!document.querySelector('.study'));
      await page.reload(); await ready();
      assert.equal(await page.locator('.study').count(),0);
      const xray=makeFile({study:'2.25.2105',id:'2.25.2105.1',modality:'DX'});
      await page.setInputFiles('#files',{name:'synthetic-xray.dcm',mimeType:'application/octet-stream',
        buffer:Buffer.from(await xray.arrayBuffer())});
      await page.waitForFunction(()=>document.querySelector('#position').textContent==='1 / 1');
      const radiograph=await download('#download-2d-png','snimek-00001.png');
      assert.equal(radiograph.bytes.readUInt32BE(16),2);
      assert.equal(radiograph.bytes.readUInt32BE(20),2);
      await page.click('#clear');
      await page.waitForFunction(()=>!document.querySelector('.study'));
      assert.deepEqual(issues,[]);
      console.log(name,'exports, notes, masks, reload, deletion and network OK');
    } finally { await context.close(); }
  }
} finally { server.close(); }
