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
mkdirSync('local/gpu-audit',{recursive:true});
const engines={chrome:[chromium,{channel:'chrome'}],edge:[chromium,{channel:'msedge'}],firefox:[firefox,{}],webkit:[webkit,{}],mobile:[chromium,{channel:'chrome',isMobile:true,hasTouch:true,viewport:{width:384,height:854}}]};
try{
 for(const name of process.argv.slice(2).length?process.argv.slice(2):Object.keys(engines)){
  const [engine,options]=engines[name],context=await engine.launchPersistentContext('',{...options,headless:true});
  try{
   const page=await context.newPage();await page.goto(origin);
   const result=await page.evaluate(async({url})=>{
    const makeWorker=(disabled=false)=>{
     const script=`const contexts=[],stats={uploads:0,updates:0,deletes:0};if(typeof OffscreenCanvas!=='undefined'){const get=OffscreenCanvas.prototype.getContext;OffscreenCanvas.prototype.getContext=function(type,...args){if(${disabled}&&type==='webgl2')return null;const c=get.call(this,type,...args);if(type==='webgl2'&&c){contexts.push(c);for(const [name,key] of [['bufferData','uploads'],['bufferSubData','updates'],['deleteBuffer','deletes']]){const original=c[name];c[name]=function(...args){stats[key]++;return original.apply(this,args);};}}return c;};}
      await import(${JSON.stringify(url)});const handle=self.onmessage;self.onmessage=e=>{if(e.data.auditStats){self.postMessage({stats});}else if(e.data.auditLoss){for(const c of contexts)c.getExtension('WEBGL_lose_context')?.loseContext();setTimeout(()=>self.postMessage({auditLost:true}),40);}else handle(e);};self.postMessage({auditReady:true});`;
     const blob=URL.createObjectURL(new Blob([script],{type:'text/javascript'})),w=new Worker(blob,{type:'module'});
     const ready=new Promise((r,j)=>{w.onmessage=e=>{if(e.data.auditReady)r();};w.onerror=j;});
     let id=0;
     return {ready,send(data){return new Promise((r,j)=>{const timeout=setTimeout(()=>j(new Error('Worker timeout')),60000);w.onmessage=e=>{if(e.data.guide)return;clearTimeout(timeout);r(e.data);};w.onerror=e=>{clearTimeout(timeout);j(new Error(e.message));};w.postMessage({...data,id:++id});});},close(){w.terminate();URL.revokeObjectURL(blob);}};
    };
    const w=makeWorker();await w.ready;
    const volume={size:[40,30,24],extent:[80,30,72],data:new Uint8Array(40*30*24),mask:new Uint8Array(40*30*24)};
    for(let z=3;z<21;z++)for(let y=4;y<26;y++)for(let x=3;x<37;x++){
     const p=x+40*(y+30*z);if(x<17||x>23){volume.data[p]=200;volume.mask[p]=x<17?255:0;}
    }
    const base={surface:true,yaw:0.31,pitch:0.2,zoom:1.6,panX:0,panY:0,aspect:1.7,color:'ivory',threshold:100,upper:255,crop:[0,100,0,100,0,100],clean:false,smooth:0,seed:null,point:null};
    const send=(view,extra={})=>w.send({view,side:192,overview:true,...extra});
    let first=await send(base,{next:volume});
    if(first.error)throw new Error('Surface failed');
    const comparisons=[];
    function compare(a,b){
     if(a.width!==b.width||a.height!==b.height)throw new Error('Dimensions differ');
     let intersection=0,union=0,error=0,channels=0;
     for(let i=0;i<a.rgba.length;i+=4){const x=a.rgba[i+3]>0,y=b.rgba[i+3]>0;if(x||y)union++;if(x&&y){intersection++;for(let c=0;c<3;c++){error+=Math.abs(a.rgba[i+c]-b.rgba[i+c]);channels++;}}}
     return{silhouette:union?intersection/union:1,colour:channels?error/channels:0};
    }
    for(const settings of [{},{colorMode:'intensity'},{colorMode:'rainbow',smooth:2},{colorMode:'rainbow',fromMask:true,smooth:2},{colorMode:'intensity',crop:[20,80,10,90,0,100]},{color:'ice',yaw:1,pitch:-0.5,panX:0.15,panY:-0.07,zoom:2},
      {color:'copper',crop:[20,80,10,90,0,100],smooth:1},{color:'gray',fromMask:true,threshold:127,smooth:2},{panX:1,panY:1}]){
     const view={...base,...settings};const cpu=await send({...view,backend:'cpu'}),gpu=await send({...view,backend:'auto'});
     comparisons.push(compare(cpu,gpu));
    }
    const gradient={...volume,data:Uint8Array.from(volume.data,(v,i)=>v?100+(i%40)*3:0)};
    const tinted={...base,fromMask:true,threshold:127,smooth:2,colorMode:'rainbow'};
    const gcpu=await send({...tinted,backend:'cpu'},{next:gradient}),ggpu=await send({...tinted,backend:'auto'});comparisons.push(compare(gcpu,ggpu));
    const cachedBefore=await w.send({auditStats:true});await send({...tinted,yaw:.7,backend:'auto'});const cachedAfter=await w.send({auditStats:true});
    await send({...tinted,colorMode:'intensity',backend:'auto'});const changedPalette=await w.send({auditStats:true});
    await send({...base,backend:'cpu'},{next:volume});const released=await w.send({auditStats:true});const before=await w.send({exportModel:'stl'});
    await send({...base,backend:'auto',colorMode:'rainbow'});const after=await w.send({exportModel:'stl'});
    const a=new Uint8Array(await before.blob.arrayBuffer()),b=new Uint8Array(await after.blob.arrayBuffer());
    const sameModel=a.length===b.length&&a.every((v,i)=>v===b[i]);
    const picks=[];
    // Choose an interior foreground pixel in the displayed frame, then compare
    // the selected native seed across both backends and a shifted camera.
    for(const backend of ['cpu','auto']){
     const view={...base,backend,panX:0.12};const frame=await send(view);
     let pixel=0;for(let i=0;i<frame.width*frame.height;i++){if(frame.rgba[i*4+3]&&i%frame.width>4){pixel=i;break;}}
     const picked=await send({...view,point:[(pixel%frame.width+0.5)/frame.width,(Math.floor(pixel/frame.width)+0.5)/frame.height]});picks.push(picked.seed);
    }
    await w.send({auditLoss:true});const fallback=await send(base);w.close();
    const unsupported=makeWorker(true);await unsupported.ready;const missing=await unsupported.send({next:volume,view:base,side:128});unsupported.close();
    return{cache:{before:cachedBefore.stats,after:cachedAfter.stats,palette:changedPalette.stats,released:released.stats},backend:first.backend,comparisons,sameModel,picks,lostBackend:fallback.backend,unsupportedBackend:missing.backend};
   },{url:origin+workerPath});
   assert.ok(result.comparisons.every(c=>c.silhouette>0.995&&c.colour<1));
   if(result.backend==='gpu'){assert.deepEqual(result.cache.before,result.cache.after);assert.equal(result.cache.palette.uploads,result.cache.after.uploads);assert.ok(result.cache.palette.updates>result.cache.after.updates);assert.ok(result.cache.released.deletes>result.cache.palette.deletes);}
   assert.ok(result.sameModel);assert.notEqual(result.picks[0],null);assert.notEqual(result.picks[0],undefined);assert.equal(result.picks[0],result.picks[1]);
   assert.equal(result.lostBackend,'cpu');assert.equal(result.unsupportedBackend,'cpu');
   writeFileSync(`local/gpu-audit/${name}.json`,JSON.stringify(result,null,2));console.log(name,JSON.stringify(result));
  }finally{await context.close();}
 }
}finally{server.close();}
