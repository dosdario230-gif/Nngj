// Real Wellington terrain, hillside houses, street lights, stars, rain and lightning.
const EYEV = new THREE.Vector3(...EYE);
// Far things are pulled in along the line of sight (angles unchanged) so one depth range covers fence to horizon.
const PULL = `uniform vec3 uEye;vec3 pull(vec3 p,out float r){vec3 v=p-uEye;r=length(v.xz);float k=r>70.?(70.+90.*log(r/70.))/r:1.;return uEye+v*k;}`;
const HAZE = SKY_COMMON + `uniform vec3 uEye,uSun,uMoon,uSunL,uMoonL,uAmb,uHaze;uniform float uExt,uGrey,uFlash,uTime,uNight,uGreen;
vec3 aerial(vec3 c,vec3 d,float r){vec3 h=mix(lut(normalize(vec3(d.x,.035,d.z))),uAmb*.55,sstep(.03,-.05,uSun.y));h=mix(h,uHaze,uGrey);vec3 t=exp(-r*(uExt+vec3(5.8e-6,13.5e-6,33.1e-6)));return c*t+h*(1.-t);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}`;
const TAIL = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`;

const NR = 84, NA = 540, R0 = 60, R1 = 24000;
function readLand(buf) {
  const n = NR * NA, d = new Int16Array(buf.buffer, buf.byteOffset, n), bits = buf.subarray(n * 2), h = new Float32Array(n), sea = new Uint8Array(n);
  for (let r = 0, i = 0; r < NR; r++) { let s = 0; for (let a = 0; a < NA; a++, i++) { s = (s + d[i]) << 16 >> 16; h[i] = s / 10; sea[i] = bits[i >> 3] >> (7 - (i & 7)) & 1; } }
  const at = (east, north) => { const r = Math.hypot(east, north), u = (Math.atan2(east, north) / (2 * Math.PI) + 1) % 1 * NA, v = clamp(Math.log(r / R0) / Math.log(R1 / R0) * (NR - 1), 0, NR - 1.001), a = u | 0, b = v | 0, f = u - a, g = v - b, q = (i, j) => h[j * NA + i % NA];
    return { h: mix(mix(q(a, b), q(a + 1, b), f), mix(q(a, b + 1), q(a + 1, b + 1), f), g), sea: sea[b * NA + a] }; };
  return { h, sea, at };
}
function makeLand(scene, L, U, small) {
  const sub = small ? 1 : 2, A = NA * sub, P = new Float32Array((A + 1) * NR * 3), Nn = new Float32Array(P.length), S = new Float32Array((A + 1) * NR), I = [];
  const rr = j => R0 * (R1 / R0) ** (j / (NR - 1)), hh = (i, j) => { const u = i / sub, a = Math.floor(u) % NA, f = u - Math.floor(u); return mix(L.h[j * NA + a], L.h[j * NA + (a + 1) % NA], f); };
  for (let j = 0, k = 0; j < NR; j++) for (let i = 0; i <= A; i++, k++) { const t = i / A * 2 * Math.PI, r = rr(j), w = L.sea[j * NA + Math.floor(i / sub) % NA]; let y = hh(i % A, j); if (!w && r > 400) y += R() ** 3 * Math.min(9, r * .0022); // treetops roughen the ridgelines
    if (j === 0) y = Math.min(y, 0) - .5; P.set([Math.sin(t) * r, y, -Math.cos(t) * r], k * 3); S[k] = w;
    const jr = Math.min(j + 1, NR - 1), jl = Math.max(j - 1, 0), dr = (hh(i % A, jr) - hh(i % A, jl)) / (rr(jr) - rr(jl)), da = (hh((i + sub) % A, j) - hh((i - sub + A) % A, j)) / (r * 4 * Math.PI / NA);
    const n = new THREE.Vector3(-Math.sin(t) * dr - Math.cos(t) * da, 1, Math.cos(t) * dr - Math.sin(t) * da).normalize(); Nn.set([n.x, n.y, n.z], k * 3); if (j && i < A) { const q = k - A - 1; I.push(q, q + 1, k, q + 1, k + 1, k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('sea', new THREE.BufferAttribute(S, 1)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide,
    vertexShader: PULL + `attribute float sea;varying vec3 vP,vN;varying float vR,vS;void main(){vP=position;vN=normal;vS=sea;vec3 q=pull(position,vR);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
    fragmentShader: HAZE + `varying vec3 vP,vN;varying float vR,vS;void main(){vec3 d=normalize(vP-uEye),n=normalize(vN);float s=1.-n.y;
      float a=nz(vP.xz/190.)*.6+nz(vP.xz/61.)*.4,b=nz(vP.xz/17.),c=nz(vP.xz/6.);
      n=normalize(n+vec3(nz(vP.xz/23.)-.5,0.,nz(vP.zx/23.+7.)-.5)*.75*(1.-vS)+vec3(b-.5,0.,c-.5)*.35*(1.-vS)*exp(-vR/2500.));
      vec3 bush=mix(vec3(.022,.038,.016),vec3(.05,.072,.026),b),grass=mix(vec3(.13,.125,.055),vec3(.085,.12,.04),uGreen),gorse=vec3(.075,.085,.03);
      float open=sstep(.62,.8,a+sstep(90.,330.,vP.y)*.2-s*.35);vec3 al=mix(mix(bush,gorse,sstep(.45,.7,c*.5+a*.5)*.6),grass,open)*(.75+.5*c);
      vec3 col=al*(uSunL*max(0.,dot(n,uSun))+uMoonL*max(0.,dot(n,uMoon))+uAmb*3.14*(.55+.45*n.y)+uFlash*.6)/3.14159;
      if(vS>.5){vec3 r=reflect(d,normalize(vec3((b-.5)*.12,1.,(c-.5)*.12)));r.y=abs(r.y);float f=.03+.97*pow(1.-max(0.,-d.y),5.);col=mix(vec3(.01,.03,.035)*uAmb,mix(lut(r),uHaze,uGrey),f)+uSunL*pow(max(0.,dot(r,uSun)),180.)*2.;}
      gl_FragColor=vec4(aerial(col,d,vR),1.);${TAIL}}` })); m.frustumCulled = false; scene.add(m);

  // houses scattered over the real slopes: size and colour invented, ground under them real
  const spots = []; let tries = 0; const want = small ? 1500 : 2600;
  while (spots.length < want && tries++ < 90000) { const r = 170 * (3800 / 170) ** (R() ** .8), t = R(6.2832), e = Math.sin(t) * r, n = Math.cos(t) * r, a = L.at(e, n); if (a.sea) continue;
    const sl = Math.hypot(L.at(e + 40, n).h - a.h, L.at(e, n + 40).h - a.h) / 40; if (sl > .42 || a.h > 135 + 60 * Math.sin(e / 420) * Math.sin(n / 370)) continue;
    if (Math.sin(e / 310 + 1.3) + Math.sin(n / 260 + e / 700) < -.35 - (a.h < 25 ? 2 : 0)) continue; spots.push([e, a.h, -n, r]); }
  const b = new Build(); b.box(0, .5, 0, 1, 1, 1, '#ffffff'); const tri = new THREE.BufferGeometry(), v = [[-.56, 1, -.6], [.56, 1, -.6], [.56, 1.5, 0], [-.56, 1.5, 0], [-.56, 1, .6], [.56, 1, .6]], q = [0, 3, 2, 0, 2, 1, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5].flatMap(i => v[i]);
  tri.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute(Array(36).fill(0), 2)); tri.computeVertexNormals(); b.add(tri, new THREE.Matrix4(), C('#000000'));
  const hm = new THREE.InstancedMesh(b.geo(), new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide,
    vertexShader: PULL + `attribute vec3 color;attribute vec4 look;varying vec3 vP,vN,vC;varying vec2 vU;varying float vR,vK,vH;void main(){vec4 w=instanceMatrix*vec4(position,1.);vN=normalize(mat3(instanceMatrix)*normal);vP=w.xyz;vK=color.r;vU=uv;vH=look.w;vC=look.rgb;vec3 q=pull(w.xyz,vR);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
    fragmentShader: HAZE + `varying vec3 vP,vN,vC;varying vec2 vU;varying float vR,vK,vH;void main(){vec3 d=normalize(vP-uEye),n=normalize(vN);if(dot(n,d)>0.)n=-n;
      vec3 roof=vH<.33?vec3(.22,.05,.04):vH<.66?vec3(.1,.11,.115):vec3(.09,.13,.11);vec3 al=vK>.5?vC:roof;float win=0.;
      if(vK>.5&&abs(n.y)<.4){vec2 g=vU*vec2(3.+floor(vH*2.9),vH>.6?2.:1.),c=floor(g),f=fract(g);win=step(.3,f.x)*step(f.x,.7)*step(.34,f.y)*step(f.y,.78);float on=step(1.-uNight,hash(c+floor(vH*997.)));al=mix(al,vec3(.1,.11,.12),win);win*=on;}
      vec3 col=al*(uSunL*max(0.,dot(n,uSun))+uMoonL*max(0.,dot(n,uMoon))+uAmb*3.14*(.6+.4*n.y)+uFlash*.6)/3.14159+win*vec3(1.,.72,.4)*min(1.6,4.5e-5*uPre);
      gl_FragColor=vec4(aerial(col,d,vR),1.);${TAIL}}` }), spots.length);
  const look = new Float32Array(spots.length * 4), pal = ['#efece2', '#e4dcc6', '#d6dcdd', '#c9b795', '#f4f3ee', '#b7c4b6', '#d9c7b0', '#8f9da3', '#c78f6a'].map(C);
  spots.forEach((s, i) => { hm.setMatrixAt(i, M(s[0], s[1] - .6, s[2], 0, R(6.28), 0, [R(8, 13), R(3.2, 5.4), R(6.5, 9)])); const c = pal[R(pal.length) | 0]; look.set([c.r * .62, c.g * .62, c.b * .62, R()], i * 4); }); hm.geometry.setAttribute('look', new THREE.InstancedBufferAttribute(look, 4)); hm.frustumCulled = false; scene.add(hm);
  // street lights
  const lp = [], lk = []; for (const s of spots) if (R() < .55) { lp.push(s[0] + R(-20, 20), s[1] + 7, s[2] + R(-20, 20)); lk.push(R()); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('k', new THREE.Float32BufferAttribute(lk, 1));
  const lights = new THREE.Points(lg, new THREE.ShaderMaterial({ uniforms: U, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    vertexShader: PULL + `attribute float k;uniform float uPx,uExt,uPre,uDusk,uTime;varying vec3 vC;void main(){float r;vec3 q=pull(position,r);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);gl_PointSize=uPx*(1.6+420./(r+90.));float tw=.85+.15*sin(uTime*(3.+k*5.)+k*90.);vC=(k<.75?vec3(1.,.88,.72):vec3(1.,.55,.2))*uDusk*min(1.4,uPre*2.2e-5*(260./(r+150.)+.12))*exp(-r*uExt)*tw;}`,
    fragmentShader: `varying vec3 vC;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC*(exp(-d*d*7.)),1.);${TAIL}}` })); lights.frustumCulled = false; scene.add(lights);

  // the Brooklyn wind turbine, on its ridge 2.8 km west (position approximate)
  const te = -2758, tn = 444, ty = L.at(te, tn).h - 3, k = 2795, kk = (70 + 90 * Math.log(k / 70)) / k, tg = new THREE.Group(); tg.position.set(te, ty, -tn).sub(EYEV).multiplyScalar(kk).add(EYEV); tg.scale.setScalar(kk);
  const mat = new THREE.MeshBasicMaterial({ color: '#fff' }), tw = new Build(); tw.cyl(0, 22, 0, 1.9, 1.1, 46, '#fff', 10); tw.box(0, 46, 0, 5, 2.6, 2.6, '#fff'); tg.add(tw.mesh(mat, false)); const rot = new THREE.Group(), bl = new Build();
  for (let i = 0; i < 3; i++) bl.add(new THREE.CylinderGeometry(.35, 1.1, 21, 6), new THREE.Matrix4().makeRotationX(i * 2.0944).multiply(M(0, 11, 0, 0, 0, 0, [.35, 1, 1])), C('#fff')); rot.add(bl.mesh(mat, false)); rot.position.set(3.4, 46, 0); tg.add(rot); scene.add(tg);
  return { turbine: { rot, mat, tg } };
}

function makeStars(scene, bytes, U) {
  const n = bytes.length / 6, dv = new DataView(bytes.buffer, bytes.byteOffset), p = new Float32Array(n * 3), c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const ra = dv.getUint16(i * 6, true) / 65535 * 2 * Math.PI, de = dv.getUint16(i * 6 + 2, true) / 65535 * Math.PI - Math.PI / 2, m = bytes[i * 6 + 4] / 25 - 2, bv = bytes[i * 6 + 5] / 90 - .5;
    p.set([Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)], i * 3); const t = clamp((bv + .3) / 2), col = [mix(.68, 1, smooth(0, .45, t)), mix(.8, .72, t), mix(1, .42, t)]; c.set([...col, 10 ** (-.4 * m)], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('star', new THREE.BufferAttribute(c, 4));
  const s = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    vertexShader: `attribute vec4 star;uniform mat3 uEq;uniform float uPx,uPre,uTime,uFogK;varying vec3 vC,vD;void main(){vec3 d=uEq*position;vD=d;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*d*500.,1.);
      float e=max(d.y,.01),b=star.a*2.6e-5*uPre;float tw=1.+.35*(1.-e)*sin(uTime*(9.+fract(position.x*91.)*8.)+position.y*400.);b*=tw*exp(-.12/e-uFogK/e);
      gl_PointSize=uPx*clamp(1.7+1.1*log(1.+b*1.5),1.7,5.);vC=star.rgb*min(b,3.);if(d.y<-.01||b<.004)gl_Position=vec4(2.,2.,2.,1.);}`,
    fragmentShader: SKY_COMMON + `varying vec3 vC,vD;void main(){float d=length(gl_PointCoord-.5)*2.;float a=cloud(normalize(vD)).a;gl_FragColor=vec4(vC*exp(-d*d*5.)*a*a,1.);${TAIL}}` }));
  s.frustumCulled = false; s.renderOrder = -9; scene.add(s); return s;
}
// equatorial to local axes for a moment in time
function starMatrix(ms, m3) { const cols = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => horizontal(Math.atan2(v[1], v[0]), Math.asin(v[2]), ms)); return m3.set(cols[0][0], cols[1][0], cols[2][0], cols[0][1], cols[1][1], cols[2][1], cols[0][2], cols[1][2], cols[2][2]); }

// ---------- rain: drop sizes follow Marshall-Palmer, fall speeds follow Atlas et al. ----------
function makeRain(scene, U, small) {
  const N = small ? 6000 : 13000, q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
  const s = new Float32Array(N * 4).map(() => Math.random()); q.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); q.instanceCount = N;
  const drops = new THREE.Mesh(q, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: SSTEP + `attribute vec4 seed;uniform vec3 uEye,uW,uAmb,uSunL;uniform float uFall,uLam,uPixel,uTimeR,uHail;varying float vA;varying vec2 vQ;
      void main(){float D=min(5.8,.5-log(1.-seed.w*.995)/uLam);float vt=9.65-10.3*exp(-.6*D);D=mix(D,6.,uHail);vt=mix(vt,11.,uHail);vec3 v=vec3(uW.x*.62,-vt,uW.z*.62),B=vec3(14.,8.,14.);
      vec3 p=seed.xyz*B+vec3(v.x*uTimeR,-uTimeR*vt,v.z*uTimeR);vec3 o=uEye-vec3(7.,2.2,7.);p=mod(p-o,B)+o;vec3 tail=-v*mix(.017,.004,uHail);
      float dist=length(p-uEye);vec3 side=normalize(cross(v,p-uEye));float w=D*.00055,m=dist*uPixel*.85,W=max(w,m);vec3 x=p+tail*position.y+side*position.x*W;
      vQ=position.xy;vA=min(1.,w/m*2.4)*sstep(.35,1.1,dist)*sstep(8.,5.5,dist);if(p.x>4.3&&p.y<3.05)vA=0.;gl_Position=projectionMatrix*viewMatrix*vec4(x,1.);}`,
    fragmentShader: `uniform vec3 uAmb,uSunL,uLampC;uniform float uHail;varying float vA;varying vec2 vQ;void main(){float a=vA*(1.-vQ.x*vQ.x)*sin(clamp(vQ.y,0.,1.)*3.1416);vec3 c=uAmb*mix(2.3,3.,uHail)+uSunL*.09+uLampC;gl_FragColor=vec4(c,a*mix(.8,.95,uHail));${TAIL}}` })); drops.frustumCulled = false; drops.renderOrder = 6; scene.add(drops);
  // splashes: a tiny crown and a spreading ripple where drops land
  const K = small ? 500 : 1100, sg = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1); sg.setAttribute('position', pl.attributes.position); sg.setAttribute('uv', pl.attributes.uv); sg.setIndex(pl.index); sg.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(K * 4).map(() => Math.random()), 4)); sg.instanceCount = K;
  const sp = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: SSTEP + `attribute vec4 seed;uniform vec3 uEye;uniform float uTimeR;varying vec2 vU;varying float vT,vK;float h(float n){return fract(sin(n)*43758.5453);}
      void main(){float c=uTimeR*(2.6+seed.z)+seed.w*9.,n=floor(c);vT=fract(c);vK=step(.45,seed.y);float a=h(n*1.3+seed.x*71.)*6.283,r=.7+6.*sqrt(h(n*2.7+seed.y*37.));vec3 p=uEye+vec3(cos(a)*r,0.,sin(a)*r);
      bool deck=p.x>2.4;p.y=deck?.186:.02;float s=mix(.03,.055,vT);vec3 q;if(vK>.5||!deck){vK=1.;vec3 e=normalize(vec3(uEye.z-p.z,0.,p.x-uEye.x));q=p+e*position.x*s+vec3(0.,(position.y+.5)*s*sin(vT*3.14),0.);}else q=p+vec3(position.x,0.,position.y)*.09*vT;
      vU=uv;if(p.x>4.25||p.x<-9.9||abs(p.z)>7.3)q.y=-9.;gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
    fragmentShader: SSTEP + `uniform vec3 uAmb,uSunL,uLampC;varying vec2 vU;varying float vT,vK;void main(){vec2 p=vU*2.-1.;float a;if(vK>.5){float r=length(vec2(p.x,(vU.y)*1.2));a=sstep(.35,.0,abs(r-.7))*step(.3,fract(atan(p.x,vU.y+.1)*3.));}else{float r=length(p);a=sstep(.2,0.,abs(r-.8));}gl_FragColor=vec4(uAmb*1.8+uSunL*.12+uLampC,a*(1.-vT)*.6);${TAIL}}` })); sp.frustumCulled = false; sp.renderOrder = 5; scene.add(sp);
  return { drops, sp, N, K };
}
function makeBolt(scene) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(900 * 3), 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#e6ecff', side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false })); m.frustumCulled = false; m.renderOrder = -8; m.visible = false; scene.add(m);
  m.strike = (az, top) => { const p = g.attributes.position; let n = 0; const rr = Math.random, dir = a => [Math.sin(a), -Math.cos(a)]; const seg = (a0, y0, a1, y1, w) => { if (n > 893) return; const [x0, z0] = dir(a0), [x1, z1] = dir(a1), D = 400, k = w / 2, a = [a0 - k, a0 + k, a1 - k, a1 + k].map(dir); for (const [i, y] of [[0, y0], [1, y0], [2, y1], [1, y0], [3, y1], [2, y1]]) p.setXYZ(n++, EYE[0] + a[i][0] * D, EYE[1] + y * D, EYE[2] + a[i][1] * D); };
    const run = (a, y, end, w, d) => { while (y > end) { const s = .008 + rr() * .016, a1 = a + (rr() - .5) * .026, y1 = y - s; seg(a, y, a1, y1, w); a = a1; y = y1; if (d < 2 && rr() < .16) run(a + .001, y, Math.max(end, y - .05 - rr() * .1), w * .45, d + 1); } }; run(az, top, .01, .0032, 0); g.setDrawRange(0, n); p.needsUpdate = true; };
  return m;
}
