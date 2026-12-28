// The backyard: everything that can be seen from the deck. x east, y up, z south, metres.
// The house is on the east side; the yard looks west to the Brooklyn hills.
const EYE = [1.7, 1.86, 0.9];
const windU = { uT: { value: 0 }, uW: { value: new THREE.Vector3(1, 0, 0) }, uWet: { value: 0 } };
let seed = 11; const R = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
const C = h => new THREE.Color(h);

// ---------- small geometry builder: many parts, one draw call ----------
class Build {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.w = []; }
  add(g, m, col = C('#fff'), sway = 0, uvScale) {
    const o = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); const ly = v.y; v.applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.u.push(U.getX(i) * (uvScale ? uvScale[0] : 1) + (uvScale ? uvScale[2] || 0 : 0), U.getY(i) * (uvScale ? uvScale[1] : 1)); this.c.push(col.r, col.g, col.b);
      this.w.push(typeof sway === 'function' ? sway(this.p[this.p.length - 2], ly) : sway);
    }
    const I = g.index; if (I) for (let i = 0; i < I.count; i++) this.i.push(o + I.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(o + i);
    return this;
  }
  box(x, y, z, w, h, d, col, ry = 0, rz = 0, rx = 0, uv) { return this.add(new THREE.BoxGeometry(w, h, d), M(x, y, z, rx, ry, rz), C(col), 0, uv); }
  cyl(x, y, z, r0, r1, h, col, n = 10, rx = 0, rz = 0) { return this.add(new THREE.CylinderGeometry(r1, r0, h, n), M(x, y, z, rx, 0, rz), C(col)); }
  geo() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('sway', f(this.w, 1)); g.setIndex(this.i); return g;
  }
  mesh(mat, shadow = true) { const m = new THREE.Mesh(this.geo(), mat); m.castShadow = m.receiveShadow = shadow; return m; }
}
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
function M(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)); }

// ---------- painted textures ----------
function paint(w, h, fn, rep, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(...rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const woodTex = () => paint(256, 512, (g, w, h) => {
  g.fillStyle = '#d8d2c8'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) { const x = R(w), a = R(.03, .16); g.strokeStyle = R() < .6 ? `rgba(70,58,46,${a})` : `rgba(255,250,240,${a})`; g.lineWidth = R(.5, 2); g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + R(-9, 9), h * .3, x + R(-9, 9), h * .6, x + R(-3, 3), h); g.stroke(); }
  for (let i = 0; i < 5; i++) { const x = R(w), y = R(h); for (let r = 9; r > 1; r -= 2) { g.strokeStyle = 'rgba(60,45,32,.35)'; g.beginPath(); g.ellipse(x, y, r * .6, r * 1.5, 0, 0, 7); g.stroke(); } }
});
const leafTex = (cols, n = 26, long = .15) => paint(256, 256, (g, w) => {
  for (let i = 0; i < n; i++) { const a = R(6.28), r = Math.sqrt(R()) * w * .36, L = w * R(.8, 1.15) * long; g.save(); g.translate(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); g.rotate(a + R(-1, 1)); g.fillStyle = cols[i % cols.length];
    g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * .62, L, 0); g.quadraticCurveTo(0, L * .62, -L, 0); g.fill(); g.strokeStyle = 'rgba(255,255,230,.28)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore(); }
});
const lawnTex = () => paint(512, 512, (g, w) => {
  g.fillStyle = '#4b5a2c'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 15000; i++) { const x = R(w), y = R(w), l = R(3, 10), a = R(6.28); g.strokeStyle = `hsla(${R(62, 96)},${R(26, 46)}%,${R(14, 40)}%,.5)`; g.lineWidth = R(.7, 1.7); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
}, [7, 8]);
const concreteTex = () => paint(256, 256, (g, w) => { g.fillStyle = '#a5a29a'; g.fillRect(0, 0, w, w); for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${R() < .5 ? '40,40,38' : '235,232,222'},${R(.05, .2)})`; g.fillRect(R(w), R(w), R(1, 3), R(1, 3)); } });

// ---------- wind bending, shared by every plant ----------
const WIND = `uniform float uT;uniform vec3 uW;
vec3 gust(vec3 p){float s=length(uW)+.001;vec2 q=p.xz-uW.xz*uT*.35;float a=sin(q.x*.55+q.y*.35)*.5+sin(q.x*1.3-q.y*1.7+uT*1.3)*.3+sin(uT*(2.2+s*.12)+p.x*4.+p.z*5.)*.25;return uW*(.55+.6*a);}
`;
function bendy(mat, amount, flutter = 0, instanced = false) {
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, windU);
    s.vertexShader = WIND + 'attribute float sway;\n' + s.vertexShader.replace('#include <project_vertex>', `
      vec4 wp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      wp=instanceMatrix*wp;
      #endif
      vec3 g0=gust(wp.xyz)*${amount.toFixed(4)}*sway; float gl=length(g0); g0*=1./(1.+gl*.9); wp.xyz+=g0; wp.y-=dot(g0,g0)*.45;
      ${flutter ? `wp.xyz+=sin(uT*vec3(7.1,9.3,8.2)+wp.xyz*21.)*${flutter.toFixed(4)}*min(length(uW),14.)*sway;` : ''}
      vec4 mvPosition=viewMatrix*modelMatrix*wp; gl_Position=projectionMatrix*mvPosition;`)
      .replace('#include <worldpos_vertex>', `#if defined(USE_ENVMAP)||defined(DISTANCE)||defined(USE_SHADOWMAP)||defined(USE_TRANSMISSION)||NUM_SPOT_LIGHT_COORDS>0
      vec4 worldPosition=modelMatrix*wp;
      #endif`); };
  mat.customProgramCacheKey = () => 'b' + amount + flutter; return mat;
}
const wettable = []; // [material, dry roughness, wet roughness, dry colour, darkening]
const std = (o, wet) => { const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, ...o }); if (wet) wettable.push([m, m.roughness, wet[0], m.color.clone(), wet[1]]); return m; };

function makeYard(scene, small) {
  const Y = { leaves: [], glow: [] }, add = o => (scene.add(o), o), wood = woodTex(), shadeBase = y => clamp(.45 + y * .9, .45, 1);
  // ---- lawn and ground
  const lawn = std({ map: lawnTex(), roughness: 1 }, [.55, .62]); Y.lawn = lawn;
  const gnd = add(new THREE.Mesh(new THREE.PlaneGeometry(13.4, 15), lawn)); gnd.rotation.x = -Math.PI / 2; gnd.position.set(-3.7, 0, 0); gnd.receiveShadow = true;
  const far = add(new THREE.Mesh(new THREE.RingGeometry(.1, 75, 48), std({ color: '#39452b', roughness: 1 }))); far.rotation.x = -Math.PI / 2; far.position.y = -.06;

  const blade = new THREE.BufferGeometry(), bp = [], bn = [], bs = [], bi = [], bc = [], bu = [];
  for (let k = 0; k < (small ? 6 : 8); k++) { const a = R(6.28), x = R(-.06, .06), z = R(-.06, .06), h = R(.035, .085), w = R(.0022, .004), lx = R(-.03, .03), lz = R(-.03, .03), c = Math.cos(a) * w, s = Math.sin(a) * w, o = bp.length / 3;
    bp.push(x - c, 0, z - s, x + c, 0, z + s, x - c * .7 + lx * .35, h * .6, z - s * .7 + lz * .35, x + c * .7 + lx * .35, h * .6, z + s * .7 + lz * .35, x + lx, h, z + lz);
    for (let i = 0; i < 5; i++) { bn.push(0, 1, 0); bu.push(0, 0); } bs.push(0, 0, .5, .5, 1); [.42, .42, .85, .85, 1.12].forEach(v => bc.push(v, v, v)); bi.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); }
  const f = (a, n) => new THREE.Float32BufferAttribute(a, n);
  blade.setAttribute('position', f(bp, 3)); blade.setAttribute('normal', f(bn, 3)); blade.setAttribute('sway', f(bs, 1)); blade.setAttribute('color', f(bc, 3)); blade.setAttribute('uv', f(bu, 2)); blade.setIndex(bi);
  const gm = bendy(std({ vertexColors: true, side: THREE.DoubleSide, roughness: .8 }, [.6, .75]), .006); Y.grass = gm;
  const N = small ? 16000 : 46000, gr = new THREE.InstancedMesh(blade, gm, N); let n = 0;
  while (n < N) { const near = R() < .62, a = R(6.28), q = near ? 1.2 + R() * 6 : 0, x = near ? EYE[0] + Math.cos(a) * q : R(-9.9, 2.35), z = near ? EYE[2] + Math.sin(a) * q : R(-7.35, 7.35);
    if (x > 2.3 || x < -9.9 || Math.abs(z) > 7.35 || STONES.some(s => Math.hypot(x - s[0], z - s[1]) < .27)) continue;
    const edge = Math.min(x + 10, 7.5 - Math.abs(z)), tall = edge < .3 ? 1.9 : 1; gr.setMatrixAt(n, M(x, 0, z, 0, R(6.28), 0, [1.2, R(.7, 1.3) * tall, 1.2])); const v = R(.72, 1.12); gr.setColorAt(n, new THREE.Color(v * R(.88, 1.12), v, v * R(.75, 1))); n++; }
  gr.receiveShadow = true; gr.frustumCulled = false; add(gr); Y.lawnBlades = gr;

  // ---- paling fence, weathered pine
  const fence = new Build(), pale = (x, z, ry, i) => { const h = 1.8 + R(-.025, .025), t = R(.72, 1.04), g = R(.93, 1.03);
    const b = new THREE.BoxGeometry(.142, h, .019, 1, 3, 1); fence.add(b, M(x, h / 2 + .03, z, R(-.006, .006), ry, R(-.007, .007)), new THREE.Color(.50 * t, .455 * t * g, .40 * t), 0, [.5, 1, R()]); };
  for (let z = -7.43, i = 0; z < 7.5; z += .147, i++) pale(-10, z, Math.PI / 2, i);
  for (let x = -9.93, i = 0; x < 5.2; x += .147, i++) { pale(x, -7.5, 0, i); pale(x, 7.5, 0, i); }
  for (const y of [.35, 1.05, 1.6]) { fence.box(-9.95, y, 0, .045, .09, 15, '#83786a'); fence.box(-2.4, y, -7.45, 15.2, .09, .045, '#83786a'); fence.box(-2.4, y, 7.45, 15.2, .09, .045, '#83786a'); }
  for (let z = -7.4; z < 7.6; z += 2.45) fence.box(-9.9, .92, z, .1, 1.84, .1, '#7a7063');
  for (let x = -7.5; x < 5; x += 2.4) { fence.box(x, .92, -7.4, .1, 1.84, .1, '#7a7063'); fence.box(x, .92, 7.4, .1, 1.84, .1, '#7a7063'); }
  const fg = fence.geo(), fc = fg.attributes.color, fp = fg.attributes.position; for (let i = 0; i < fc.count; i++) { const k = shadeBase(fp.getY(i)); fc.setXYZ(i, fc.getX(i) * k, fc.getY(i) * (k + .03), fc.getZ(i) * k); }
  const woodMat = std({ map: wood, bumpMap: wood, bumpScale: 1.2, vertexColors: true, roughness: .88 }, [.5, .6]);
  const fm = add(new THREE.Mesh(fg, woodMat)); fm.castShadow = fm.receiveShadow = true;

  // ---- deck
  const deck = new Build(); for (let x = 2.46; x < 5; x += .143) { const t = R(.8, 1.05); deck.box(x, .165, 0, .136, .03, 12.4, new THREE.Color(.47 * t, .34 * t, .24 * t), 0, 0, 0, [.5, 6, R()]); }
  deck.box(2.4, .08, 0, .04, .16, 12.4, '#5d4a39'); for (const [x, z] of STONES) deck.cyl(x, .012, z, .27, .265, .05, '#8f8c84', 20);
  add(deck.mesh(std({ map: wood, bumpMap: wood, bumpScale: .8, vertexColors: true, roughness: .72 }, [.16, .55])));

  // ---- the house: weatherboards, iron roof, ranch slider
  const h = new Build(), wall = '#e6e2d4';
  for (let y = .28; y < 2.86; y += .15) { h.box(5.06, y, 0, .03, .165, 12.6, wall, 0, .11); h.box(5.046, y - .083, 0, .03, .014, 12.6, '#8d897c'); }
  h.box(5.03, 1.5, -6.32, .1, 2.75, .12, '#f4f2ea'); h.box(5.03, 1.5, 6.32, .1, 2.75, .12, '#f4f2ea'); h.box(9.2, 1.4, 0, 8.2, 2.7, 12.5, wall);
  h.box(4.72, 2.86, 0, .72, .03, 13.3, '#f1efe6'); h.box(4.36, 2.9, 0, .03, .2, 13.4, '#f4f2ea'); // soffit, fascia
  h.cyl(4.29, 2.95, 0, .062, .062, 13.5, '#dcdad0', 12, Math.PI / 2); h.cyl(4.95, 1.4, -6.2, .035, .035, 2.8, '#dcdad0', 10);
  const frame = (z, y, w, hh, mull) => { const t = .07, c = '#fbfaf5'; h.box(5, y + hh / 2, z, .09, t, w + t, c); h.box(5, y - hh / 2, z, .12, t, w + t * 2, c); for (const s of [-1, 1]) h.box(5, y, z + s * w / 2, .09, hh, t, c); for (let i = 1; i < mull; i++) h.box(5, y, z - w / 2 + w * i / mull, .07, hh, .045, c); };
  WINDOWS.forEach(w => frame(...w));
  add(h.mesh(std({ vertexColors: true, roughness: .55 }, [.3, .85])));
  const room = paint(512, 320, (g, w, hh) => { const a = g.createLinearGradient(0, 0, 0, hh); a.addColorStop(0, '#ffdfa8'); a.addColorStop(.7, '#d99a58'); a.addColorStop(1, '#6b4526'); g.fillStyle = a; g.fillRect(0, 0, w, hh);
    g.fillStyle = '#8a5a35'; g.fillRect(w * .1, hh * .22, w * .22, hh * .22); g.fillStyle = '#c9a77a'; g.fillRect(w * .12, hh * .25, w * .18, hh * .16); g.fillStyle = '#4e382b'; g.fillRect(w * .45, hh * .62, w * .42, hh * .3); g.fillStyle = '#6d4c39'; g.fillRect(w * .47, hh * .52, w * .38, hh * .16);
    const l = g.createRadialGradient(w * .4, hh * .33, 4, w * .4, hh * .33, 120); l.addColorStop(0, '#fffbe6'); l.addColorStop(.25, '#ffe6ad'); l.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = l; g.fillRect(0, 0, w, hh);
    for (const s of [0, 1]) for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#e9d2a6' : '#c9a671'; g.fillRect(s ? w - 60 + i * 10 : i * 10, 0, 10, hh); } });
  const glass = new THREE.MeshStandardMaterial({ color: '#5d6a70', roughness: .13, metalness: .9, emissive: '#fff', emissiveMap: room, emissiveIntensity: 0, envMapIntensity: 1.3 }); Y.glow.push([glass, 1]);
  for (const [z, y, w, hh] of WINDOWS) { const g = add(new THREE.Mesh(new THREE.PlaneGeometry(w, hh), glass)); g.position.set(4.985, y, z); g.rotation.y = -Math.PI / 2; }
  const iron = (w, l, col) => { const n = Math.round(l / .076) * 6, g = new THREE.PlaneGeometry(w, l, 1, n), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getY(i) / .076 * 6.283) * .009); g.computeVertexNormals(); return new THREE.Mesh(g, std({ color: col, roughness: .42, metalness: .35, side: THREE.DoubleSide }, [.15, .8])); };
  const roof = add(iron(5.1, 13.5, '#7c2f2a')); roof.rotation.set(-Math.PI / 2, .42, 0, 'ZYX'); roof.rotation.set(-Math.PI / 2, 0, 0); { const g = roof.geometry; g.rotateX(-Math.PI / 2); g.rotateZ(.42); roof.rotation.set(0, 0, 0); roof.position.set(4.28 + 2.33, 3.0 + 1.04, 0); } roof.castShadow = true;

  // ---- garden shed (north-west corner)
  const shed = new Build(); shed.box(-8.55, 1, -6.15, 2.1, 2, 1.9, '#61736a'); shed.box(-7.485, .92, -6.1, .03, 1.75, .82, '#53645c'); shed.box(-7.46, .95, -5.78, .04, .12, .03, '#c8c8c4');
  for (let z = -7.05; z < -5.2; z += .1) shed.box(-7.495, 1, z, .012, 1.98, .05, '#6a7d73'); for (let x = -9.55; x < -7.5; x += .1) shed.box(x, 1, -5.195, .05, 1.98, .012, '#6a7d73');
  add(shed.mesh(std({ vertexColors: true, roughness: .5, metalness: .2 }, [.25, .8]))); const sr = add(iron(2.4, 2.2, '#48574f')); sr.geometry.rotateX(-Math.PI / 2); sr.geometry.rotateZ(-.16); sr.position.set(-8.5, 2.18, -6.15); sr.castShadow = true;

  // ---- barbecue, table, chairs, planter
  const s = new Build(), bk = '#24272a'; s.box(4.35, .62, -4.7, .55, .1, 1.05, bk); s.box(4.35, .4, -4.7, .5, .36, .9, '#3a3e42'); s.add(new THREE.CylinderGeometry(.27, .27, 1, 20, 1, false, 0, Math.PI), M(4.35, .67, -4.7, Math.PI / 2, 0, Math.PI / 2 - Math.PI / 2), C(bk)); s.box(4.02, .78, -4.7, .025, .025, .6, '#c9ccce');
  s.box(4.35, .64, -5.45, .5, .03, .42, '#8d9194'); s.box(4.35, .64, -3.95, .5, .03, .42, '#8d9194'); for (const z of [-5.1, -4.3]) for (const x of [4.12, 4.58]) s.cyl(x, .3, z, .02, .02, .28, '#777', 8);
  for (let i = 0; i < 5; i++) s.box(3.35 + i * .15, .9, 4.1, .14, .035, 1.35, '#9b6d45'); for (const z of [3.6, 4.6]) for (const x of [3.42, 3.88]) s.box(x, .53, z, .06, .72, .06, '#80572f');
  const chair = (x, z, r) => { const m = M(x, .18, z, 0, r); const b = (a, y, c, w, hh, d, rx = 0) => s.add(new THREE.BoxGeometry(w, hh, d), m.clone().multiply(M(a, y, c, rx)), C('#a87a4e')); for (let i = 0; i < 5; i++) b(0, .43, -.18 + i * .09, .46, .02, .08); for (let i = 0; i < 4; i++) b(0, .58 + i * .11, -.25 - i * .02, .46, .085, .018, -.15); for (const a of [-.22, .22]) { b(a, .21, .2, .04, .42, .04); b(a, .45, -.24, .04, .9, .04, -.12); b(a, .62, -.02, .05, .025, .46); } };
  chair(2.95, 4.1, Math.PI / 2); chair(3.62, 5.2, Math.PI);
  for (const [x, z, w, d] of [[-1.2, 6.55, 3.2, .05], [-1.2, 7.25, 3.2, .05], [-2.8, 6.9, .05, .75], [.4, 6.9, .05, .75]]) for (const y of [.12, .34]) s.box(x, y, z, w, .21, d, '#8b6a48');
  s.box(-1.2, .38, 6.9, 3.1, .04, .66, '#2f231a');
  add(s.mesh(std({ vertexColors: true, roughness: .6 }, [.25, .65])));

  // ---- plants
  const card = new THREE.PlaneGeometry(1, 1); card.setAttribute('sway', f([1, 1, 1, 1], 1));
  const canopy = (list, tex, size, cast, tint, bend = .02, flut = .0011) => { const m = bendy(std({ map: tex, alphaTest: .42, side: THREE.DoubleSide, roughness: .62 }, [.52, .8]), bend, flut); const im = new THREE.InstancedMesh(card, m, list.length);
    list.forEach((l, i) => { im.setMatrixAt(i, M(l[0], l[1], l[2], R(-1.2, 1.2), R(6.28), R(6.28), size * R(.7, 1.25))); const v = (l[3] ?? 1) * R(.8, 1.12); im.setColorAt(i, tint ? tint(v) : new THREE.Color(v, v, v)); });
    // light leaves by where they sit in the canopy, not by the flat card
    const old = m.onBeforeCompile, ctr = list.c || [0, 0, 0], cg = card.clone(); cg.setAttribute('ctr', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(l => l[4] || ctr)), 3)); im.geometry = cg; m.onBeforeCompile = sh => { old(sh); sh.vertexShader = 'attribute vec3 ctr;\n' + sh.vertexShader.replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>\nvec3 lc=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz-ctr;transformedNormal=normalize((viewMatrix*vec4(normalize(lc+vec3(0.,.35,0.)),0.)).xyz+transformedNormal*.35);`); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); }; m.customProgramCacheKey = () => 'c' + bend;
    im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; if (cast) { im.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: .42 }); } add(im); return im; };
  const bark = std({ vertexColors: true, map: wood, bumpMap: wood, bumpScale: 2, roughness: .95 }, [.6, .6]); bendy(bark, .02);
  const limb = (b, a, c, r0, r1, col, sw) => { const v = c.clone().sub(a), L = v.length(), m = new THREE.Matrix4().compose(a.clone().addScaledVector(v, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), new THREE.Vector3(1, 1, 1)); b.add(new THREE.CylinderGeometry(r1, r0, L * 1.03, 7), m, C(col), sw, [1, L]); };
  // plum tree: blossom, leaf, autumn colour, bare
  const tw = new Build(), tips = []; tips.c = [-5.2, 2.6, -4.9]; const V = (x, y, z) => new THREE.Vector3(x, y, z), sw = y => clamp((y - .6) / 3) ** 1.5;
  (function grow(a, d, L, r, k) { const c = a.clone().addScaledVector(d, L); limb(tw, a, c, r, r * .72, '#6a5c50', sw); if (k < 3) for (let i = 0; i < 4; i++) { const q = a.clone().lerp(c, R(.3, 1)); tips.push([q.x + R(-.26, .26), q.y + R(-.2, .26), q.z + R(-.26, .26), .72 + .16 * clamp(q.y - 1.6, 0, 2)]); } if (!k) return;
    const m = k > 4 ? 4 : R() < .45 ? 3 : 2; for (let i = 0; i < m; i++) { const e = d.clone().add(V(R(-.75, .75), R(-.12, .5), R(-.75, .75))).normalize(); grow(c, e, L * R(.7, .88), r * .68, k - 1); } })(V(-5.2, 0, -4.9), V(.04, 1, .03).normalize(), 1.05, .085, 5);
  const tm = add(tw.mesh(bark)); const plum = canopy(tips, leafTex(['#fff', '#e9ece2', '#f6f6ee', '#d5dacb'], 20, .17), .34, true); Y.plum = plum; Y.plumMax = tips.length;
  plum.customDepthMaterial = undefined;
  // ti kouka (cabbage tree): forked trunks with strap-leaf heads
  const strap = (b, o, dir, L, w, droop, col, sway) => { const side = V(-dir.z, 0, dir.x).normalize(), P = [], NN = [], U = [], I = [], n = 6; for (let i = 0; i <= n; i++) { const t = i / n, ww = w * (t < .15 ? .5 + t * 3.3 : 1 - ((t - .15) / .85) ** 2.2), q = o.clone().addScaledVector(dir, L * t).add(V(0, -droop * L * t * t, 0)); P.push(q.x - side.x * ww, q.y + ww * .35, q.z - side.z * ww, q.x + side.x * ww, q.y + ww * .35, q.z + side.z * ww); const u = V(-dir.x * dir.y, 1, -dir.z * dir.y).normalize(); NN.push(u.x, u.y, u.z, u.x, u.y, u.z); U.push(0, t, 1, t); if (i < n) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', f(P, 3)); g.setAttribute('normal', f(NN, 3)); g.setAttribute('uv', f(U, 2)); g.setIndex(I); const y0 = o.y; b.add(g, new THREE.Matrix4(), col, y => sway); for (let i = 0; i <= n; i++) { const k = b.w.length - (n - i + 1) * 2; b.w[k] = b.w[k + 1] = sway * (.25 + .75 * (i / n)); } };
  const ct = new Build(), cl = new Build(), heads = [[V(-8.6, 3.5, 5), .9], [V(-9.15, 2.9, 4.5), .8], [V(-8.2, 4.1, 5.5), .95]]; limb(ct, V(-8.7, 0, 5), V(-8.65, 1.7, 5), .15, .12, '#8a7f70', 0); heads.forEach(([p]) => limb(ct, V(-8.65, 1.65, 5), p, .1, .075, '#8a7f70', y => .3 * sw(y)));
  for (const [p, k] of heads) for (let i = 0; i < (small ? 75 : 120); i++) { const a = R(6.28), e = R(-.55, 1.35), dir = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), v = R(.75, 1.1), dry = e < -.35; strap(cl, p, dir, R(.65, .95) * k, .022, .3, dry ? new THREE.Color(.42 * v, .33 * v, .19 * v) : new THREE.Color(.19 * v, .27 * v, .09 * v), 1); }
  add(ct.mesh(std({ vertexColors: true, map: wood, bumpMap: wood, bumpScale: 3 }, [.6, .6])));
  // harakeke (flax) along the back fence, and planter greens
  const flax = (x, z, k, n, a1 = '#4a6130') => { const c0 = C(a1); for (let i = 0; i < n; i++) { const a = R(6.28), e = R(.75, 1.45), v = R(.65, 1.15); strap(cl, V(x + R(-.1, .1) * k, .02, z + R(-.14, .14) * k), V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), R(1, 1.6) * k, .034 * k, .35, new THREE.Color(c0.r * v, c0.g * v, c0.b * v), .8 * k); } };
  flax(-9.2, 1.6, 1.05, 46); flax(-9.3, -.4, .8, 34, '#5c5a34'); flax(-9.1, -2.6, 1, 42); flax(-6.6, 6.9, .7, 30, '#6a4a3c'); flax(1.7, -6.8, .75, 34);
  for (let i = 0; i < 11; i++) { const x = -2.6 + i * .28, k = R(.16, .3); for (let j = 0; j < 15; j++) { const a = R(6.28), e = R(.3, 1.3), v = R(.7, 1.2); strap(cl, V(x, .39, 6.9 + R(-.15, .15)), V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), k * R(.8, 1.4), i % 3 ? .035 : .012, .5, new THREE.Color(.17 * v, .32 * v, .08 * v), .35); } }
  const strapM = add(cl.mesh(bendy(std({ vertexColors: true, side: THREE.DoubleSide, roughness: .5 }, [.22, .8]), .022, .0005)));

  // ---- over the fence: pohutukawa, other trees, neighbours, power pole
  const pohu = leafTex(['#3c4f2b', '#50643a', '#2f4024', '#5d7046'], 34, .1), pts = [], red = [];
  const blob = (x, z, y, rx, ry, k, out) => { for (let i = 0; i < k; i++) { const a = R(6.28), u = R(-.35, 1), q = Math.sqrt(1 - u * u), r = R(.78, 1.05) * (1 + .16 * Math.sin(a * 5 + u * 6)); out.push([x + Math.cos(a) * q * rx * r, y + u * ry * r, z + Math.sin(a) * q * rx * r, .55 + .5 * clamp(u + .3), [x, y - .8, z]]); } };
  const k = small ? .5 : 1;
  blob(-16.5, -8.5, 3.2, 3.6, 2.9, 900 * k, pts); blob(-19, -5, 2.4, 2.4, 2.1, 420 * k, pts); blob(-15.5, 13, 2.6, 2.6, 2.3, 480 * k, pts); blob(3, -14, 2.3, 2.3, 2, 380 * k, pts); blob(-4, 17, 2.6, 3, 2.2, 420 * k, pts); pts.c = [-16.5, 2.4, -7];
  canopy(pts, pohu, .85, false, null, .012); blob(-16.5, -8.5, 3.3, 3.75, 3, 420 * k, red); red.c = [-16.5, 2.4, -8.5];
  Y.pohu = canopy(red.filter(p => p[1] > 3), leafTex(['#c3202a', '#a81a26', '#d8343a', '#8f1420'], 30, .07), .6, false, null, .012);
  const nb = new Build(), house = (x, z, w, d, hh, ry, wc, rc, y = -2.3) => { const m = M(x, y, z, 0, ry), q = (g, mm, c) => nb.add(g, m.clone().multiply(mm), C(c)); q(new THREE.BoxGeometry(w, hh, d), M(0, hh / 2, 0), wc); const rh = d * .28, sl = Math.hypot(d / 2 + .35, rh * (d / 2 + .35) / (d / 2)), an = Math.atan2(rh, d / 2);
    for (const s of [-1, 1]) q(new THREE.BoxGeometry(w + .6, .06, sl), M(0, hh + rh / 2 - .03, s * (d / 4 + .08), s * an), rc); const tri = new THREE.BufferGeometry(); tri.setAttribute('position', f([w / 2, hh, -d / 2, w / 2, hh + rh, 0, w / 2, hh, d / 2, -w / 2, hh, d / 2, -w / 2, hh + rh, 0, -w / 2, hh, -d / 2], 3)); tri.setAttribute('uv', f(Array(12).fill(0), 2)); tri.computeVertexNormals(); q(tri, M(0, 0, 0), wc);
    q(new THREE.BoxGeometry(.6, 1.5, .6), M(w * .22, hh + rh * .8, d * .16), '#8a4a38'); for (const s of [-1, 1]) for (let i = -1; i < 2; i++) { const g = new THREE.BoxGeometry(1.3, 1.1, .08), mm = M(i * w * .3, hh - 1.35, s * (d / 2 + .01)); q(new THREE.BoxGeometry(1.5, 1.3, .06), mm, '#f3f1ea'); lit.add(g, m.clone().multiply(mm), C(R() < .6 ? '#fff' : '#1a1a1a')); } }, lit = new Build();
  house(-25, 5, 10, 8, 4.4, 1.5, '#cfc6ab', '#4c5a55'); house(-27, -15, 9, 8, 5.4, 1.62, '#b9c7c9', '#7a3029'); house(-11, -23, 11, 8, 4.2, .06, '#e7e3d8', '#5a5f63'); house(-19, 21, 10, 8, 5.2, .5, '#d9b98f', '#3f474b'); house(1, 20, 10, 8, 4.6, .03, '#e9e6de', '#6e2d28'); house(6, -21, 9, 7, 4.9, 0, '#c4cdb8', '#50565a');
  nb.cyl(-13.6, 4.2, 6.2, .15, .11, 8.6, '#6f6457', 9); nb.box(-13.6, 8, 6.2, .1, .12, 2.2, '#6a5f52'); nb.box(-13.6, 7.3, 6.2, .1, .1, 1.5, '#6a5f52'); for (const z of [-.95, -.35, .35, .95]) nb.cyl(-13.6, 8.13, 6.2 + z, .03, .04, .14, '#d9d6cc', 6);
  add(nb.mesh(std({ vertexColors: true, roughness: .7 }, [.35, .8]), false));
  const lw = std({ vertexColors: true, color: '#0d1215', roughness: .08, metalness: .4, emissive: '#ffcf8a', emissiveIntensity: 0 }); lw.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=step(.5,vColor.r);'); }; Y.glow.push([lw, .35]); add(lit.mesh(lw, false));
  const wires = []; const wire = (a, b, sag) => { for (let i = 0; i < 20; i++) for (const t of [i / 20, (i + 1) / 20]) wires.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t); };
  for (const z of [-.95, -.35, .35, .95]) { wire([-13.6, 8.2, 6.2 + z], [-17, 8.6, -34 + z], 1); wire([-13.6, 8.2, 6.2 + z], [-11, 8, 42 + z], 1); } wire([-13.6, 7.3, 6.2], [5.2, 3.7, 4], .5);
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', f(wires, 3)); add(new THREE.LineSegments(wg, Y.wire = new THREE.LineBasicMaterial({ color: '#0b0c0d' })));

  // ---- football, free to roll in the wind
  const ball = add(new THREE.Mesh(new THREE.IcosahedronGeometry(.11, 4), std({ map: paint(256, 128, (g, w, hh) => { g.fillStyle = '#f1f0ea'; g.fillRect(0, 0, w, hh); g.fillStyle = '#1b1d20'; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { g.beginPath(); g.arc((i + (j % 2) * .5 + .25) * w / 6, (j + .5) * hh / 3, 11, 0, 7); g.fill(); } }), roughness: .45 }, [.15, .85]))); ball.castShadow = true; Y.ball = { m: ball, p: V(-2.4, .11, -1.6), v: V(0, 0, 0) };

  makeLine(Y, add);
  Y.lamp = add(new THREE.PointLight('#ffc98a', 0, 14, 2)); Y.lamp.position.set(4.3, 2.3, .4);
  return Y;
}
const STONES = [[1.9, 2.3], [1.2, 2.45], [.5, 2.55], [-.2, 2.7], [-.9, 2.85], [-1.6, 2.95]], WINDOWS = [[.6, 1.24, 2.7, 2.1, 2], [4.3, 1.65, 1.5, 1.2, 2], [-4.2, 1.65, 1.8, 1.2, 3]];

// ---------- rotary clothesline: washing is a mass-spring cloth, the frame turns on its pole ----------
function makeLine(Y, add) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), at = [-4.3, 2.9], H = 1.95, rot = new THREE.Group(); rot.position.set(at[0], 0, at[1]); add(rot);
  const steel = std({ color: '#b3b8ba', roughness: .35, metalness: .75 }, [.15, .85]), pole = new Build(); pole.cyl(0, 1, 0, .026, .026, 2, '#fff', 12);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; pole.add(new THREE.CylinderGeometry(.013, .013, 1.62, 8), M(Math.cos(a) * .8, H - .06, Math.sin(a) * .8, 0, -a, Math.PI / 2 + .1), C('#fff')); pole.add(new THREE.CylinderGeometry(.009, .009, .85, 6), M(Math.cos(a) * .32, H - .42, Math.sin(a) * .32, 0, -a, -.85), C('#fff')); } rot.add(pole.mesh(steel));
  const ln = []; for (const r of [.7, 1.05, 1.55]) for (let i = 0; i < 4; i++) for (const j of [i, i + 1]) ln.push(Math.cos(j * Math.PI / 2) * r, H + .03, Math.sin(j * Math.PI / 2) * r); const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(ln, 3)); rot.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#8f9698' }))); Y.lineMat = rot.children[1].material;
  const cloths = []; Y.line = { rot, cloths, th: .5, om: 0 };
  const stripes = (a, b) => paint(128, 128, (g, w) => { g.fillStyle = a; g.fillRect(0, 0, w, w); g.fillStyle = b; for (let i = 0; i < 5; i++) g.fillRect(0, 12 + i * 24, w, 9); for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${R(.06)})`; g.fillRect(R(w), R(w), 2, 1); } });
  const tee = paint(256, 256, (g, w) => { g.fillStyle = '#c9402f'; g.beginPath(); g.moveTo(70, 252); g.lineTo(70, 105); g.lineTo(28, 128); g.lineTo(6, 78); g.lineTo(84, 8); g.quadraticCurveTo(128, 44, 172, 8); g.lineTo(250, 78); g.lineTo(228, 128); g.lineTo(186, 105); g.lineTo(186, 252); g.fill(); });
  const items = [[0, 1.55, 1.7, 1.15, null, '#f2f1ec'], [1, 1.55, .7, 1.05, stripes('#eef0ee', '#2f6f86'), '#fff', -.45], [1, 1.55, .62, .68, tee, '#fff', .45], [2, 1.55, 1.1, .75, stripes('#d9a441', '#efe2c0'), '#fff', 0], [3, 1.55, .6, .55, null, '#4c6b8a', -.45], [3, 1.55, .72, .95, null, '#e3d9c6', .4]];
  for (const [side, r, w, h, map, col, off = 0] of items) { const nx = Math.max(6, Math.round(w / .1)), ny = Math.max(6, Math.round(h / .1)), g = new THREE.PlaneGeometry(w, h, nx, ny), n = (nx + 1) * (ny + 1), a0 = side * Math.PI / 2, A = V(Math.cos(a0) * r, 0, Math.sin(a0) * r), B = V(Math.cos(a0 + Math.PI / 2) * r, 0, Math.sin(a0 + Math.PI / 2) * r), mid = A.clone().add(B).multiplyScalar(.5), d = B.clone().sub(A).normalize();
    const home = []; for (let i = 0; i <= nx; i++) home.push(mid.clone().addScaledVector(d, off + (i / nx - .5) * w * .97).setY(H + .03 - .02 * Math.sin(i / nx * Math.PI)));
    const pos = new Float32Array(n * 3), prev = new Float32Array(n * 3); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const q = (j * (nx + 1) + i) * 3; pos[q] = prev[q] = at[0] + home[i].x; pos[q + 1] = prev[q + 1] = home[i].y - j * h / ny; pos[q + 2] = prev[q + 2] = at[1] + home[i].z; }
    g.attributes.position = new THREE.BufferAttribute(pos, 3); const m = new THREE.Mesh(g, std({ color: col, map, side: THREE.DoubleSide, roughness: .95, alphaTest: map === tee ? .5 : 0 }, [.7, .6])); m.castShadow = true; m.frustumCulled = false; if (map === tee) m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tee, alphaTest: .5 }); add(m); cloths.push({ g, pos, prev, nx, ny, w, h, home, m, hw: w / nx, hh: h / ny }); }
}
function stepLine(L, wind, t, dt, wet) {
  const at = L.rot.position, W = wind.length();
  // the frame weathercocks gently: wind torque against bearing friction
  const tq = .012 * W * W * Math.sin(2 * (Math.atan2(wind.z, wind.x) - L.th) + Math.sin(t * .37)) * (.6 + .5 * Math.sin(t * .9)); L.om += (tq * .35 - L.om * (1.1 + Math.abs(L.om))) * dt; L.th += L.om * dt; L.rot.rotation.y = -L.th;
  const c = Math.cos(L.th), s = Math.sin(L.th), mass = .3 * (1 + wet * 1.4), G = 9.81 * dt * dt, k = 0.5 * 1.2 * 1.25 / mass * dt * dt;
  for (const o of L.cloths) { const { pos, prev, nx, ny } = o, S = nx + 1, damp = 1 - .9 * dt;
    for (let j = 1; j <= ny; j++) for (let i = 0; i <= nx; i++) { const q = (j * S + i) * 3, a = ((j - (j < ny ? 0 : 1)) * S + i) * 3, l = (j * S + Math.max(0, i - 1)) * 3, r = (j * S + Math.min(nx, i + 1)) * 3, u = q - S * 3;
      const x1 = pos[r] - pos[l], y1 = pos[r + 1] - pos[l + 1], z1 = pos[r + 2] - pos[l + 2], x2 = pos[q] - pos[u], y2 = pos[q + 1] - pos[u + 1], z2 = pos[q + 2] - pos[u + 2];
      let n0 = y1 * z2 - z1 * y2, n1 = z1 * x2 - x1 * z2, n2 = x1 * y2 - y1 * x2; const m = Math.hypot(n0, n1, n2) || 1; n0 /= m; n1 /= m; n2 /= m;
      const f = .72 + .5 * Math.sin(t * 5.1 + pos[q] * 3.1 + pos[q + 1] * 4.3) * Math.sin(t * 3.3 + pos[q + 2] * 3.7), vx = pos[q] - prev[q], vy = pos[q + 1] - prev[q + 1], vz = pos[q + 2] - prev[q + 2];
      const rx = wind.x * f - vx / dt, ry = W * .1 * Math.sin(t * 4.2 + pos[q] * 2) - vy / dt, rz = wind.z * f - vz / dt, un = clamp(rx * n0 + ry * n1 + rz * n2, -28, 28), F = k * Math.abs(un) * un; // pressure along the cloth's own normal
      prev[q] = pos[q]; prev[q + 1] = pos[q + 1]; prev[q + 2] = pos[q + 2]; pos[q] += vx * damp + F * n0; pos[q + 1] += vy * damp + F * n1 - G; pos[q + 2] += vz * damp + F * n2; }
    for (let i = 0; i <= nx; i++) { const h = o.home[i], q = i * 3; pos[q] = at.x + h.x * c - h.z * s; pos[q + 1] = h.y; pos[q + 2] = at.z + h.x * s + h.z * c; }
    const link = (a, b, L0, pin) => { const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], d = Math.hypot(x, y, z) || 1e-6, e = (d - L0) / d * (pin ? 1 : .5); if (!pin) { pos[a] += x * e; pos[a + 1] += y * e; pos[a + 2] += z * e; } pos[b] -= x * e; pos[b + 1] -= y * e; pos[b + 2] -= z * e; };
    for (let it = 0; it < 5; it++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const q = (j * S + i) * 3; if (i < nx && j) link(q, q + 3, o.hw); if (j < ny) link(q, q + S * 3, o.hh, !j); }
  }
}
function stepBall(b, wind, dt) { // drag against rolling resistance; bounces softly off the fence, deck and planter
  const rx = wind.x * .55 - b.v.x, rz = wind.z * .55 - b.v.z, r = Math.hypot(rx, rz), sp = b.v.length(), d = .0107 * r / .43; let ax = d * rx, az = d * rz; const fr = .085 * 9.81;
  if (sp < .02 && Math.hypot(ax, az) < fr) { b.v.set(0, 0, 0); return; } if (sp > .001) { ax -= fr * b.v.x / sp; az -= fr * b.v.z / sp; }
  b.v.x += ax * dt; b.v.z += az * dt; const x = b.p.x + b.v.x * dt, z = b.p.z + b.v.z * dt; b.m.rotateOnWorldAxis(new THREE.Vector3(b.v.z, 0, -b.v.x).normalize(), sp * dt / .11); b.p.x = x; b.p.z = z;
  const lim = (k, a, c) => { if (b.p[k] < a) { b.p[k] = a; b.v[k] *= -.45; } if (b.p[k] > c) { b.p[k] = c; b.v[k] *= -.45; } }; lim('x', -9.75, 2.26); lim('z', -7.2, 6.4); if (b.p.x < -7.35 && b.p.z < -5.05) { if (b.p.x + 7.35 > b.p.z + 5.05) { b.p.x = -7.35; b.v.x *= -.4; } else { b.p.z = -5.05; b.v.z *= -.4; } } b.m.position.copy(b.p);
}
