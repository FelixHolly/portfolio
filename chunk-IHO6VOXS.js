import{A as v,D as _,E as z,F as G,H as k,J as D,O as U,R as A,V as T,Y as N,Z as V,a as C,ba as B,ca as q,e as E,ea as j,g as P,m as H,n as l,o as p,p as w,q as O,v as u,x as M,z as I}from"./chunk-37KRWRPW.js";import{b as W,c as Q,d as X}from"./chunk-CCIE7UYV.js";import"./chunk-7CGTOI24.js";var it=16761984,$=16773336,f={size:8,behind:3,y:3.1,strength:.34},g={top:[7.4,-4],bottom:[2.9,.3],width:2.2,topScale:.5,behind:1.2,strength:.09},n={top:[4.9,-.7],bottom:[1.5,.25],width:3.8,topScale:.7,count:52,fallSpeed:.016,ahead:.7,behind:2.4,strength:.6},st=60,ot=4,rt=1.5,nt=n.fallSpeed/Math.hypot(n.top[0]-n.bottom[0],n.top[1]-n.bottom[1]);function K(r,t){return[new w(t,...r.top),new w(t,...r.bottom)]}var at=`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,ht=`
  uniform vec3 tint;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float round = 1.0 - clamp(distance(vUv, vec2(0.5)) * 2.0, 0.0, 1.0);
    gl_FragColor = vec4(tint, round * round * strength);
    #include <colorspace_fragment>
  }
`,lt=`
  uniform vec3 tint;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    // Narrow at the top and wide at the bottom; both ends fade out slowly so neither shows an edge
    float across = abs(vUv.x - 0.5) * 2.0 / mix(1.0, ${g.topScale.toFixed(2)}, vUv.y);
    float body = 1.0 - smoothstep(0.0, 1.0, across);
    float along = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
    gl_FragColor = vec4(tint, body * body * along * strength);
    #include <colorspace_fragment>
  }
`,dt=`
  uniform float time;
  uniform float level;
  uniform float halfHeight;
  uniform float ceiling;
  uniform vec3 top;
  uniform vec3 fall;
  uniform vec3 side;
  attribute vec4 mote;
  attribute vec3 trait;
  varying float vLight;
  void main() {
    float t = time * trait.y + mote.w;
    // Each mote falls the length of the column and wraps to the top; it fades out near both ends
    // so the wrap is not visible
    float sunk = fract(mote.x + time * trait.y * ${nt.toFixed(5)});
    float reach = mix(${n.topScale.toFixed(2)}, 1.0, sunk) * ${(n.width/2).toFixed(2)};
    vec3 drifted = top + fall * sunk + side * (mote.y * reach) + vec3(mote.z, 0.0, 0.0)
      + vec3(sin(t * 0.61) * 0.11, sin(t * 0.43) * 0.05, cos(t * 0.37) * 0.11);
    vec4 seen = modelViewMatrix * vec4(drifted, 1.0);
    gl_Position = projectionMatrix * seen;
    gl_PointSize = max(trait.x * halfHeight * projectionMatrix[1][1] / -seen.z, 3.0);
    float turning = smoothstep(0.0, 0.12, sunk) * (1.0 - smoothstep(0.84, 1.0, sunk));
    float underCeiling = 1.0 - smoothstep(ceiling - 0.08, ceiling, gl_Position.y / gl_Position.w);
    vLight = trait.z * level * turning * underCeiling * (0.7 + 0.3 * sin(t * 1.7));
  }
`,ct=`
  uniform vec3 tint;
  varying float vLight;
  void main() {
    float soft = 1.0 - clamp(length(gl_PointCoord - 0.5) * 2.0, 0.0, 1.0);
    gl_FragColor = vec4(tint, soft * soft * vLight);
    #include <colorspace_fragment>
  }
`;function Y(r,t){return new _({uniforms:{tint:{value:new u(t)},strength:{value:0}},vertexShader:at,fragmentShader:r,transparent:!0,blending:E,depthWrite:!1})}var L=class{objects;haloMaterial=Y(ht,it);shaftMaterial=Y(lt,$);constructor(){let t=new v(new A(f.size,f.size),this.haloMaterial);t.rotation.y=-Math.PI/2,t.position.set(f.behind,f.y,0);let[e,i]=K(g,g.behind),s=new A(g.width,e.distanceTo(i)),o=new v(s,this.shaftMaterial);o.rotation.y=-Math.PI/2,o.rotation.z=Math.atan2(i.z-e.z,e.y-i.y),o.position.copy(e).add(i).multiplyScalar(.5),this.objects=[t,o]}setLevel(t){this.haloMaterial.uniforms.strength.value=f.strength*t,this.shaftMaterial.uniforms.strength.value=g.strength*t}};function mt(r){let t=r;return()=>(t=(t*1664525+1013904223)%4294967296,t/4294967296)}function pt(r,t,e){let i=t<st?e/rt:-e/ot;return l.clamp(r+i,0,1)}var S=class{points;time=0;idleSeconds=0;opacity=0;constructor(){let t=mt(11),e=new Float32Array(n.count*4),i=new Float32Array(n.count*3);for(let h=0;h<n.count;h++){let m=Math.sqrt(t())*(t()<.5?-1:1);e.set([t(),m,l.lerp(-n.ahead,n.behind,t()),t()*40],h*4),i.set([l.lerp(.024,.06,t()),l.lerp(.6,1.2,t()),1-.7*m*m],h*3)}let s=new I;s.setAttribute("position",new M(new Float32Array(n.count*3),3)),s.setAttribute("mote",new M(e,4)),s.setAttribute("trait",new M(i,3));let[o,a]=K(n,0);this.points=new D(s,new _({uniforms:{tint:{value:new u($).multiplyScalar(n.strength)},time:{value:0},level:{value:0},halfHeight:{value:400},ceiling:{value:1},top:{value:o},fall:{value:a.clone().sub(o)},side:{value:new w(0,o.z-a.z,a.y-o.y).normalize()}},vertexShader:dt,fragmentShader:ct,transparent:!0,blending:E,depthWrite:!1}));let c=new p;this.points.onBeforeRender=h=>{this.points.material.uniforms.halfHeight.value=h.getDrawingBufferSize(c).y/2},this.points.frustumCulled=!1,this.points.visible=!1}resetIdleTime(){this.idleSeconds=0}setCeiling(t){this.points.material.uniforms.ceiling.value=1-2*t}update(t,e){return this.time+=t,this.idleSeconds+=t,this.opacity=pt(this.opacity,this.idleSeconds,t),this.points.visible=this.opacity>0&&e>0,this.points.material.uniforms.time.value=this.time,this.points.material.uniforms.level.value=this.opacity*e,this.opacity>0}};var ut=1315863,vt=1920*1080*2,ft=[2,1.5,1.25,1].map(r=>({pixelRatio:r,statueShadow:!0,reflections:!1})),gt=20,yt=.25,y={height:2.7,plinthHeight:1,drumRadius:1.4,yaw:Math.PI-.35},d={eyeHeight:1.65,distance:7,targetHeight:3.2,viewHeight:6.24},bt=2.4,F={start:.9,end:2.4},J=4e-4,wt=16767392,Mt=10466e3,R={position:[-4.4,6.6,-3.6],target:[0,2.5,0],angle:.44,intensity:560},x={position:[1.6,4.6,4.8],target:[0,2.6,0],angle:.46,intensity:330},Z=1.9;function tt(r,t,e,i){let s=new V(i,0,18,e,.75,2);return s.position.set(...r),s.target.position.set(...t),s}function Lt(){let r=new T({color:3354926,roughness:.6,metalness:0}),t=new T({color:13083722,roughness:.38,metalness:.65}),e=y.plinthHeight,i=y.drumRadius,s=(a,c,h,m)=>{let b=new v(new U(a,a,c,64),m);return b.position.y=h,b.castShadow=!0,b.receiveShadow=!0,b},o=new G;return o.add(s(i+.2,.18,.09,r),s(i,e-.26,.18+(e-.26)/2,r),s(i+.1,.08,e-.04,r),s(i+.006,.014,e-.2,t)),o}var et=class{constructor(t,e,i=q){this.canvas=t;this.options=e;this.renderer=new B({canvas:t,antialias:!0}),this.quality=new j(ft,0,()=>this.fitCanvas(),()=>this.reportLoss()),this.measureRefreshRate(gt),this.renderer.outputColorSpace=H,this.renderer.toneMapping=P,this.renderer.shadowMap.enabled=!0,this.renderer.shadowMap.type=C,this.renderer.shadowMap.autoUpdate=!1,t.addEventListener("webglcontextlost",this.reportLoss);let s=Math.hypot(d.distance,d.targetHeight-d.eyeHeight),o=l.radToDeg(2*Math.atan(d.viewHeight/2/s));this.camera=new z(o,1,.5,40),this.keyLight.penumbra=1,this.keyLight.castShadow=!0,this.keyLight.shadow.mapSize.set(1024,1024),this.keyLight.shadow.bias=-6e-4,this.scene.background=new u(ut),this.scene.add(this.ambient,this.keyLight,this.keyLight.target,this.rimLight,this.rimLight.target,Lt(),...this.paintedLight.objects,this.motes.points),this.fitCanvas(),this.cancelModelLoad=i(e.assets,{height:y.height,at:[0,y.plinthHeight,0],yaw:y.yaw},a=>{this.showStatue(a)},this.reportLoss)}canvas;options;renderer;quality;scene=new k;camera;ambient=new N(14210770,1710622,Z);keyLight=tt(R.position,R.target,R.angle,wt);rimLight=tt(x.position,x.target,x.angle,Mt);paintedLight=new L;motes=new S;pointer=new p;drawingSize=new p;cancelModelLoad;scroll=0;orbit=0;lift=0;secondsShown=0;hasRendered=!1;isReady=!1;compiling;rafId=0;lastFrameTime=0;isRunning=!1;isPaused=!1;isLost=!1;isDisposed=!1;setPointer(t,e){this.pointer.set(t,e),this.motes.resetIdleTime(),this.invalidate()}setScroll(t){this.scroll=t,this.motes.resetIdleTime(),this.invalidate()}resize(t){this.motes.setCeiling(t),this.fitCanvas()}setPaused(t){this.isPaused=t,t?(cancelAnimationFrame(this.rafId),this.rafId=0,this.isRunning=!1):this.invalidate()}dispose(){this.isDisposed=!0,cancelAnimationFrame(this.rafId),this.canvas.removeEventListener("webglcontextlost",this.reportLoss),this.cancelModelLoad(),this.compiling?this.compiling.then(()=>this.release()):this.release()}release(){this.scene.traverse(t=>{let{geometry:e,material:i}=t;e?.dispose();for(let s of[i??[]].flat()){for(let o of Object.values(s))o instanceof O&&o.dispose();s.dispose()}}),this.renderer.dispose(),this.renderer.forceContextLoss()}fitCanvas(){let{clientWidth:t,clientHeight:e}=this.canvas;if(!t||!e)return;let i=Math.min(window.devicePixelRatio,this.quality.tier.pixelRatio,Math.sqrt(vt/(t*e))),{x:s,y:o}=this.renderer.getSize(this.drawingSize);s===t&&o===e&&this.renderer.getPixelRatio()===i||(this.renderer.setDrawingBufferSize(t,e,i),this.camera.aspect=t/e,this.camera.updateProjectionMatrix(),this.quality.skipNextFrames(),this.hasRendered&&this.renderer.render(this.scene,this.camera),this.invalidate())}invalidate(){this.rafId||this.isPaused||this.isDisposed||!this.isReady||(this.isRunning||(this.lastFrameTime=performance.now()),this.rafId=requestAnimationFrame(this.renderFrame))}renderFrame=t=>{this.rafId=0;let e=Math.max(t-this.lastFrameTime,0)/1e3,i=Math.min(e,yt);if(this.lastFrameTime=t,this.isRunning&&this.secondsShown>=F.start?this.quality.recordFrame(e,this.renderer.getPixelRatio()):this.quality.skipNextFrames(),this.isDisposed)return;this.secondsShown+=i;let s=l.smoothstep(this.secondsShown,F.start,F.end),o=this.moveCamera(i,s),a=1-s*(1-X(this.scroll)),c=this.motes.update(i,a);this.setLightLevel(a),this.renderer.render(this.scene,this.camera),this.hasRendered||(this.hasRendered=!0,this.options.onReady()),this.isRunning=o||c||s<1,this.isRunning&&this.invalidate()};moveCamera(t,e){let i=W(this.pointer.x,this.scroll)*e,s=Q(this.pointer.y)*e,o=Math.abs(i-this.orbit)>J||Math.abs(s-this.lift)>J,a=o?1-Math.exp(-t*bt):1;return this.orbit+=(i-this.orbit)*a,this.lift+=(s-this.lift)*a,this.camera.position.set(-d.distance*Math.cos(this.orbit),d.eyeHeight+this.lift,-d.distance*Math.sin(this.orbit)),this.camera.lookAt(0,d.targetHeight,0),o}setLightLevel(t){this.ambient.intensity=Z*(.3+.7*t),this.keyLight.intensity=R.intensity*t,this.rimLight.intensity=x.intensity*t,this.paintedLight.setLevel(t)}async showStatue(t){this.scene.add(t),this.renderer.shadowMap.needsUpdate=!0,this.compiling=this.precompile(),await this.compiling,this.compiling=void 0,this.isReady=!0,this.invalidate()}async precompile(){try{await this.renderer.compileAsync(this.scene,this.camera)}catch{}}reportLoss=()=>{this.isLost||this.isDisposed||(this.isLost=!0,this.options.onLost())};measureRefreshRate(t,e){requestAnimationFrame(i=>{this.isDisposed||(e!==void 0&&this.quality.recordDisplayInterval((i-e)/1e3),t>1&&this.measureRefreshRate(t-1,i))})}};export{d as CAMERA,et as HeroScene,y as STATUE};
