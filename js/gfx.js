'use strict';
// Renderer, lighting, materials, particles and the post-processing chain.
const T3 = THREE;
const C = h => new T3.Color(h);
const gfx = { U: { time: { value: 0 }, res: { value: new T3.Vector2(1, 1) }, pScr: { value: new T3.Vector2(.5, .5) }, pDep: { value: 0 }, dawn: { value: 0 }, aur: { value: 1 } } };
G.gfx = gfx;

gfx.init = canvas => {
  const r = gfx.r = new T3.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!G.test });
  r.autoClear = true; r.shadowMap.enabled = true; r.shadowMap.type = T3.PCFSoftShadowMap; r.info.autoReset = false;
  gfx.scene = new T3.Scene(); gfx.scene.fog = new T3.FogExp2(0x0b1430, .02);
  gfx.cam = new T3.PerspectiveCamera(38, 1, .3, 420);
  gfx.world = null;
  gfx.hemi = new T3.HemisphereLight(0x6f8fd8, 0x2a3560, 1.0); gfx.moon = new T3.DirectionalLight(0x8fb2ff, .9);
  gfx.moon.position.set(-14, 26, -10); gfx.scene.add(gfx.hemi, gfx.moon, gfx.moon.target);
  const L = gfx.lantern = new T3.PointLight(0xffa24d, 14, 20, 1.25); L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.radius = 4; L.shadow.bias = -.012; L.shadow.camera.near = .25; L.shadow.camera.far = 20;
  gfx.scene.add(L);
  gfx.pool = []; for (let i = 0; i < 6; i++) { const p = new T3.PointLight(0xffb060, 0, 16, 1.3); gfx.pool.push({ l: p, e: null, k: 0 }); gfx.scene.add(p); }
  gfx.mats(); gfx.post.init(); gfx.sky(); gfx.fx.init(); gfx.setQuality(); gfx.resize();
  addEventListener('resize', gfx.resize);
};
gfx.level = 2; // 0 low, 1 medium, 2 high
gfx.setQuality = lv => {
  const q = G.opt.quality;
  if (lv === undefined) lv = q === 'low' ? 0 : q === 'medium' ? 1 : q === 'high' ? 2 : gfx.autoLevel ?? (matchMedia('(pointer:coarse)').matches ? 1 : 2);
  gfx.level = lv; gfx.lantern.castShadow = lv > 0; gfx.lantern.shadow.mapSize.set(lv > 1 ? 512 : 256, lv > 1 ? 512 : 256);
  if (gfx.lantern.shadow.map) { gfx.lantern.shadow.map.dispose(); gfx.lantern.shadow.map = null; }
  gfx.pool.forEach((p, i) => p.l.visible = i < [2, 4, 6][lv]);
  gfx.resize();
};
gfx.resize = () => {
  const w = innerWidth, h = innerHeight, pr = G.test ? 1 : Math.min(devicePixelRatio || 1, [1, 1.25, 2][gfx.level]) * (gfx.level ? 1 : .75);
  gfx.r.setPixelRatio(pr); gfx.r.setSize(w, h, false); gfx.cam.aspect = w / h; gfx.cam.fov = w < h ? 54 : 38; gfx.cam.updateProjectionMatrix();
  gfx.r.getDrawingBufferSize(gfx.U.res.value); gfx.post.size(gfx.U.res.value.x, gfx.U.res.value.y); G.ui?.resize?.();
};

// ---------- materials ----------
const GLSL_HASH = 'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\nfloat vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}\n';
gfx.mats = () => {
  const M = gfx.M = {}, U = gfx.U;
  // things between the camera and Liv dissolve so she is never hidden
  const see = m => { m.onBeforeCompile = s => {
    s.uniforms.uRes = U.res; s.uniforms.uPS = U.pScr; s.uniforms.uPD = U.pDep;
    s.fragmentShader = 'uniform vec2 uRes,uPS;uniform float uPD;\n' + s.fragmentShader.replace('void main() {', `void main() {
      { vec2 q=gl_FragCoord.xy/uRes-uPS; q.x*=uRes.x/uRes.y; float dd=length(q);
        if(vViewPosition.z<uPD-1.2&&dd<.2){ vec2 b=mod(floor(gl_FragCoord.xy),4.); float d=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(d>smoothstep(.09,.2,dd)+.06) discard; } }`);
  }; return m; };
  M.solid = new T3.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  M.tree = see(new T3.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  M.ground = new T3.MeshLambertMaterial({ vertexColors: true });
  M.ground.onBeforeCompile = s => {
    s.uniforms.uRes = U.res; s.uniforms.uPS = U.pScr; s.uniforms.uPD = U.pDep; s.uniforms.uT = U.time; s.uniforms.uDawn = U.dawn;
    s.vertexShader = 'attribute float ice;varying float vIce;varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIce=ice;vWp=position;');
    s.fragmentShader = 'uniform vec2 uRes,uPS;uniform float uPD,uT;varying float vIce;varying vec3 vWp;\n' + GLSL_HASH + s.fragmentShader
      .replace('void main() {', `void main() {
      { vec2 q=gl_FragCoord.xy/uRes-uPS; q.x*=uRes.x/uRes.y; float dd=length(q);
        if(vViewPosition.z<uPD-1.8&&dd<.2){ float d=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(d>smoothstep(.09,.2,dd)+.06) discard; } }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float gn=vn(vWp.xz*1.7)*.5+vn(vWp.xz*6.)*.3+vn(vWp.xz*17.)*.2; diffuseColor.rgb*=(.8+.4*gn)*.5;
      if(vIce>.01){ // cracks and depth under the ice
        vec2 p=vWp.xz*.32; float c=0.; for(int i=0;i<3;i++){ float a=abs(vn(p+7.*float(i))-.5); c+=smoothstep(.035,.0,a)*(.6-.15*float(i)); p=p*2.1+3.; }
        vec3 ic=mix(vec3(.012,.05,.10),vec3(.05,.17,.24),vn(vWp.xz*.13)); ic+=c*vec3(.16,.30,.36); ic=mix(ic,vec3(.5,.6,.75),smoothstep(.58,.8,vn(vWp.xz*.21+9.))*.55);
        diffuseColor.rgb=mix(diffuseColor.rgb,ic,vIce); }`)
      .replace('#include <opaque_fragment>', `
      vec3 V=normalize(vViewPosition);
      if(vIce>.01){ vec3 N=normal; 
        #if NUM_POINT_LIGHTS > 0
        for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 L=pointLights[i].position+vViewPosition; float dl=length(L); vec3 H=normalize(L/dl+V); outgoingLight+=pointLights[i].color*pow(max(dot(N,H),0.),90.)*vIce*.09/(1.+dl*dl*.03); }
        #endif
      } else { vec2 g=floor(vWp.xz*22.); float sp=step(.9965,h21(g)); outgoingLight+=sp*outgoingLight*(2.5+2.5*sin(uT*3.+h21(g+3.)*40.)); }
      #include <opaque_fragment>`);
  };
  M.glow = h => { const m = new T3.MeshBasicMaterial({ vertexColors: false, fog: true }); m.color.set(h); return m; };
  M.flame = new T3.MeshBasicMaterial({ color: C(0xffb04a).multiplyScalar(3.2) });
  M.window = new T3.MeshBasicMaterial({ color: C(0xffa23c).multiplyScalar(1.7) });
  M.dark = new T3.MeshLambertMaterial({ color: 0x141a30, flatShading: true });
  // The Night's own body: a window onto a starry sky, fixed to the screen
  M.night = (rim = 0x6a7dff) => new T3.ShaderMaterial({
    uniforms: { t: U.time, res: U.res, rim: { value: C(rim) }, flash: { value: 0 }, fade: { value: 1 }, glow: { value: .8 } },
    vertexShader: 'varying vec3 vN,vV;void main(){vec4 m=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-m.xyz;gl_Position=projectionMatrix*m;}',
    fragmentShader: 'uniform float t,flash,fade,glow;uniform vec2 res;uniform vec3 rim;varying vec3 vN,vV;\n' + GLSL_HASH + `
    float st(vec2 p,float s,float th){vec2 g=floor(p*s),f=fract(p*s)-.5;float h=h21(g);vec2 o=(vec2(h21(g+1.),h21(g+2.))-.5)*.6;return step(th,h)*smoothstep(.16,.0,length(f-o))*(.55+.45*sin(t*2.+h*90.));}
    void main(){ if(fade<1.&&h21(floor(gl_FragCoord.xy*.5))>fade) discard;
      vec2 p=gl_FragCoord.xy/res.y+vec2(t*.006,t*.002); vec3 c=mix(vec3(.006,.008,.03),vec3(.05,.02,.12),vn(p*4.)); c+=vec3(.01,.06,.09)*smoothstep(.45,.9,vn(p*3.+4.));
      c+=vec3(1.1,1.2,1.6)*(st(p,46.,.86)+st(p+3.,90.,.9)*.6); float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.2); c+=rim*f*glow; c=mix(c,vec3(2.2,2.,1.7),flash); gl_FragColor=vec4(c,1.); }`
  });
  M.eye = new T3.MeshBasicMaterial({ color: C(0xeaf4ff).multiplyScalar(2.4) });
  M.water = new T3.ShaderMaterial({
    uniforms: { t: U.time, dawn: U.dawn, fogC: { value: C(0x0b1430) } }, transparent: false,
    vertexShader: 'varying vec3 w;varying float d;void main(){vec4 p=modelMatrix*vec4(position,1.);p.y+=sin(p.x*.4+p.z*.3)*.05;w=p.xyz;vec4 m=viewMatrix*p;d=-m.z;gl_Position=projectionMatrix*m;}',
    fragmentShader: 'uniform float t,dawn;uniform vec3 fogC;varying vec3 w;varying float d;\n' + GLSL_HASH + `void main(){ vec2 p=w.xz; float n=vn(p*.9+t*.25)+vn(p*2.1-t*.35)*.5; float g=smoothstep(1.02,1.12,n); vec3 c=mix(vec3(.006,.02,.05),vec3(.02,.07,.12),n*.6); c+=g*mix(vec3(.05,.22,.22),vec3(1.2,.6,.3),dawn); c=mix(c,vec3(.5,.3,.25)*(.6+.4*n),dawn*.5);
      float f=1.-exp(-d*d*.00012); gl_FragColor=vec4(mix(c,fogC,f),1.); }` });
};

// ---------- sky ----------
gfx.sky = () => {
  const m = gfx.skyM = new T3.ShaderMaterial({
    side: T3.BackSide, depthWrite: false, uniforms: { t: gfx.U.time, dawn: gfx.U.dawn, aur: gfx.U.aur, base: { value: C(0x0b1430) } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position.z=gl_Position.w*.99999;}',
    fragmentShader: 'uniform float t,dawn,aur;uniform vec3 base;varying vec3 d;\n' + GLSL_HASH + `void main(){ vec3 v=normalize(d); float h=max(v.y,0.); vec3 c=mix(base,vec3(.004,.008,.03),smoothstep(0.,.5,h));
      vec2 s=v.xz/(abs(v.y)+.25)*42.; vec2 g=floor(s),f=fract(s)-.5; float r=h21(g); c+=step(.93,r)*smoothstep(.13,.0,length(f-(vec2(h21(g+1.),h21(g+5.))-.5)*.7))*(1.-dawn)*(.6+.4*sin(t*2.+r*80.))*vec3(1.2,1.3,1.6)*smoothstep(.0,.2,v.y);
      float a=atan(v.x,-v.z); float w=a*2.2+vn(vec2(a*2.5,t*.06))*2.4; for(int i=0;i<3;i++){ float fi=float(i); float y0=.16+.09*fi+.09*vn(vec2(w+fi*7.,t*.05)); float b=smoothstep(y0-.015,y0+.02,v.y)*exp(-(v.y-y0)*(7.-fi)); b*=.45+.9*vn(vec2(w*5.+fi*3.,t*.35)); b*=smoothstep(.25,.7,vn(vec2(w*.8+fi*11.,t*.04))); c+=aur*(1.-dawn)*b*mix(vec3(.05,.95,.5),vec3(.45,.12,.8),clamp((v.y-y0)*3.5,0.,1.))*.75; }
      vec3 dw=mix(vec3(1.5,.62,.25),vec3(.35,.45,.85),smoothstep(0.,.42,v.y)); dw+=vec3(1.6,.8,.3)*exp(-20.*pow(length(v-normalize(vec3(.12,.06,-1.))),1.4)); c=mix(c,dw,dawn); gl_FragColor=vec4(c,1.); }` });
  gfx.skyMesh = new T3.Mesh(new T3.SphereGeometry(300, 48, 24), m); gfx.skyMesh.frustumCulled = false; gfx.skyMesh.renderOrder = -10; gfx.scene.add(gfx.skyMesh);
};

// ---------- emitters: a few real lights shared among many lamps ----------
gfx.emit = [];
gfx.lights = (fx, fz, dt) => {
  const near = gfx.emit.filter(e => e.on !== false && e.i > 0).map(e => [e, hyp(e.x - fx, e.z - fz) - (e.r || 12) * .5]).sort((a, b) => a[1] - b[1]).slice(0, gfx.pool.filter(p => p.l.visible).length).map(a => a[0]);
  for (const p of gfx.pool) { if (!p.l.visible) continue;
    if (p.e && !near.includes(p.e)) { p.k -= dt * 3; if (p.k <= 0) { p.e = null; p.k = 0; } } else if (p.e) p.k = Math.min(1, p.k + dt * 2.5);
    if (!p.e) { const e = near.find(e => !gfx.pool.some(o => o.e === e)); if (e) { p.e = e; p.k = 0; } }
    if (p.e) { const e = p.e; p.l.position.set(e.x, e.y, e.z); p.l.color.set(e.c || 0xffa24d); p.l.distance = e.r || 14; p.l.intensity = e.i * .42 * p.k * (1 + .08 * Math.sin(G.time * 11 + e.x) + .05 * Math.sin(G.time * 23 + e.z)); } else p.l.intensity = 0;
  }
};

// ---------- particles, decals, trails ----------
const fx = gfx.fx = {};
fx.init = () => {
  const mk = (n, blending) => {
    const g = new T3.BufferGeometry(), P = { n, i: 0, g, x: new Float32Array(n * 3), c: new Float32Array(n * 4), s: new Float32Array(n), v: new Float32Array(n * 3), l: new Float32Array(n), m: new Float32Array(n), gr: new Float32Array(n), s0: new Float32Array(n), a0: new Float32Array(n), dr: new Float32Array(n) };
    g.setAttribute('position', new T3.BufferAttribute(P.x, 3)); g.setAttribute('col', new T3.BufferAttribute(P.c, 4)); g.setAttribute('size', new T3.BufferAttribute(P.s, 1));
    const m = new T3.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { h: { value: 800 } }, vertexShader: 'attribute vec4 col;attribute float size;uniform float h;varying vec4 v;void main(){v=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=size*h/max(.1,-p.z);}', fragmentShader: 'varying vec4 v;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.0,d);gl_FragColor=vec4(v.rgb,v.a*a);}' });
    P.o = new T3.Points(g, m); P.o.frustumCulled = false; P.o.renderOrder = 5; gfx.scene.add(P.o); return P;
  };
  fx.add = mk(1400, T3.AdditiveBlending); fx.puff = mk(500, T3.NormalBlending);
  // snowfall wraps around the camera
  const n = 2600, a = new Float32Array(n * 3), b = new Float32Array(n); for (let i = 0; i < n; i++) { a[i * 3] = Math.random(); a[i * 3 + 1] = Math.random(); a[i * 3 + 2] = Math.random(); b[i] = Math.random(); }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(a, 3)); g.setAttribute('k', new T3.BufferAttribute(b, 1));
  fx.snowM = new T3.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: gfx.U.time, o: { value: new T3.Vector3() }, amt: { value: 1 }, wind: { value: .6 }, h: { value: 800 }, tint: { value: C(0xbcd0ff) } }, vertexShader: 'attribute float k;uniform float t,amt,wind,h;uniform vec3 o;varying float a;void main(){vec3 b=vec3(46.,20.,46.);vec3 p=position*b;p.y-=t*(1.1+k*1.6);p.x+=t*wind*(1.+k)+sin(t*.8+k*40.)*.6;p.z+=cos(t*.6+k*60.)*.5;p=mod(p-o+b*.5,b)+o-b*.5;p.y+=8.;vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;a=step(k,amt)*(.35+.5*fract(k*17.))*smoothstep(1.,6.,-m.z);gl_PointSize=(.05+.07*fract(k*31.))*h/max(.1,-m.z);}', fragmentShader: 'varying float a;uniform vec3 tint;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(tint,a*smoothstep(1.,.3,d));}' });
  fx.snow = new T3.Points(g, fx.snowM); fx.snow.frustumCulled = false; fx.snow.renderOrder = 6; gfx.scene.add(fx.snow);
  // footprints
  const fg = new T3.CircleGeometry(.15, 7); fg.rotateX(-Math.PI / 2); fg.scale(.8, 1, 1.35);
  fx.feet = new T3.InstancedMesh(fg, new T3.MeshBasicMaterial({ color: 0x060d24, transparent: true, opacity: .42, depthWrite: false }), 220); fx.feet.frustumCulled = false; fx.feetI = 0; fx.clearFeet(); gfx.scene.add(fx.feet);
  // ground telegraphs
  fx.tele = []; const pl = new T3.PlaneGeometry(1, 1); pl.rotateX(-Math.PI / 2);
  for (let i = 0; i < 26; i++) { const m = new T3.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: T3.AdditiveBlending, uniforms: { k: { value: 0 }, kind: { value: 0 }, c: { value: C(0xff5a4a) }, a: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `uniform float k,kind,a;uniform vec3 c;varying vec2 u;void main(){float v=0.; if(kind<.5){float d=length(u);v=smoothstep(1.,.97,d)*(.10+.9*smoothstep(.93,.97,d)+.3*step(d,k));}else if(kind<1.5){vec2 q=abs(u);v=.10+.8*step(.94,q.x)+.3*step((u.y+1.)*.5,k);v*=smoothstep(1.,.99,max(q.x,q.y));}else if(kind<2.5){float d=length(u);v=smoothstep(.0,.06,.98-d)*smoothstep(.16,.0,abs(d-.88));}else{float d=length(u);v=pow(max(0.,1.-d),1.6);}gl_FragColor=vec4(c*v*a,v*a);}` });
    const o = new T3.Mesh(pl, m); o.visible = false; o.renderOrder = 3; gfx.scene.add(o); fx.tele.push(o); }
};
fx.clearFeet = () => { const m = new T3.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 220; i++) fx.feet.setMatrixAt(i, m); fx.feet.instanceMatrix.needsUpdate = true; };
{ const o = new T3.Object3D(); fx.foot = (x, z, a, s = 1) => { o.position.set(x, G.world.h(x, z) + .03, z); o.rotation.y = a; o.scale.setScalar(s); o.updateMatrix(); fx.feet.setMatrixAt(fx.feetI, o.matrix); fx.feetI = (fx.feetI + 1) % 220; fx.feet.instanceMatrix.needsUpdate = true; }; }
const _c = new T3.Color();
fx.p = (x, y, z, o = {}) => {
  const P = o.puff ? fx.puff : fx.add, i = P.i; P.i = (i + 1) % P.n; const s = o.spread ?? 1, a = rand(TAU);
  P.x[i * 3] = x + rand(-1, 1) * (o.j || 0); P.x[i * 3 + 1] = y + rand(-1, 1) * (o.j || 0); P.x[i * 3 + 2] = z + rand(-1, 1) * (o.j || 0);
  const sp = rand(.3, 1) * s; P.v[i * 3] = Math.cos(a) * sp + (o.vx || 0); P.v[i * 3 + 1] = (o.up ?? 1) * rand(.4, 1); P.v[i * 3 + 2] = Math.sin(a) * sp + (o.vz || 0);
  _c.set(o.c ?? 0xffa040); const b = o.b ?? (o.puff ? 1 : 2); P.c[i * 4] = _c.r * b; P.c[i * 4 + 1] = _c.g * b; P.c[i * 4 + 2] = _c.b * b; P.a0[i] = o.a ?? 1; P.l[i] = P.m[i] = (o.life ?? .7) * rand(.7, 1.2); P.gr[i] = o.g ?? 0; P.s0[i] = (o.s ?? .16) * rand(.7, 1.3); P.dr[i] = o.drag ?? 1.5;
};
fx.burst = (x, y, z, n, o) => { if (gfx.level === 0) n = Math.ceil(n / 2); for (let i = 0; i < n; i++) fx.p(x, y, z, o); };
fx.telegraph = (o) => { const m = fx.tele.find(t => !t.visible); if (!m) return null; const u = m.material.uniforms; m.visible = true; u.kind.value = { circle: 0, line: 1, ring: 2, glow: 3 }[o.kind || 'circle']; u.c.value.set(o.c ?? 0xff5a4a).multiplyScalar(o.b ?? 1.2); u.a.value = 1; u.k.value = 0; m.userData = { t: 0, T: o.T ?? 1, grow: o.grow, r: o.r, fade: o.fade }; m.position.set(o.x, G.world.h(o.x, o.z) + .12, o.z); m.rotation.y = o.a || 0; if (o.kind === 'line') { m.scale.set(o.w, 1, o.r); m.position.x += Math.sin(o.a) * o.r / 2; m.position.z += Math.cos(o.a) * o.r / 2; m.rotation.y = o.a + Math.PI; } else m.scale.set(o.r * 2, 1, o.r * 2); return m; };
fx.tick = dt => {
  for (const P of [fx.add, fx.puff]) { for (let i = 0; i < P.n; i++) { if (P.l[i] <= 0) { P.s[i] = 0; continue; } P.l[i] -= dt; const k = Math.max(0, P.l[i] / P.m[i]), d = Math.exp(-P.dr[i] * dt); P.v[i * 3] *= d; P.v[i * 3 + 2] *= d; P.v[i * 3 + 1] = P.v[i * 3 + 1] * d - P.gr[i] * dt; for (let j = 0; j < 3; j++) P.x[i * 3 + j] += P.v[i * 3 + j] * dt; P.c[i * 4 + 3] = P.a0[i] * k; P.s[i] = P.s0[i] * (P === fx.puff ? 1.7 - k * .7 : .3 + .7 * k); } for (const a of ['position', 'col', 'size']) P.g.attributes[a].needsUpdate = true; P.o.material.uniforms.h.value = gfx.U.res.value.y * 1.45; }
  fx.snowM.uniforms.h.value = gfx.U.res.value.y * 1.45; fx.snowM.uniforms.o.value.copy(G.camT || { x: 0, y: 0, z: 0 });
  for (const m of fx.tele) if (m.visible) { const u = m.userData, k = (u.t += dt) / u.T; m.material.uniforms.k.value = k; if (u.grow) { const r = lerp(u.grow, u.r, k) * 2; m.scale.set(r, 1, r); } if (u.fade) m.material.uniforms.a.value = 1 - k; if (k >= 1) m.visible = false; }
};

// ---------- post: bloom, grade, vignette ----------
const post = gfx.post = { u: { a: { value: null }, b: { value: null }, b2: { value: null }, t: gfx.U.time, vig: { value: .9 }, fade: { value: 0 }, fadeC: { value: C(0x03050f) }, hurt: { value: 0 }, sat: { value: 1.08 }, tint: { value: C(0xffffff) }, bloom: { value: .9 }, bars: { value: 0 }, exp: { value: 1.25 } } };
post.init = () => {
  const V = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', mk = (f, u) => new T3.ShaderMaterial({ vertexShader: V, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
  post.cam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1); post.quad = new T3.Mesh(new T3.PlaneGeometry(2, 2)); post.sc = new T3.Scene(); post.sc.add(post.quad); post.quad.frustumCulled = false;
  post.bright = mk('uniform sampler2D a;varying vec2 v;void main(){vec3 c=min(texture2D(a,v).rgb,vec3(6.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.55,1.3,l),1.);}', { a: { value: null } });
  post.blur = mk('uniform sampler2D a;uniform vec2 d;varying vec2 v;void main(){vec3 c=texture2D(a,v).rgb*.227;c+=(texture2D(a,v+d*1.38).rgb+texture2D(a,v-d*1.38).rgb)*.316;c+=(texture2D(a,v+d*3.23).rgb+texture2D(a,v-d*3.23).rgb)*.0703;gl_FragColor=vec4(c,1.);}', { a: { value: null }, d: { value: new T3.Vector2() } });
  post.comp = mk(`uniform sampler2D a,b,b2;uniform float t,vig,fade,hurt,sat,bloom,bars,exp;uniform vec3 tint,fadeC;varying vec2 v;
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){vec3 c=texture2D(a,v).rgb+(texture2D(b,v).rgb*.55+texture2D(b2,v).rgb*.75)*bloom; c*=tint*exp; vec2 q=v-.5; float d=dot(q,q); c*=1.-vig*smoothstep(.12,.62,d); c+=vec3(.12,.004,.008)*hurt*smoothstep(.06,.5,d);
    c=aces(c); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,sat); c=mix(c,fadeC,fade); c=pow(max(c,0.),vec3(1./2.2)); c+=(fract(sin(dot(v+fract(t),vec2(12.9898,78.233)))*43758.5453)-.5)*.018; if(abs(v.y-.5)>.5-bars*.1)c=vec3(.008,.012,.03); gl_FragColor=vec4(c,1.);}`, post.u);
};
post.size = (w, h) => { post.rt?.forEach(r => r.dispose()); const o = { type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter }, d = (k) => [Math.max(4, w / k | 0), Math.max(4, h / k | 0), Object.assign({ depthBuffer: false }, o)];
  post.main = new T3.WebGLRenderTarget(w, h, Object.assign({ samples: gfx.level > 0 && !G.test ? 4 : 0 }, o)); post.q1 = new T3.WebGLRenderTarget(...d(4)); post.q2 = new T3.WebGLRenderTarget(...d(4)); post.e1 = new T3.WebGLRenderTarget(...d(12)); post.e2 = new T3.WebGLRenderTarget(...d(12)); post.rt = [post.main, post.q1, post.q2, post.e1, post.e2]; };
post.pass = (m, to) => { post.quad.material = m; gfx.r.setRenderTarget(to); gfx.r.render(post.sc, post.cam); };
gfx.render = () => {
  const r = gfx.r, B = post.blur.uniforms; r.info.reset(); gfx.skyMesh.position.copy(gfx.cam.position);
  r.setRenderTarget(post.main); r.render(gfx.scene, gfx.cam);
  const bl = (s, tmp, dst, k) => { B.a.value = s.texture; B.d.value.set(k / tmp.width, 0); post.pass(post.blur, tmp); B.a.value = tmp.texture; B.d.value.set(0, k / tmp.height); post.pass(post.blur, dst); };
  post.bright.uniforms.a.value = post.main.texture; post.pass(post.bright, post.q1); bl(post.q1, post.q2, post.q1, 1); bl(post.q1, post.e2, post.e1, 1); bl(post.e1, post.e2, post.e1, 1.6);
  post.u.a.value = post.main.texture; post.u.b.value = post.q1.texture; post.u.b2.value = post.e1.texture; post.pass(post.comp, null);
};
