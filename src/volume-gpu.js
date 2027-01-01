import {opacityTable} from './transfer.js';
import {colorScale} from './color-scale.js';
import {Data3DTexture, DataTexture, RedIntegerFormat, RedFormat, RGBAFormat, UnsignedByteType,
  UnsignedShortType, ShortType, FloatType, NearestFilter, ShaderMaterial, GLSL3,
  Mesh, PlaneGeometry, NoBlending, Vector2, Vector3} from 'three';
import {cameraFrame} from './camera3.js';

// Native integer textures avoid an expanded float copy of the complete study.
export const gpuVolumeBudget=192*1024*1024;
export function createVolumePass(maxSize) {
  let source=null, voxels, mask, alphaKey, colorKey;
  const colorMap=new DataTexture(new Uint8Array(1024),256,1,RGBAFormat,UnsignedByteType);
  colorMap.minFilter=colorMap.magFilter=NearestFilter;colorMap.needsUpdate=true;
  const alpha=new DataTexture(new Float32Array(256),256,1,RedFormat,FloatType);
  alpha.minFilter=alpha.magFilter=NearestFilter;
  const uniforms={colorMap:{value:colorMap},colored:{value:false},voxels:{value:null},mask:{value:null},alphas:{value:alpha},grid:{value:new Vector3()},
    spacing:{value:new Vector3()},right:{value:new Vector3()},down:{value:new Vector3()},direction:{value:new Vector3()},
    lower:{value:new Vector3()},upper:{value:new Vector3()},resolution:{value:new Vector2()},target:{value:new Vector2()},
    unit:{value:1},stepSize:{value:1},gain:{value:1},bias:{value:0},threshold:{value:0},fine:{value:true},overlay:{value:false},colour:{value:new Vector3()}};
  const material=new ShaderMaterial({glslVersion:GLSL3,uniforms,blending:NoBlending,depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader:`precision highp float; precision highp int;
      #ifdef SIGNED_DATA
      uniform highp isampler3D voxels;
      #else
      uniform highp usampler3D voxels;
      #endif
      uniform highp usampler3D mask;
      uniform sampler2D alphas,colorMap; uniform bool colored;
      uniform vec3 grid,spacing,right,down,direction,lower,upper,colour;
      uniform vec2 resolution,target;
      uniform float unit,stepSize,gain,bias,threshold;
      uniform bool fine,overlay;
      out vec4 outColour;
      float raw(ivec3 p){return float(texelFetch(voxels,p,0).r);}
      float sampleAt(vec3 p){
        p=clamp(p-0.5,vec3(0.0),grid-1.0);
        ivec3 a=ivec3(floor(p)),b=min(a+1,ivec3(grid)-1);vec3 f=fract(p);
        float u=mix(mix(raw(a),raw(ivec3(b.x,a.y,a.z)),f.x),mix(raw(ivec3(a.x,b.y,a.z)),raw(ivec3(b.x,b.y,a.z)),f.x),f.y);
        float v=mix(mix(raw(ivec3(a.x,a.y,b.z)),raw(ivec3(b.x,a.y,b.z)),f.x),mix(raw(ivec3(a.x,b.y,b.z)),raw(b),f.x),f.y);
        return mix(u,v,f.z);
      }
      void main(){
        vec2 pixel=gl_FragCoord.xy;
        vec2 q=(pixel-resolution*0.5)*unit+target;
        vec3 origin=q.x*right+q.y*down;
        float start=-1e30,end=1e30;
        for(int k=0;k<3;k++){
          float p=origin[k],d=direction[k];
          if(abs(d)<1e-8){if(p<lower[k]||p>=upper[k]){outColour=vec4(0.0);return;}}
          else{float t=(lower[k]-p)/d,u=(upper[k]-p)/d;start=max(start,min(t,u));end=min(end,max(t,u));}
        }
        if(end<=start){outColour=vec4(0.0);return;}
        int count=min(2048,int(ceil((end-start)/stepSize)));
        start+=min(stepSize,end-start)*0.5;
        vec3 first=grid*0.5+(origin+start*direction)*spacing,delta=direction*stepSize*spacing;
        float light=0.0,remain=1.0;vec3 colorSum=vec3(0.0);bool hit=false;
        for(int h=0;h<2048;h++){
          if(h>=count||start+float(h)*stepSize>=end||(remain<=0.008&&(!overlay||hit)))break;
          vec3 p=first+float(h)*delta;ivec3 ip=ivec3(floor(p));
          if(any(lessThan(ip,ivec3(0)))||any(greaterThanEqual(ip,ivec3(grid))))continue;
          if(overlay&&texelFetch(mask,ip,0).r!=0u)hit=true;
          if(remain<=0.008)continue;
          float value=min(255.0,(fine?sampleAt(p):raw(ip))*gain+bias);
          if(value<=threshold)continue;
          vec3 gradient=vec3(sampleAt(p-vec3(1,0,0))-sampleAt(p+vec3(1,0,0)),sampleAt(p-vec3(0,1,0))-sampleAt(p+vec3(0,1,0)),sampleAt(p-vec3(0,0,1))-sampleAt(p+vec3(0,0,1)))*spacing*gain;
          float diffuse=max(0.0,-dot(gradient,direction)/sqrt(1.0+dot(gradient,gradient)));
          float weight=remain*texelFetch(alphas,ivec2(int(floor(value+0.5)),0),0).r;
          float shaded=weight*(0.32+0.85*diffuse)*(0.55+value/450.0);light+=shaded;
          if(colored)colorSum+=shaded*255.0*texelFetch(colorMap,ivec2(int(floor(value+0.5)),0),0).rgb;
          remain-=weight;
        }
        if(remain<1.0)light/=1.0-remain;
        // CPU rounds/clamps before applying the overlay; preserve that order.
        vec3 rgb=roundEven(clamp(colored?(remain<1.0?colorSum/(1.0-remain):vec3(0.0)):colour*light,0.0,255.0));float a=1.0-remain;
        if(hit){float merged=0.5+0.5*a;rgb=(vec3(127.5,32.5,74.0)+0.5*a*rgb)/merged;a=merged;}
        outColour=vec4(rgb/255.0,a);
      }`});
  const object=new Mesh(new PlaneGeometry(2,2),material);object.frustumCulled=false;object.visible=false;
  function texture(data,size,type){
    const t=new Data3DTexture(data,...size);t.format=RedIntegerFormat;t.type=type;
    t.minFilter=t.magFilter=NearestFilter;t.unpackAlignment=1;t.needsUpdate=true;return t;
  }
  function clear(){voxels?.dispose();mask?.dispose();voxels=mask=source=null;uniforms.voxels.value=uniforms.mask.value=null;object.visible=false;}
  function prepare(volume,view,side){
    const {data,size,extent,gain=1,bias=0}=volume;
    if(size.some(n=>n>maxSize)||data.byteLength+(volume.mask?.byteLength||1)>gpuVolumeBudget)return null;
    if(source!==volume){
      clear();
      const signed=data instanceof Int16Array;
      if(!(signed||data instanceof Uint16Array||data instanceof Uint8Array||data instanceof Uint8ClampedArray))return null;
      voxels=texture(data,size,signed?ShortType:data.BYTES_PER_ELEMENT===2?UnsignedShortType:UnsignedByteType);
      mask=texture(volume.mask||new Uint8Array(1),volume.mask?size:[1,1,1],UnsignedByteType);
      material.defines=signed?{SIGNED_DATA:1}:{};material.needsUpdate=true;
      uniforms.voxels.value=voxels;uniforms.mask.value=mask;source=volume;
    }
    const lut=colorScale(view.colorMode);uniforms.colored.value=!!lut;
    if(lut&&colorKey!==view.colorMode){colorMap.image.data=lut;colorMap.needsUpdate=true;colorKey=view.colorMode;}
    const f=cameraFrame(extent,view,side),scale=size.map((v,i)=>v/extent[i]);
    const step=Math.max(Math.hypot(...extent)/2048,f.unit*0.65,0.75/Math.max(...scale));
    const key=JSON.stringify([view.threshold,view.opacity,step,view.transfer]);
    if(key!==alphaKey){alpha.image.data.set(opacityTable(view,step));alpha.needsUpdate=true;alphaKey=key;}
    const c=Math.cos(view.yaw),s=Math.sin(view.yaw),a=Math.cos(view.pitch),b=Math.sin(view.pitch);
    uniforms.grid.value.fromArray(size);uniforms.spacing.value.fromArray(scale);
    uniforms.right.value.set(c,s,0);uniforms.down.value.set(-s*b,c*b,a);uniforms.direction.value.set(-s*a,c*a,-b);
    uniforms.lower.value.fromArray(extent.map((v,i)=>v*(view.crop[2*i]/100-0.5)));
    uniforms.upper.value.fromArray(extent.map((v,i)=>v*(view.crop[2*i+1]/100-0.5)));
    uniforms.resolution.value.set(f.width,f.height);uniforms.target.value.set(f.targetX,f.targetY);
    for(const [key,value] of Object.entries({unit:f.unit,stepSize:step,gain,bias,threshold:view.threshold,fine:side>144,overlay:!!(view.overlay&&volume.mask)}))uniforms[key].value=value;
    uniforms.colour.value.fromArray({ivory:[255,213,159],ice:[111,212,255],gray:[235,239,243],copper:[255,126,82]}[view.color]);
    // Bound a single GPU draw's estimated ray work; preserve all samples.
    f.rows=Math.max(1,Math.floor(32*1024*1024/(f.width*Math.min(2048,Math.ceil(Math.hypot(...extent)/step)))));
    object.visible=true;return f;
  }
  return {object,prepare,clear,dispose(){clear();alpha.dispose();colorMap.dispose();object.geometry.dispose();material.dispose();}};
}
