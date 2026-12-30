import { WebGLRenderer, Scene, Camera, Mesh, BufferGeometry, InterleavedBuffer,
  InterleavedBufferAttribute, ShaderMaterial, DoubleSide, NoBlending, Vector2, Vector4, Vector3 } from 'three';
import { cameraFrame } from './camera3.js';

export const gpuGeometryBudget = 64 * 1024 * 1024;

// Rendering only: the worker retains the original mesh for picking and export.
export function createSurfaceGpu() {
  const canvas = new OffscreenCanvas(1,1);
  const renderer = new WebGLRenderer({canvas,alpha:true,antialias:false,preserveDrawingBuffer:false});
  const gl=renderer.getContext();
  let lost=false, failed=false, model=null, pixels=new Uint8Array(0);
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;});
  renderer.debug.onShaderError=()=>{failed=true;};
  renderer.setPixelRatio(1);
  renderer.setClearColor(0,0);
  const uniforms={angles:{value:new Vector2()},frame:{value:new Vector4()},
    target:{value:new Vector2()},diagonal:{value:1},colour:{value:new Vector3()}};
  const material=new ShaderMaterial({uniforms,side:DoubleSide,blending:NoBlending,
    vertexShader:`uniform vec2 angles; uniform vec4 frame; uniform vec2 target;
      uniform float diagonal; varying float light;
      void main(){
        float c=cos(angles.x),s=sin(angles.x),a=cos(angles.y),h=sin(angles.y);
        float m=-s*position.x+c*position.y;
        float x=c*position.x+s*position.y,y=h*m+a*position.z,d=a*m-h*position.z;
        gl_Position=vec4(2.0*frame.z*(x-target.x)/frame.x,
          -2.0*frame.z*(y-target.y)/frame.y,d/diagonal,1.0);
        float n=-s*normal.x+c*normal.y;
        float horizontal=c*normal.x+s*normal.y,vertical=h*n+a*normal.z,facing=h*normal.z-a*n;
        float key=max(0.0,-0.38*horizontal-0.48*vertical+0.79*facing);
        float fill=max(0.0,0.8*horizontal-0.2*vertical+0.45*facing);
        float highlight=max(0.0,-0.2*horizontal-0.25*vertical+0.945*facing);
        light=0.16+0.70*key+0.19*fill+0.13*pow(highlight,20.0);
      }`,
    fragmentShader:`uniform vec3 colour; varying float light;
      void main(){gl_FragColor=vec4(colour*light,1.0);}`});
  const scene=new Scene(),camera=new Camera(),object=new Mesh(new BufferGeometry(),material);
  object.frustumCulled=false;
  scene.add(object);
  function clear() {
    object.geometry.dispose();object.geometry=new BufferGeometry();model=null;
  }
  function render(next,volume,view,side) {
    if (lost || failed || gl.isContextLost()) throw new Error('GPU unavailable');
    if (next.count*24>gpuGeometryBudget) return null;
    if (model!==next) {
      clear();
      const data=new Float32Array(next.count*6);
      let offset=0;
      for (const chunk of next.chunks) {
        const n=Math.min(chunk.length,data.length-offset);
        data.set(chunk.subarray(0,n),offset);offset+=n;
      }
      const buffer=new InterleavedBuffer(data,6);
      object.geometry.setAttribute('position',new InterleavedBufferAttribute(buffer,3,0));
      object.geometry.setAttribute('normal',new InterleavedBufferAttribute(buffer,3,3));
      model=next;
    }
    const f=cameraFrame(volume.extent,view,side),{width,height}=f;
    if (canvas.width!==width || canvas.height!==height) renderer.setSize(width,height,false);
    uniforms.angles.value.set(view.yaw,view.pitch);
    uniforms.frame.value.set(width,height,f.scale,0);
    uniforms.target.value.set(f.targetX,f.targetY);
    uniforms.diagonal.value=Math.hypot(...volume.extent);
    uniforms.colour.value.fromArray({ivory:[255,220,178],ice:[132,221,255],gray:[238,241,245],copper:[255,145,98]}[view.color]).multiplyScalar(1/255);
    renderer.render(scene,camera);
    if (pixels.length!==width*height*4) pixels=new Uint8Array(width*height*4);
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if (lost || failed || gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw new Error('GPU render failed');
    const rgba=new Uint8ClampedArray(pixels.length),row=width*4;
    for (let y=0;y<height;y++) rgba.set(pixels.subarray((height-1-y)*row,(height-y)*row),y*row);
    return {rgba,width,height};
  }
  return {render,clear,dispose(){clear();material.dispose();renderer.dispose();renderer.forceContextLoss();pixels=new Uint8Array(0);}};
}
