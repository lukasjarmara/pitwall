// Light: sky, sun, shadows, lamps, haze and how bright things end up on the screen. All colours are linear until tone().
(() => {
const { T, L, G, TAU, clamp, mix, smooth, hash } = V, S = PIT_STRIP;
const U = V.U = { uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uDens: { value: .0002 }, uNight: { value: 0 }, uWet: { value: new THREE.Vector3() }, uRain: { value: 0 }, uFar: { value: 0 }, uExp: { value: 1 },
  uHP: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uHD: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(1, 0, 0)) }, uNoise: { value: null }, uWide: { value: null }, uKind: { value: null }, uPaint: { value: null }, uMat: { value: null }, uFine: { value: 2 }, uFlag: { value: 0 },
  uSM: { value: new THREE.Matrix4() }, uShadow: { value: null }, uCM: { value: new THREE.Matrix4() }, uCars: { value: null } };
V.common = `
precision highp sampler2DShadow;
uniform float uTime,uDens,uNight,uRain,uFar,uFlag,uExp,uFine; uniform vec3 uSunDir,uSun,uAmb,uZen,uHor,uFog,uWet; uniform vec4 uHP[4]; uniform vec3 uHD[4]; uniform sampler2D uNoise;
float wetAt(float s){ if(s<0.) return (uWet.x+uWet.y+uWet.z)/300.; float t=s/${(L / 3).toFixed(2)}; return mix(mix(mix(uWet.z,uWet.x,smoothstep(-.06,.06,t)),uWet.y,smoothstep(.94,1.06,t)),uWet.z,smoothstep(1.94,2.06,t))*.01; }
// headlights of the four cars closest to the camera
vec3 lamps(vec3 p){ if(uNight+uRain<.05) return vec3(0.); vec3 c=vec3(0.); for(int i=0;i<4;i++){ if(uHP[i].w<.01) continue; vec3 v=p-uHP[i].xyz; float d=length(v)+.01, a=dot(v/d,uHD[i]); if(a<.7||d>170.) continue; c+=vec3(1.,.95,.86)*uHP[i].w*(pow(smoothstep(.70,1.,a),2.)+.7*smoothstep(.975,1.,a))*exp(-d*.026)*smoothstep(0.,3.5,d); } return c*1.5*max(uNight,uRain*.3); }
float pool(vec2 p,vec2 c,float r){ p-=c; return exp(-dot(p,p)/(r*r)); }
vec3 flood(vec3 p){ if(uNight<.01) return vec3(0.); return uNight*vec3(1.,.90,.74)*.85*(pool(p.xz,vec2(105.,165.),135.)+pool(p.xz,vec2(15.,20.),95.)+.8*pool(p.xz,vec2(225.,400.),85.)+.8*pool(p.xz,vec2(545.,420.),120.)+.45*pool(p.xz,vec2(340.,190.),110.)); }
vec3 sky(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uHor,uZen,1.-exp(-h*3.4)); float s=max(dot(d,uSunDir),0.); return c+uSun*(pow(s,6.)*.05*exp(-h*2.)+pow(s,60.)*.12+pow(s,900.)*.8); }
// what a shiny surface sees: sky, and dark woods along the horizon
vec3 around(vec3 r){ vec3 c=sky(vec3(r.x,abs(r.y),r.z)); float az=atan(r.z,r.x), edge=.075+.03*sin(az*9.)+.012*sin(az*41.); vec3 low=mix(vec3(.030,.045,.022),vec3(.09,.09,.095),smoothstep(0.,-.3,r.y))*(uAmb*1.3+uSun*.12); return mix(low,c,smoothstep(edge-.035,edge+.035,r.y)); }
vec3 tone(vec3 x){ x=min(max(x*uExp,vec3(0.)),vec3(60.)); x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); return pow(clamp(x,0.,1.),vec3(1./2.2)); }
vec3 mist(vec3 c,vec3 p){ vec3 v=p-cameraPosition; float d=length(v); vec3 f=uFog+uSun*pow(max(dot(v/d,uSunDir),0.),7.)*.10*(1.-uRain); return mix(c,f,1.-exp(-d*uDens)); }
vec3 haze(vec3 c,vec3 p){ return tone(mist(c,p)); }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 lit(vec3 n,float sun){ return uAmb*(.74+.26*n.y)+uSun*max(dot(n,uSunDir),0.)*sun; }
`;
// shadows: one picture of the whole place from the sun, and a sharp one around the car on screen
V.shade = `
uniform mat4 uSM,uCM; uniform highp sampler2DShadow uShadow,uCars;
float pick(highp sampler2DShadow m,vec3 u,vec2 e){ return texture(m,u+vec3(e,0.)); }
float shade(vec3 p){ if(uSun.r<.02||uFar>.5) return 1.; vec3 u=(uSM*vec4(p,1.)).xyz; float s=1.; if(all(greaterThan(u.xy,vec2(0.)))&&all(lessThan(u.xy,vec2(1.)))){ vec2 t=1./vec2(textureSize(uShadow,0)); u.z-=.0012;
  // leaves have no straight edges, so the lookup wanders a little
  if(uFine>.5){ u.xy+=(textureLod(uNoise,p.xz*.021+p.y*.013,0.).rg-.5)*t*4.5; s=.25*(pick(uShadow,u,t*vec2(1.2,.45))+pick(uShadow,u,t*vec2(-.45,1.2))+pick(uShadow,u,t*vec2(-1.2,-.45))+pick(uShadow,u,t*vec2(.45,-1.2))); }
  else s=.5*(pick(uShadow,u,t*vec2(.6,.5))+pick(uShadow,u,t*vec2(-.6,-.5))); }
 u=(uCM*vec4(p,1.)).xyz; if(all(greaterThan(u,vec3(0.)))&&all(lessThan(u,vec3(1.)))){ u.z-=.0015; vec2 t=1.7/vec2(textureSize(uCars,0));
  // soft edge: sixteen texels blended through nine smooth lookups
  float c=.25*pick(uCars,u,vec2(0.))+.125*(pick(uCars,u,vec2(t.x,0.))+pick(uCars,u,vec2(-t.x,0.))+pick(uCars,u,vec2(0.,t.y))+pick(uCars,u,vec2(0.,-t.y)))+.0625*(pick(uCars,u,t)+pick(uCars,u,-t)+pick(uCars,u,vec2(t.x,-t.y))+pick(uCars,u,vec2(-t.x,t.y))); s=min(s,c); } return s; }
`;
const mat = V.mat = (vertexShader, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...o.uniforms }, vertexShader: V.common + vertexShader, fragmentShader: V.common + (o.shade ? V.shade : '') + fragmentShader, transparent: !!o.transparent, depthWrite: o.depthWrite ?? !o.transparent, side: o.side ?? THREE.FrontSide, blending: o.blending ?? THREE.NormalBlending, polygonOffset: !!o.offset, polygonOffsetFactor: o.offset ?? 0, polygonOffsetUnits: o.offset ?? 0, alphaToCoverage: !!o.cover });
const scene = V.scene = new THREE.Scene();
const add = V.add = (g, m, o = {}) => { const k = new THREE.Mesh(g, m); k.matrixAutoUpdate = false; if (o.order != null) k.renderOrder = o.order; if (o.free) k.frustumCulled = false; k.name = o.name ?? ''; (o.to ?? scene).add(k); return k; };
V.geo = (pos, idx, extra = {}) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); for (const k in extra) g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k][0], extra[k][1])); if (idx) g.setIndex(idx); return g; };

// noise: four independent layers, tiling. The third and fourth are finer
{ const N = 512, d = new Uint8Array(N * N * 4), rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let c = 0; c < 4; c++) { const acc = new Float32Array(N * N); let sum = 0; for (const [f, a] of c < 2 ? [[8, 1], [16, .6], [32, .5], [64, .35], [128, .25], [256, .2]] : [[32, .6], [64, .8], [128, 1], [256, 1], [512, .8]]) { sum += a * a; const g = Float32Array.from({ length: f * f }, rnd); for (let y = 0; y < N; y++) { const v = y / N * f, j = v | 0, r = smooth(0, 1, v - j), j2 = (j + 1) % f; for (let x = 0; x < N; x++) { const u = x / N * f, i = u | 0, p = smooth(0, 1, u - i), i2 = (i + 1) % f, a0 = g[j * f + i], b0 = g[j2 * f + i], m = a0 + (g[j * f + i2] - a0) * p; acc[y * N + x] += a * (m + (b0 + (g[j2 * f + i2] - b0) * p - m) * r - .5); } } } const k = .72 / Math.sqrt(sum); for (let i = 0; i < N * N; i++) d[i * 4 + c] = clamp(acc[i] * k * 1.35 + .5, 0, 1) * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; U.uNoise.value = t; }

/* what lies where: grass, gravel, earth (the rest is tarmac), and the painted run-off. Three small maps; the surfaces themselves are drawn in ground.js */
const load = (src, u, sharp) => { const img = new Image(), t = u && new THREE.Texture(img); if (u) { t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = sharp; t.generateMipmaps = true; u.value = t; } const ok = new Promise(r => { img.onload = () => { if (u) t.needsUpdate = true; r(); }; }); img.src = src; return [img, ok]; };
const maps = [load(G.kind, U.uWide, 2), load(S.kind, U.uKind, 4), load(S.paint, U.uPaint, 4), load(G.woods)]; V.photo = maps[3][0]; V.ready = Promise.all(maps.map(m => m[1]));
V.uvOf = (x, y) => [(x - G.x0) / ((V.nx - 1) * G.step), (y - G.y0) / ((V.ny - 1) * G.step)];
V.surface = `
precision highp sampler2DArray;
uniform sampler2D uWide,uKind,uPaint; uniform sampler2DArray uMat;
vec2 stripUv(float s,float l){ float x=s/${S.cell.toFixed(3)}, r=floor(x/${S.use}.); return vec2((x-r*${S.use}.+${S.pad}.5)/${S.wide}.,1.-(r*${S.high}.+${S.pad}.+(${S.half.toFixed(1)}-l)/${S.cell.toFixed(3)})/${S.tall}.); }
const vec2 PER=vec2(${(1 / (S.cell * S.wide)).toFixed(9)},${(1 / (S.cell * S.tall)).toFixed(9)});
// tone, tint and slope of a material: once close up, and once larger and turned so that no pattern repeats
vec4 stuff(float k,vec2 p,float size,vec2 gx,vec2 gy){ vec4 a=textureGrad(uMat,vec3(p/size,k),gx/size,gy/size); if(uFine<.5) return a; const mat2 R=mat2(.8,.6,-.6,.8); float b=size*3.7; vec4 c=textureGrad(uMat,vec3(R*p/b,k),R*gx/b,R*gy/b); return a*.62+c*.38; }
struct Ground{ vec3 c; vec3 n; float grass; };
// k: share of grass, gravel, earth. paint: red, yellow, green-blue. l: metres from the racing line (0 far away from the road), in: inside the barriers
Ground ground(vec3 k,vec3 paint,vec2 p,float l,float in_,float d){ vec2 gx=dFdx(p),gy=dFdy(p); vec4 big=texture2D(uNoise,p*.0071), mid=texture2D(uNoise,p*.043), fin=texture2D(uNoise,p*.33);
 // the border between two surfaces is ragged up close and stays sharp at any distance
 vec3 rag=vec3(.42,.13,.42)*(fin.b-.5)+(mid.a-.5)*vec3(.16,.05,.16); float w=clamp(length(vec2(length(gx),length(gy)))*.9,.06,.5); vec3 q=smoothstep(.5-w,.5+w,k+rag*(1.-w)); q.z=max(q.z,(1.-in_)*(1.-q.x-q.y-q.z)*smoothstep(.40,.62,mid.g*.6+fin.a*.15+big.b*.3)*smoothstep(300.,420.,distance(p,vec2(170.,170.)))*.85); float tar=clamp(1.-q.x-q.y-q.z,0.,1.); q/=max(q.x+q.y+q.z+tar,.001); 
 Ground g; g.c=vec3(0.); g.n=vec3(0.,1.,0.); g.grass=q.x+q.z; vec2 slope=vec2(0.);
 if(q.x>.01){ vec4 m=stuff(0.,p,2.6,gx,gy); vec3 c=mix(vec3(.044,.088,.016),vec3(.120,.176,.040),clamp(m.g*.55+big.r*.5+mid.g*.35-.22,0.,1.)); c=mix(c,vec3(.170,.158,.062),smoothstep(.52,.80,big.g*.6+mid.r*.5)*.55); c*=.30+1.35*m.r; c*=1.+in_*.10*smoothstep(-.25,.25,sin(l*1.9)); g.c+=c*q.x; slope+=(m.ba-.5)*1.5*q.x; }
 if(q.y>.01){ vec4 m=stuff(1.,p,1.9,gx,gy); vec3 c=mix(vec3(.46,.40,.32),vec3(.62,.585,.52),m.g); c*=(.34+.92*m.r)*(.86+.28*mid.b); float f=1.-smoothstep(.015,.06,fwidth(l)); c*=1.+.13*f*in_*sin(l*20.+mid.r*2.); g.c+=c*q.y; slope+=(m.ba-.5)*1.7*q.y; }
 if(q.z>.01){ vec4 m=stuff(3.,p,3.4,gx,gy); vec3 c=mix(vec3(.082,.068,.040),vec3(.150,.150,.062),clamp(m.g*.8+big.b*.5-.2,0.,1.)); c=mix(c,vec3(.070,.100,.028),smoothstep(.42,.62,mid.g*.5+big.a*.5)*.75); c*=.35+1.3*m.r; g.c+=c*q.z; slope+=(m.ba-.5)*1.4*q.z; }
 if(tar>.01){ vec4 m=stuff(2.,p,1.7,gx,gy); vec3 c=mix(vec3(.098,.103,.110),vec3(.150,.150,.148),clamp(big.r*.8+mid.b*.4-.1,0.,1.)); c=mix(vec3(.17,.17,.165),c,in_); vec3 z=smoothstep(.5-w,.5+w,paint+(fin.a-.5)*.04); float wear=.72+.28*smoothstep(.25,.5,m.r+mid.a*.3); c=mix(c,vec3(.50,.045,.035),z.x*wear); c=mix(c,vec3(.68,.56,.26),z.y*wear); c=mix(c,vec3(.06,.42,.31),z.z*wear); c*=.55+.9*m.r; g.c+=c*tar; slope+=(m.ba-.5)*.7*tar; }
 g.n=normalize(vec3(slope.x,1.,slope.y)); return g; }
`;

/* sky and rain */
V.dome = add(new THREE.SphereGeometry(9000, 24, 12), mat(`varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }`,
`varying vec3 vD; float dens(vec2 q){ vec4 a=texture2D(uNoise,q*.031+uTime*.00006),b=texture2D(uNoise,q*.11+vec2(.3,uTime*.00012)); return a.r*.60+a.g*.12+b.g*.19+b.b*.09; }
void main(){ vec3 d=normalize(vD),c=sky(d); if(d.y>0.){ vec2 q=d.xz/(d.y+.13); float n=dens(q), lo=mix(.50,.24,uRain), cl=smoothstep(lo,lo+.22,n)*smoothstep(0.,.07,d.y);
  if(cl>.002){ float toward=dens(q+uSunDir.xz*.55); float edge=clamp((n-toward)*3.2+.42,0.,1.), s=max(dot(d,uSunDir),0.); vec3 body=mix(uHor*.62+uZen*.30,uHor*1.05,1.-smoothstep(lo,lo+.5,n)); vec3 cloud=body+uSun*(edge*.20+pow(s,8.)*.34*(1.-smoothstep(lo+.06,lo+.32,n)))*(1.-uRain); cloud=mix(cloud,uHor*mix(1.05,.55,smoothstep(.30,.78,n)),uRain); c=mix(c,cloud,cl*mix(.86,.96,uRain)); }
  if(uNight>.4){ vec3 g=d*230.; vec3 i=floor(g); float r=fract(sin(dot(i,vec3(12.9,78.2,37.7)))*43758.5); float st=step(.9975,r)*smoothstep(.45,.05,length(fract(g)-.5)); c+=st*(uNight-.4)*.55*(1.-cl)*(1.-uRain); } }
 gl_FragColor=vec4(tone(mix(uFog,c,smoothstep(-.02,.09,d.y)))+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)/255.,1.); }`, { side: 1, depthWrite: false }), { free: true, order: 3, name: 'sky' });
{ const N = 1100, p = [], e = [], idx = []; for (let i = 0; i < N; i++) { const x = hash(i), y = hash(i + 1e4), z = hash(i + 2e4); for (const [u, w] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { p.push(x, y, z); e.push(u, w); } const v = i * 4; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
  const g = V.geo(p, idx, { aE: [e, 2] }); V.rainU = { uClock: { value: 0 }, uMove: { value: new THREE.Vector3() }, uForce: { value: 0 } };
  V.rain = add(g, mat(`attribute vec2 aE; uniform float uClock,uForce; uniform vec3 uMove; varying float vA; varying vec3 vL; void main(){ vec3 b=vec3(34.,20.,34.); vec3 fall=vec3(2.2,-13.,1.2); vec3 p=mod(position*b+fall*uClock-cameraPosition,b)-b*.5; vec3 v=normalize(fall-uMove*.35)*(.5+length(uMove)*.012); vec3 c=p-v*aE.x; vL=lamps(c+cameraPosition); vec4 q=viewMatrix*vec4(c+cameraPosition,1.); q.x+=aE.y*.0075*(1.+.05*length(p)); vA=(1.-aE.x*.7)*.42*smoothstep(17.,5.,length(p))*uForce; gl_Position=projectionMatrix*q; }`, `varying float vA; varying vec3 vL; void main(){ gl_FragColor=vec4(tone(uHor*1.25+vec3(.012)+vL*.35),vA); }`, { transparent: true, uniforms: V.rainU, side: 2 }), { free: true, order: 9, name: 'rain' }); V.rainN = N * 6; }

/* light for an hour of the day; grey is how thick the cloud is (0-1) */
const col = (a, b, f) => a.map((v, i) => mix(v, b[i], f));
V.light = (hour, wet, rain, aerial) => {
  const up = Math.sin(Math.PI * (hour - 6.55) / 13.95), hgt = hour < 6.55 || hour > 20.5 ? -Math.abs(up) : up, day = smooth(-.10, .16, hgt), gold = smooth(-.05, .06, hgt) * (1 - smooth(.22, .6, hgt)), grey = smooth(0, 3.5, rain), az = Math.PI * (clamp(hour, 5, 22) - 6.55) / 13.95;
  U.uSunDir.value.set(Math.cos(az), Math.max(.13, hgt * .95), .62).normalize();
  let zen = col([.0022, .0040, .0115], col([.075, .19, .50], [.085, .165, .36], gold), day), hor = col([.0095, .0150, .0330], col([.46, .60, .74], [.80, .60, .44], gold), day), sun = col([0, 0, 0], col([3.1, 2.9, 2.55], [4.9, 3.05, 1.55], gold), smooth(-.02, .13, hgt)), amb = col([.040, .052, .092], col([.50, .60, .76], [.40, .45, .56], gold), day);
  const over = [.30, .335, .375].map(v => mix(v * .045, v, day)); zen = col(zen, over.map(v => v * .72), grey * .96); hor = col(hor, over.map(v => v * 1.15), grey * .96); sun = sun.map(v => v * (1 - grey) ** 2); amb = col(amb, col([.045, .055, .080], [.42, .46, .52], day), grey);
  U.uZen.value.fromArray(zen); U.uHor.value.fromArray(hor); U.uSun.value.fromArray(sun); U.uAmb.value.fromArray(amb); U.uFog.value.fromArray(col(hor, zen, .30)); U.uNight.value = 1 - smooth(-.04, .20, hgt); U.uDens.value = mix(mix(.00020, .00135, grey * Math.min(1, .35 + rain / 9)), mix(.000016, .000024, grey), aerial); /* mist lies low: from high above it must not hide the circuit */ U.uRain.value = grey; U.uWet.value.fromArray(wet); U.uExp.value = mix(1.7, 1, day) * mix(1, 1.18, grey) * mix(1, 1.25, aerial); V.day = day; V.lampsOn = Math.max(U.uNight.value, grey * .6);
};

/* ---------- shadow pictures ---------- */
const casters = V.casters = new THREE.Scene(), carCasters = V.carCasters = new THREE.Scene(), HALF = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), was = new THREE.Vector3();
const target = (w, h) => { const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, stencilBuffer: false }), d = t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; t.texture.generateMipmaps = false; return t; };
let whole = null, close = null, share = -1; const c = [new THREE.Vector3(), new THREE.Vector3()], v = new THREE.Vector3(), BOX = [[-620, -30, -330], [1130, 140, 2330]];
V.shadowSetup = (gl, small) => { whole = target(small ? 2048 : 4096, small ? 1024 : 2048); close = target(1024, 1024); U.uShadow.value = whole.depthTexture; U.uCars.value = close.depthTexture; for (const t of [whole, close]) { gl.setRenderTarget(t); gl.clear(); } gl.setRenderTarget(null); };
const shoot = (gl, t, scene, m) => { eye.updateProjectionMatrix(); eye.updateMatrixWorld(); gl.setRenderTarget(t); gl.clear(); gl.render(scene, eye); gl.setRenderTarget(null); m.multiplyMatrices(HALF, eye.projectionMatrix).multiply(eye.matrixWorldInverse); };
const face = (at, d) => { eye.position.copy(at).addScaledVector(d, 1500); eye.up.set(0, 1, 0); eye.lookAt(at); eye.updateMatrixWorld(); };
V.shadows = (gl, focus, trees) => { const d = U.uSunDir.value; if (U.uSun.value.r < .02) return;
  if (was.distanceToSquared(d) > .00006 || share !== trees) { was.copy(d); share = trees; face(v.set(255, 40, 1000), d); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < 8; i++) { v.set(BOX[i & 1][0], BOX[i >> 1 & 1][1], BOX[i >> 2][2]).applyMatrix4(eye.matrixWorldInverse); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); } eye.left = x0; eye.right = x1; eye.bottom = y0; eye.top = y1; eye.near = -z1 - 5; eye.far = -z0 + 5; shoot(gl, whole, casters, U.uSM.value); }
  face(focus, d); eye.left = eye.bottom = -42; eye.right = eye.top = 42; eye.near = 1400; eye.far = 1600; shoot(gl, close, carCasters, U.uCM.value); };
V.depthOnly = o => mat(`${o?.head ?? ''} void main(){ ${o?.at ?? 'vec4 p=vec4(position,1.);'} gl_Position=projectionMatrix*viewMatrix*p; }`, `void main(){ gl_FragColor=vec4(1.); }`, { side: 2 });
})();
