import {validTransfer,drawTransfer} from './transfer.js';
// Original palettes, generated locally. Lab uses a D65 reference white.
const cache=new Map();
export const colorModes=['none','intensity','rainbow'];
export function colorScale(mode){
  if(!['intensity','rainbow'].includes(mode))return null;
  if(cache.has(mode))return cache.get(mode);
  const out=new Uint8Array(1024),clamp=x=>Math.max(0,Math.min(1,x));
  for(let i=0;i<256;i++){
    const t=i/255;let rgb;
    if(mode==='rainbow'){
      const h=4*(1-t),k=Math.floor(h),f=h-k,p=.095,q=.95*(1-.9*f),u=.95*(1-.9*(1-f));
      rgb=[[.95,u,p],[q,.95,p],[p,.95,u],[p,q,.95],[u,p,.95],[.95,p,q]][k%6];
    }else{
      const y=(25+65*t+16)/116,x=y-5/500,z=y-(-15+60*t)/200;
      const inv=v=>v>6/29?v**3:3*(6/29)**2*(v-4/29);
      const X=.95047*inv(x),Y=inv(y),Z=1.08883*inv(z);
      const gamma=v=>v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055;
      rgb=[3.2404542*X-1.5371385*Y-.4985314*Z,-.969266*X+1.8760108*Y+.041556*Z,.0556434*X-.2040259*Y+1.0572252*Z].map(gamma);
    }
    for(let c=0;c<3;c++)out[4*i+c]=Math.round(255*clamp(rgb[c]));out[4*i+3]=255;
  }
  cache.set(mode,out);return out;
}
export function drawColorLegend(canvas,mode){
  const colors=colorScale(mode);if(!colors)return;
  const c=canvas.getContext('2d'),w=canvas.width;
  c.fillStyle='#101c25';c.fillRect(0,0,w,70);c.fillStyle='#edf4f7';c.font='12px system-ui';c.textAlign='left';
  c.fillText('Zobrazovací škála · '+(mode==='rainbow'?'Duha':'Modrožlutá'),10,17,w-20);
  for(let i=0;i<256;i++){c.fillStyle=`rgb(${colors[4*i]},${colors[4*i+1]},${colors[4*i+2]})`;c.fillRect(10+i*(w-20)/256,25,Math.ceil((w-20)/256),16);}
  c.fillStyle='#edf4f7';c.fillText('0',10,57);c.textAlign='center';c.fillText('128',w/2,57);c.textAlign='right';c.fillText('255',w-10,57);
}
export function withColorLegend(source,mode,transfer){
  const color=!!colorScale(mode),custom=validTransfer(transfer);
  if(!color&&!custom)return source;
  const result=document.createElement('canvas');result.width=source.width;result.height=source.height+(color?70:0)+(custom?100:0);
  const c=result.getContext('2d');c.drawImage(source,0,0);
  const legend=document.createElement('canvas');legend.width=source.width;legend.height=70;
  if(color){drawColorLegend(legend,mode);c.drawImage(legend,0,source.height);}
  if(custom){legend.height=100;drawTransfer(legend,transfer);c.drawImage(legend,0,source.height+(color?70:0));}
  return result;
}
