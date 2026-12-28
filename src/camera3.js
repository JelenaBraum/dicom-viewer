// Keep roughly side² pixels while matching the available viewport.
export function frameSize(side, aspect = 1) {
  const ratio = Number.isFinite(aspect) && aspect>0 ? aspect : 1;
  const height=Math.min(side/Math.sqrt(ratio),4096/ratio,4096);
  return { width: Math.max(1, Math.round(height*ratio)),
    height: Math.max(1, Math.round(height)) };
}

export const panLimit = value => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;

export function cameraFrame(extent, view, side) {
  const {width,height}=frameSize(side,view.aspect);
  const diagonal=Math.hypot(...extent);
  const scale=Math.min(width,height)*view.zoom/diagonal;
  return {width,height,scale,unit:1/scale,
    targetX:panLimit(view.panX)*diagonal,targetY:panLimit(view.panY)*diagonal};
}

// Coordinates in the full-model overview (zoom 1, centred, square).
export function overviewRect(view) {
  const {width,height}=frameSize(512,view.aspect);
  const scale=Math.min(width,height)*view.zoom;
  return {x:0.5+panLimit(view.panX)-width/scale/2,
    y:0.5+panLimit(view.panY)-height/scale/2,width:width/scale,height:height/scale};
}
