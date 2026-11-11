/* Continuous, artwork-preserving garment geometry with WebGL and software renderers. */
(()=>{
 'use strict';
 const TAU=Math.PI*2, image=url=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('The garment view could not be loaded.'));im.src=url});
 const multiply=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o};
 const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
 const cross=(a,b,c)=>{const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]};
 const normalize=n=>{const l=Math.hypot(...n)||1;return n.map(v=>v/l)};
 const meshCache=new Map(),textureCache=new Map();
 async function loadMesh(url){
  if(!meshCache.has(url))meshCache.set(url,fetch(url.replace('/cutouts/','/garment-shapes/').replace('.webp','.json')).then(r=>{if(!r.ok)throw new Error('The garment shape could not be loaded.');return r.json()}).then(shape=>{
   const count=shape.vertices.length,positions=[...shape.vertices,...shape.vertices.map(p=>[p[0],p[1],-p[2]])],uv=[...shape.uv,...shape.uv.map(p=>[1-p[0],p[1]])],faces=[];
   for(const t of shape.triangles){const front=cross(...t.map(i=>positions[i]))[2]>0?t:[t[0],t[2],t[1]];faces.push({indices:front,kind:0},{indices:[front[0]+count,front[2]+count,front[1]+count],kind:1})}
   // A thin continuous perimeter seam replaces the detached strips and open gaps.
   for(let i=0;i<shape.outline.length;i++){const j=(i+1)%shape.outline.length;faces.push({indices:[i,j,i+count],kind:2},{indices:[j,j+count,i+count],kind:2})}
   const normals=positions.map(()=>[0,0,0]);
   for(const f of faces){const n=cross(...f.indices.map(i=>positions[i]));for(const i of f.indices)for(let k=0;k<3;k++)normals[i][k]+=n[k]}
   return {positions,uv,faces,normals:normals.map(normalize),fabric:shape.fabric};
  }));
  return meshCache.get(url);
 }
 async function loadTexture(url,fabric){
  if(!textureCache.has(url)){if(textureCache.size>=6)textureCache.delete(textureCache.keys().next().value);textureCache.set(url,image(url).then(im=>{
   // Opaque cloth underpaint prevents repeated transparent-edge blending between triangles.
   const c=document.createElement('canvas');c.width=1024;c.height=1024;const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.fillStyle=`rgb(${fabric.join(',')})`;ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);return c;
  }));}
  return textureCache.get(url);
 }
 class Controls{
  constructor(canvas,{onRotate=()=>{},onDrag=()=>{}}={}){
   Object.assign(this,{canvas,onRotate,onDrag,angle:0,pitch:0,velocity:0,auto:false,active:false,frame:0,ticket:0,ready:false,lastTick:0});
   let down=null;
   canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;down={x:e.clientX,y:e.clientY,t:performance.now()};this.auto=false;this.velocity=0;this.onDrag();canvas.setPointerCapture(e.pointerId);canvas.classList.add('dragging')});
   canvas.addEventListener('pointermove',e=>{if(!down)return;const now=performance.now(),dx=e.clientX-down.x,dy=e.clientY-down.y,dt=Math.max(8,now-down.t);this.angle+=dx*.009;this.pitch=Math.max(-.16,Math.min(.16,this.pitch+dy*.0015));this.velocity=dx/dt*.004;down={x:e.clientX,y:e.clientY,t:now};this.draw()});
   const end=()=>{down=null;canvas.classList.remove('dragging')};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
   canvas.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();this.setAngle(this.angle*180/Math.PI+(e.key==='ArrowLeft'?-10:10));this.onDrag()}if(e.key==='Home'){e.preventDefault();this.setAngle(0)}});
   this.resize=new ResizeObserver(()=>this.draw());this.resize.observe(canvas);this.tick=this.tick.bind(this);
  }
  async setProduct(front,back){
   const ticket=++this.ticket;this.ready=false;const mesh=await loadMesh(front),textures=await Promise.all([loadTexture(front,mesh.fabric),loadTexture(back,mesh.fabric)]);if(ticket!==this.ticket)return;
   this.mesh=mesh;this.images=textures;this.prepare();this.ready=true;this.angle=0;this.pitch=0;this.velocity=0;this.lastAngle=null;this.draw();this.resume();
  }
  setAngle(deg){this.angle=deg*Math.PI/180;this.velocity=0;this.auto=false;this.draw()}
  setAuto(value){this.auto=value;this.resume()}
  resume(){this.active=true;if(!this.frame)this.frame=requestAnimationFrame(this.tick)}
  pause(){this.active=false;this.auto=false;cancelAnimationFrame(this.frame);this.frame=0;this.lastTick=0}
  tick(time){this.frame=0;if(!this.active)return;const elapsed=this.lastTick?Math.min(50,time-this.lastTick):16.67;this.lastTick=time;let changed=false;
   if(this.auto&&!matchMedia('(prefers-reduced-motion: reduce)').matches){this.angle+=elapsed*.00028;changed=true}
   if(Math.abs(this.velocity)>.00002){this.angle+=this.velocity*elapsed;this.velocity*=Math.pow(.91,elapsed/16.67);changed=true}
   if(changed)this.draw();this.frame=requestAnimationFrame(this.tick);
  }
  dimensions(){const c=this.canvas,w=c.clientWidth,h=c.clientHeight;if(!w||!h)return null;const ratio=Math.min(2.5,Math.max(2,devicePixelRatio||1));const width=Math.round(w*ratio),height=Math.round(h*ratio);if(c.width!==width||c.height!==height){c.width=width;c.height=height}return {w,h,width,height,ratio}}
  notify(){this.onRotate(((this.angle*180/Math.PI)%360+360)%360)}
 }
 class WebGLViewer extends Controls{
  constructor(canvas,options,gl){super(canvas,options);this.gl=gl;canvas.dataset.renderer='webgl';
   const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error('The garment shader could not be initialized.');return s};
   const vs=shader(gl.VERTEX_SHADER,`attribute vec3 aPosition;attribute vec3 aNormal;attribute vec2 aUV;attribute float aKind;uniform mat4 uMVP;uniform mat4 uModel;varying vec2 vUV;varying vec3 vNormal;varying float vKind;void main(){vUV=aUV;vNormal=mat3(uModel)*aNormal;vKind=aKind;gl_Position=uMVP*vec4(aPosition,1.0);}`);
   const fs=shader(gl.FRAGMENT_SHADER,`precision highp float;uniform sampler2D uFront;uniform sampler2D uBack;uniform vec3 uFabric;varying vec2 vUV;varying vec3 vNormal;varying float vKind;void main(){vec3 color=vKind>1.5?uFabric:(vKind<0.5?texture2D(uFront,vUV).rgb:texture2D(uBack,vUV).rgb);vec3 n=normalize(vNormal);float key=max(0.0,dot(n,normalize(vec3(-0.4,0.5,1.6))));float light=.86+.14*key;gl_FragColor=vec4(color*light,1.0);}`);
   const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('The garment renderer could not be initialized.');gl.useProgram(program);this.program=program;this.uniforms={};for(const n of ['uMVP','uModel','uFront','uBack','uFabric'])this.uniforms[n]=gl.getUniformLocation(program,n);
   this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);for(const [name,size,offset] of [['aPosition',3,0],['aNormal',3,3],['aUV',2,6],['aKind',1,8]]){const a=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,36,offset*4)}
   gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);gl.clearColor(0,0,0,0);gl.uniform1i(this.uniforms.uFront,0);gl.uniform1i(this.uniforms.uBack,1);
  }
  prepare(){const gl=this.gl,m=this.mesh;for(const t of this.textures||[])gl.deleteTexture(t);this.textures=this.images.map((im,i)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);const ext=gl.getExtension('EXT_texture_filter_anisotropic');if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));return t});
   const data=[];for(const f of m.faces)for(const i of f.indices)data.push(...m.positions[i],...m.normals[i],m.uv[i][0],1-m.uv[i][1],f.kind);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);this.count=data.length/9;
  }
  draw(){if(!this.ready)return;const d=this.dimensions();if(!d)return;const gl=this.gl;gl.viewport(0,0,d.width,d.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
   const ca=Math.cos(this.angle),sa=Math.sin(this.angle),cx=Math.cos(this.pitch),sx=Math.sin(this.pitch),ry=new Float32Array([ca,0,-sa,0,0,1,0,0,sa,0,ca,0,0,0,0,1]),rx=new Float32Array([1,0,0,0,0,cx,sx,0,0,-sx,cx,0,0,0,0,1]),model=multiply(ry,rx),view=identity();view[14]=-3.8;const f=1/Math.tan(.32),aspect=d.w/d.h,near=.1,far=20,projection=new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
   gl.uniformMatrix4fv(this.uniforms.uMVP,false,multiply(projection,multiply(view,model)));gl.uniformMatrix4fv(this.uniforms.uModel,false,model);gl.uniform3fv(this.uniforms.uFabric,this.mesh.fabric.map(c=>c/255));gl.drawArrays(gl.TRIANGLES,0,this.count);this.notify();
  }
 }
 class SoftwareViewer extends Controls{
  constructor(canvas,options){super(canvas,options);this.ctx=canvas.getContext('2d',{alpha:true});if(!this.ctx)throw new Error('The garment renderer could not be initialized.');canvas.dataset.renderer='software'}
  prepare(){}
  draw(){if(!this.ready)return;const d=this.dimensions();if(!d)return;const start=performance.now(),ctx=this.ctx,m=this.mesh;ctx.setTransform(d.ratio,0,0,d.ratio,0,0);ctx.clearRect(0,0,d.w,d.h);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
   const ca=Math.cos(this.angle),sa=Math.sin(this.angle),cx=Math.cos(this.pitch),sx=Math.sin(this.pitch),focal=d.h*.5/Math.tan(.32);
   const points=m.positions.map(([x,y,z],i)=>{const yp=y*cx-z*sx,zp=y*sx+z*cx,xx=x*ca+zp*sa,zz=-x*sa+zp*ca;return {x:d.w/2+xx*focal/(3.8-zz),y:d.h/2-yp*focal/(3.8-zz),z:zz,uv:m.uv[i]}});
   const faces=m.faces.map(f=>{const p=f.indices.map(i=>points[i]);return {p,kind:f.kind,z:(p[0].z+p[1].z+p[2].z)/3,area:(p[1].x-p[0].x)*(p[2].y-p[0].y)-(p[1].y-p[0].y)*(p[2].x-p[0].x)}}).filter(f=>f.area<-.0001).sort((a,b)=>a.z-b.z);
   for(const face of faces){const p=face.p;ctx.save();const mx=(p[0].x+p[1].x+p[2].x)/3,my=(p[0].y+p[1].y+p[2].y)/3,clip=p.map(v=>{const dx=v.x-mx,dy=v.y-my,l=Math.hypot(dx,dy)||1;return [v.x+dx/l*.32,v.y+dy/l*.32]});ctx.beginPath();ctx.moveTo(...clip[0]);ctx.lineTo(...clip[1]);ctx.lineTo(...clip[2]);ctx.closePath();
    if(face.kind===2){ctx.fillStyle=`rgb(${m.fabric.map(c=>Math.round(c*.86)).join(',')})`;ctx.fill();ctx.restore();continue}
    ctx.clip();const im=this.images[face.kind],sx0=p[0].uv[0]*im.width,sy0=p[0].uv[1]*im.height,sx1=p[1].uv[0]*im.width,sy1=p[1].uv[1]*im.height,sx2=p[2].uv[0]*im.width,sy2=p[2].uv[1]*im.height,den=sx0*(sy1-sy2)+sx1*(sy2-sy0)+sx2*(sy0-sy1);if(Math.abs(den)<.001){ctx.restore();continue}
    const calc=k=>[(p[0][k]*(sy1-sy2)+p[1][k]*(sy2-sy0)+p[2][k]*(sy0-sy1))/den,(p[0][k]*(sx2-sx1)+p[1][k]*(sx0-sx2)+p[2][k]*(sx1-sx0))/den,(p[0][k]*(sx1*sy2-sx2*sy1)+p[1][k]*(sx2*sy0-sx0*sy2)+p[2][k]*(sx0*sy1-sx1*sy0))/den],a=calc('x'),b=calc('y');ctx.transform(a[0],b[0],a[1],b[1],a[2],b[2]);ctx.drawImage(im,0,0);ctx.restore();
   }
   this.canvas.dataset.drawMs=String(Math.round(performance.now()-start));this.notify();
  }
 }
 window.ADGarmentViewer=class{
  constructor(canvas,options){const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'high-performance'});return gl?new WebGLViewer(canvas,options,gl):new SoftwareViewer(canvas,options)}
 };
})();
