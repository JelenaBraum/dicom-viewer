export const transferStops=[0,64,128,192,255];
export function validTransfer(value){
  return Array.isArray(value)&&value.length===5&&value.every(v=>Number.isFinite(v)&&v>=0&&v<=100);
}
// User values are extra transparency percentages, multiplying extinction.
export function transmissionWeight(value,intensity){
  if(!validTransfer(value))return 1;
  const x=Math.max(0,Math.min(255,intensity));
  let k=0;while(k<3&&x>transferStops[k+1])k++;
  const t=(x-transferStops[k])/(transferStops[k+1]-transferStops[k]);
  return 1-((1-t)*value[k]+t*value[k+1])/100;
}
export function opacityTable(view,step){
  return Float32Array.from({length:256},(_,v)=>1-Math.exp(-Math.max(0,v-view.threshold)*view.opacity*step*transmissionWeight(view.transfer,v)/9000));
}
export function drawTransfer(canvas,value){
  const c=canvas.getContext('2d'),w=canvas.width;
  c.fillStyle='#101c25';c.fillRect(0,0,w,100);c.fillStyle='#edf4f7';c.font='12px system-ui';
  c.fillText('Dodatečná průhlednost (%)',10,16,w-20);
  c.strokeStyle='#5ed8c2';c.beginPath();
  transferStops.forEach((v,i)=>{const x=10+v/255*(w-20),y=72-value[i]*.45;i?c.lineTo(x,y):c.moveTo(x,y);});c.stroke();
  c.fillText('100',10,30);c.fillText('0',10,73);
  c.fillText('Intenzita 0 → 255',10,94,w-20);
}
