// Browser audit of the actual built worker, using synthetic data only.
import {createServer} from 'node:http';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium,firefox,webkit}=createRequire(import.meta.url)('playwright-core');
const build=process.env.GPU_BUILD||'build/preview',assets=new Map(readdirSync(build+'/assets').map(n=>['/assets/'+n,readFileSync(build+'/assets/'+n)]));
const workerPath=[...assets.keys()].find(n=>n.includes('/volume-worker-'));
const server=createServer((req,res)=>{
  if(req.url==='/')return res.setHeader('Content-Type','text/html').end('<!doctype html><title>Synthetic GPU audit</title>');
  const data=assets.get(req.url);if(!data||req.method!=='GET')return res.writeHead(404).end();
  res.setHeader('Content-Type',req.url.endsWith('.js')?'text/javascript':'text/plain');res.end(data);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
mkdirSync('local/volume-gpu-audit',{recursive:true});
const engines={chrome:[chromium,{channel:'chrome'}],edge:[chromium,{channel:'msedge'}],firefox:[firefox,{}],webkit:[webkit,{}],mobile:[chromium,{channel:'chrome',isMobile:true,hasTouch:true,viewport:{width:384,height:854}}]};
try{
 for(const name of process.argv.slice(2).length?process.argv.slice(2):Object.keys(engines)){
  const [engine,options]=engines[name],context=await engine.launchPersistentContext('',{...options,headless:true});
  try{
   const page=await context.newPage();await page.goto(origin);
   const result=await page.evaluate(async({url})=>{
    const makeWorker=(disabled=false,limit=0)=>{
     const script=`const contexts=[],stats={uploads:0,deletes:0,targets:0};if(typeof OffscreenCanvas!=='undefined'){const get=OffscreenCanvas.prototype.getContext;OffscreenCanvas.prototype.getContext=function(type,...args){if(${disabled}&&type==='webgl2')return null;const c=get.call(this,type,...args);if(type==='webgl2'&&c){if(${limit}){const param=c.getParameter;c.getParameter=function(p){return p===c.MAX_3D_TEXTURE_SIZE?${limit}:param.call(this,p);};}contexts.push(c);for(const name of ['texImage3D','texSubImage3D','deleteTexture','renderbufferStorage']){const fn=c[name];c[name]=function(...args){stats[name==='deleteTexture'?'deletes':name==='renderbufferStorage'?'targets':'uploads']++;return fn.apply(this,args);};}}return c;};}
      await import(${JSON.stringify(url)});const handle=self.onmessage;self.onmessage=e=>{if(e.data.auditStats){self.postMessage({stats});}else if(e.data.auditLoss){for(const c of contexts)c.getExtension('WEBGL_lose_context')?.loseContext();setTimeout(()=>self.postMessage({auditLost:true}),40);}else handle(e);};self.postMessage({auditReady:true});`;
     const blob=URL.createObjectURL(new Blob([script],{type:'text/javascript'})),w=new Worker(blob,{type:'module'});
     const ready=new Promise((r,j)=>{w.onmessage=e=>{if(e.data.auditReady)r();};w.onerror=j;});
     let id=0;
     return {ready,send(data){return new Promise((r,j)=>{const timeout=setTimeout(()=>j(new Error('Worker timeout')),60000);w.onmessage=e=>{if(e.data.guide)return;clearTimeout(timeout);r(e.data);};w.onerror=e=>{clearTimeout(timeout);j(new Error(e.message));};w.postMessage({...data,id:++id});});},close(){w.terminate();URL.revokeObjectURL(blob);}};
    };
    const w=makeWorker();await w.ready;

    const size=[32,26,20],extent=[48,26,60],data=new Uint8Array(32*26*20),mask=new Uint8Array(data.length);
    for(let z=0;z<20;z++)for(let y=0;y<26;y++)for(let x=0;x<32;x++){
     const p=x+32*(y+26*z),r=Math.hypot((x-16)/12,(y-13)/9,(z-10)/7);
     data[p]=r<1?Math.round(230*(1-r*.6)):0;
     if(x>13&&x<18&&y>19&&y<23&&z>8&&z<12)mask[p]=255;
    }
    const original={size,extent,data,mask};
    const base={surface:false,yaw:.31,pitch:.2,zoom:1.6,panX:0,panY:0,aspect:1.7,color:'ivory',threshold:70,opacity:12,crop:[0,100,0,100,0,100],overlay:false};
    function compare(a,b){
     if(a.width!==b.width||a.height!==b.height)throw new Error('Dimensions differ');
     let error=0,alphaError=0,bad=0,max=0;
     for(let i=0;i<a.rgba.length;i+=4){
      const x=a.rgba[i+3]/255,y=b.rgba[i+3]/255;let worst=Math.abs(a.rgba[i+3]-b.rgba[i+3]);alphaError+=worst;
      for(let c=0;c<3;c++){const d=Math.abs(a.rgba[i+c]*x-b.rgba[i+c]*y);error+=d;worst=Math.max(worst,d);}
      if(worst>8)bad++;max=Math.max(max,worst);
     }
     const pixels=a.width*a.height;return{mean:error/(pixels*3),alpha:alphaError/pixels,bad:bad/pixels,max};
    }
    const cases=[
     {name:'fine',settings:{}},
     {name:'transfer-default',settings:{transfer:[0,0,0,0,0]}},
     {name:'transfer-clear',settings:{transfer:[100,100,100,100,100]}},
     {name:'transfer-band',settings:{transfer:[100,100,0,100,100],colorMode:'rainbow'}},
     {name:'transfer-mask',settings:{transfer:[100,100,100,100,100],overlay:true,colorMode:'intensity'}},
     {name:'transfer-signed',settings:{transfer:[0,100,50,0,100]},volume:{...original,data:Int16Array.from(data,v=>v*20-1600),gain:.05,bias:80}},
     {name:'blue-yellow',settings:{colorMode:'intensity'}},{name:'rainbow',settings:{colorMode:'rainbow'}},
     {name:'colored-mask',settings:{colorMode:'rainbow',overlay:true}},
     {name:'colored-crop',settings:{colorMode:'intensity',crop:[20,80,10,90,15,85],zoom:2}},
     {name:'colored-signed',settings:{colorMode:'rainbow'},volume:{...original,data:Int16Array.from(data,v=>v*20-1600),gain:.05,bias:80}},{name:'tiled-output',settings:{zoom:3},side:640},{name:'nearest-preview',settings:{},side:128},
     {name:'axis-front',settings:{yaw:0,pitch:0}},{name:'axis-side',settings:{yaw:Math.PI/2,pitch:0}},
     {name:'axis-head',settings:{pitch:Math.PI/2,yaw:0}},
     {name:'crop-pan',settings:{crop:[15,70,20,90,10,75],panX:.12,panY:-.1,zoom:2}},
     {name:'ice-transparent',settings:{color:'ice',opacity:1,threshold:0}},
     {name:'copper-opaque',settings:{color:'copper',opacity:90,threshold:20}},
     {name:'mask-behind',settings:{overlay:true,opacity:90,threshold:20,yaw:0,pitch:0}},
     {name:'mask-alone',settings:{overlay:true,threshold:254}},
     {name:'empty',settings:{threshold:254}},{name:'offscreen',settings:{panX:1,panY:1}},
     {name:'signed16',settings:{color:'gray'},volume:{...original,data:Int16Array.from(data,v=>v*20-1600),gain:.05,bias:80}},
     {name:'unsigned16',settings:{overlay:true},volume:{...original,data:Uint16Array.from(data,v=>v*200+1000),gain:.005,bias:-5}},
     {name:'signed-extremes',settings:{},volume:{...original,data:Int16Array.from(data,v=>v>128?32767:-32768),gain:255/65535,bias:32768*255/65535}},
     {name:'unsigned-extremes',settings:{},volume:{...original,data:Uint16Array.from(data,v=>v>128?65535:0),gain:255/65535}},
     {name:'negative-gain',settings:{color:'gray'},volume:{...original,data:Int16Array.from(data,v=>v*20-1600),gain:-.05,bias:175}},
     {name:'single-slice',settings:{},volume:{size:[32,26,1],extent:[48,26,3],data:data.slice(32*26*10,32*26*11)}}
    ];
    const results=[];
    for(const entry of cases){
     const view={...base,...entry.settings},volume=entry.volume||original,side=entry.side||192;
     const cpu=await w.send({next:volume,view:{...view,backend:'cpu'},side,overview:true});
     const gpu=await w.send({view:{...view,backend:'auto'},side,overview:true});
     if(cpu.error||gpu.error)throw new Error('Render error');
     results.push({name:entry.name,backend:gpu.backend,...compare(cpu,gpu)});
    }
    await w.send({next:original,view:base,side:192,overview:true});
    const cachedBefore=await w.send({auditStats:true});
    await w.send({view:{...base,yaw:1.2,opacity:20,overlay:true},side:192,overview:true});
    const cachedAfter=await w.send({auditStats:true});
    await w.send({view:{...base,backend:'cpu'},side:192});
    const released=await w.send({auditStats:true});
    // Mode switches must release/recreate resources without changing the image.
    const surface={...base,surface:true,upper:255,smooth:1,clean:false,seed:null,point:null};
    await w.send({next:original,view:surface,side:192});
    const back=await w.send({view:base,side:192});
    await w.send({auditLoss:true});const fallback=await w.send({view:base,side:192});w.close();
    const unsupported=makeWorker(true);await unsupported.ready;const missing=await unsupported.send({next:original,view:base,side:128});unsupported.close();
    const limited=makeWorker(false,16);await limited.ready;
    const oversized=await limited.send({next:original,view:base,side:128});
    const recovered=await limited.send({next:{size:[8,8,8],extent:[8,8,8],data:new Uint8Array(512).fill(150)},view:base,side:128});limited.close();
    return{capacity:oversized.backend,recovered:recovered.backend,cache:{before:cachedBefore.stats,after:cachedAfter.stats,released:released.stats},cases:results,switched:compare(back,fallback),lostBackend:fallback.backend,unsupportedBackend:missing.backend};
   },{url:origin+workerPath});
   assert.ok(result.cases.every(c=>c.mean<0.05&&c.alpha<0.05&&c.max<=2),JSON.stringify(result));
   if(['chrome','edge'].includes(name)){assert.ok(result.cases.every(c=>c.backend==='gpu'),'Expected a real GPU comparison');
    assert.equal(result.capacity,'cpu');assert.equal(result.recovered,'gpu');assert.ok(result.cache.before.uploads>0);assert.equal(result.cache.before.uploads,result.cache.after.uploads);assert.equal(result.cache.before.targets,result.cache.after.targets);
    assert.ok(result.cache.released.deletes>result.cache.after.deletes);}
   assert.ok(result.switched.mean<0.05&&result.switched.max<=2);
   assert.equal(result.lostBackend,'cpu');assert.equal(result.unsupportedBackend,'cpu');
   writeFileSync(`local/volume-gpu-audit/${name}.json`,JSON.stringify(result,null,2));console.log(name,JSON.stringify(result));
  }finally{await context.close();}
 }
}finally{server.close();}
