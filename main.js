// Weather state, controls, exposure and the frame loop.
const $ = id => document.getElementById(id), bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const gunzip = async s => new Uint8Array(await new Response(new Blob([bytes(s)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SEASONS = { Summer: [11, 0, 1], Autumn: [2, 3, 4], Winter: [5, 6, 7], Spring: [8, 9, 10] };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, small = Math.min(innerWidth, innerHeight) < 560 || matchMedia('(pointer: coarse)').matches;
const nowNZ = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Pacific/Auckland', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, +x.value])); return { y: p.year, m: p.month - 1, d: p.day, h: p.hour + p.minute / 60 }; };
const T0 = nowNZ();

// ---------- the five conditions. pos (0..1) is the slider; val turns it into a physical amount ----------
const KMH = 1.852;
const COND = {
  rain: { name: 'Rain', hit: r => r.rain > 0, val: p => .2 * 200 ** p, inv: v => Math.log(v / .2) / Math.log(200), rec: r => [0, 1, 4.5, 14][r.rain] * (r.dz ? .45 : 1), word: v => (v < .5 ? 'Drizzle' : v < 2.5 ? 'Light' : v < 10 ? 'Moderate' : v < 25 ? 'Heavy' : 'Torrential') + ', ' + (v < 10 ? v.toFixed(1) : Math.round(v)) + ' mm/h', what: 'Any rain or drizzle reported in the hour' },
  wind: { name: 'Strong wind', hit: r => r.w >= 22, val: p => 5 + 115 * p, inv: v => (v - 5) / 115, rec: r => r.w * KMH, word: v => (v < 12 ? 'Light air' : v < 29 ? 'Breeze' : v < 39 ? 'Fresh' : v < 62 ? 'Strong' : v < 89 ? 'Gale' : 'Storm') + ', ' + Math.round(v) + ' km/h', what: 'Average wind of 41 km/h (22 knots) or more' },
  cloud: { name: 'Cloudy sky', hit: r => r.ok >= 5 && r.ok < 9, val: p => 1 + 7 * p, inv: v => (v - 1) / 7, rec: r => r.ok, word: v => (v < 2.5 ? 'A few clouds' : v < 4.5 ? 'Scattered' : v < 7.2 ? 'Broken' : 'Overcast') + ', ' + Math.round(v) + '/8', what: 'Low or middle cloud over more than half the sky' },
  fog: { name: 'Mist or fog', hit: r => r.fg || r.br || r.vis < 50, val: p => 6000 * (70 / 6000) ** p, inv: v => Math.log(v / 6000) / Math.log(70 / 6000), rec: r => Math.max(70, r.vis * 100), word: v => (v < 1000 ? 'Fog' : 'Mist') + ', see ' + (v < 1000 ? Math.round(v / 10) * 10 + ' m' : (v / 1000).toFixed(1) + ' km'), what: 'Mist, fog, or visibility under 5 km' },
  storm: { name: 'Thunder', hit: r => r.ts, val: p => 1 + 14 * p, inv: v => (v - 1) / 14, rec: () => 4, word: v => Math.round(v) + (Math.round(v) === 1 ? ' strike' : ' strikes') + ' a minute', what: 'Thunder at or near the airport' },
};
const KEYS = Object.keys(COND);
const S = { season: 'Summer', month: -1, h: 20.35, date: null, lights: null, dir: 340, note: '', c: Object.fromEntries(KEYS.map(k => [k, { on: false, p: .4, ch: null }])) };
S.c.cloud.on = true; S.c.cloud.p = COND.cloud.inv(3.6); S.c.wind.p = COND.wind.inv(24); S.c.wind.on = true; S.c.rain.p = COND.rain.inv(3); S.c.fog.p = COND.fog.inv(900); S.c.storm.p = COND.storm.inv(5);
try { const o = JSON.parse(localStorage.getItem('backyard-sky') || 'null'); if (o?.c && SEASONS[o.season] && KEYS.every(k => o.c[k])) Object.assign(S, o); } catch { }
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('backyard-sky', JSON.stringify(S)); } catch { } }, 400); };

// ---------- ten years of airport reports ----------
let WX, N0; const D0 = Date.UTC(2015, 0, 1);
const rec = i => { if (WX[i] === 255) return null; const g = k => WX[N0 * k + i], a = g(5), b = g(7); return { i, T: g(0) - 50, rh: g(1), w: g(2), dir: g(3) * 10, g: g(4), ok: a & 15, fg: a >> 4 & 1, br: a >> 5 & 1, gr: a >> 6 & 1, base: g(6) * 200, rain: b & 3, dz: b >> 2 & 1, sh: b >> 3 & 1, ts: b >> 4 & 1, vis: g(8) }; };
let monthOf, slot = {}, slotKey = '';
function readSlot() { // every recorded hour for this season (or month) at this hour of day
  const h = Math.floor(S.h) % 24, ms = S.month < 0 ? SEASONS[S.season] : [S.month], key = h + ':' + ms; if (key === slotKey) return; slotKey = key;
  const L = []; for (let d = 0; d < N0 / 24; d++) if (ms.includes(monthOf[d])) { const r = rec(d * 24 + h); if (r) L.push(r); }
  slot = { L, T: L.reduce((s, r) => s + r.T, 0) / L.length, p: {}, mid: {} };
  for (const k of KEYS) { const H = L.filter(COND[k].hit); slot.p[k] = H.length / L.length; slot.mid[k] = H.length ? H.map(COND[k].rec).sort((a, b) => a - b)[H.length >> 1] : null; }
}
const chance = k => S.c[k].ch ?? slot.p[k];
const pct = p => p <= 0 ? 'none seen' : p < .005 ? 'under 1%' : Math.round(p * 100) + '%';
const level = p => p < .01 ? 'Very rare' : p < .1 ? 'Low' : p < .25 ? 'Medium' : p < .5 ? 'High' : 'Very high';
const clock = h => { const m = Math.round(h * 60) % 1440, H = m / 60 | 0; return (H % 12 || 12) + ':' + String(m % 60).padStart(2, 0) + (H < 12 ? ' am' : ' pm'); };
const compass = d => ['northerly', 'north-easterly', 'easterly', 'south-easterly', 'southerly', 'south-westerly', 'westerly', 'north-westerly'][Math.round(d / 45) % 8];
function theDate() { if (S.date) return S.date; const m = S.month < 0 ? SEASONS[S.season][1] : S.month; return [T0.y, m, 15]; }

function roll() { // pick a real hour; chances you changed tilt which hours are likely
  readSlot(); let tot = 0; const w = slot.L.map(r => { let x = 1; for (const k of KEYS) if (S.c[k].ch != null && slot.p[k] > 0 && slot.p[k] < 1) x *= COND[k].hit(r) ? S.c[k].ch / slot.p[k] : (1 - S.c[k].ch) / (1 - slot.p[k]); tot += x; return x; });
  let t = Math.random() * tot, i = 0; while (i < w.length - 1 && (t -= w[i]) > 0) i++; const r = slot.L[i], d = new Date(D0 + Math.floor(r.i / 24) * 864e5);
  S.date = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; const extra = [];
  for (const k of KEYS) { const c = S.c[k], hit = !!COND[k].hit(r); c.on = k === 'wind' ? true : k === 'cloud' ? r.ok > 0 : hit; if (c.on) c.p = clamp(COND[k].inv(COND[k].rec(r))); if (!hit && c.ch > 0 && !slot.p[k] && Math.random() < c.ch) { c.on = true; extra.push(COND[k].name.toLowerCase()); } }
  if (r.dir) S.dir = r.dir; S.base = r.base; S.hail = r.gr;
  const wet = r.rain ? (r.dz ? 'drizzle' : ['', 'light ', 'moderate ', 'heavy '][r.rain] + (r.sh ? 'showers' : 'rain')) + (r.gr ? ' with hail' : '') : 'dry', wd = r.w < 1 ? 'calm' : (r.dir ? compass(r.dir) + ' ' : 'variable wind ') + Math.round(r.w * KMH) + ' km/h' + (r.g > r.w ? ', gusts ' + Math.round(r.g * KMH) : '');
  S.note = `Real hour: ${S.date[2]} ${MON[S.date[1]]} ${S.date[0]}, ${clock(Math.floor(S.h))}. ${r.T}°C, ${wd}, ${wet}${r.ts ? ', thunder' : ''}.` + (extra.length ? ` Your chances added ${extra.join(' and ')}.` : ''); ui(); save();
}

// ---------- controls ----------
$('conds').innerHTML = KEYS.map(k => `<li id="c-${k}"><button class="sw" id="sw-${k}" role="switch" aria-label="${COND[k].name}"><i></i></button><div class="nm"><b>${COND[k].name}</b><span id="v-${k}"></span></div><button class="ch" id="ch-${k}" aria-expanded="false" title="Set the chance"></button><input type="range" id="p-${k}" min="0" max="1" step="0.005" aria-label="${COND[k].name} intensity"><div class="more" hidden><label for="q-${k}">Chance <output id="o-${k}"></output></label><input type="range" id="q-${k}" min="0" max="100" step="1"><p id="t-${k}"></p><button id="r-${k}" class="txt">Use recorded chance</button>${k === 'wind' ? '<button id="flip" class="txt"></button>' : ''}</div></li>`).join('');
$('seasons').innerHTML = Object.keys(SEASONS).map(s => `<button data-s="${s}">${s}</button>`).join('');
const mine = () => { S.note = ''; S.hail = 0; };
for (const b of $('seasons').children) b.onclick = () => { S.season = b.dataset.s; S.month = -1; S.date = null; mine(); ui(); };
$('month').onchange = e => { S.month = +e.target.value; S.date = null; mine(); ui(); };
$('time').oninput = e => { S.h = Math.min(23.99, +e.target.value); mine(); ui(); };
for (const k of KEYS) {
  const c = () => S.c[k];
  $('sw-' + k).onclick = () => { c().on = !c().on; if (c().on && slot.mid[k] != null) c().p = clamp(COND[k].inv(slot.mid[k])); mine(); ui(); };
  $('p-' + k).oninput = e => { c().p = +e.target.value; c().on = true; mine(); ui(); };
  $('ch-' + k).onclick = e => { const m = $('c-' + k).querySelector('.more'); m.hidden = !m.hidden; e.currentTarget.setAttribute('aria-expanded', !m.hidden); };
  $('q-' + k).oninput = e => { c().ch = e.target.value / 100; ui(); }; $('r-' + k).onclick = () => { c().ch = null; ui(); };
}
$('flip').onclick = () => { S.dir = Math.cos(S.dir * rad) > 0 ? 180 : 340; mine(); ui(); };
$('roll').onclick = roll;
$('lights').onclick = () => { S.lights = !lightsOn(); ui(); };
$('now').onclick = () => { const n = nowNZ(); S.season = Object.keys(SEASONS).find(s => SEASONS[s].includes(n.m)); S.month = n.m; S.h = n.h; S.date = [n.y, n.m, n.d]; S.note = 'The sun, moon and stars are where they are right now. The weather is still yours to set.'; ui(); };
let playing = false; $('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play day'; $('play').setAttribute('aria-pressed', playing); };
$('fold').onclick = () => { const o = document.body.classList.toggle('open'); $('fold').setAttribute('aria-expanded', o); $('fold').textContent = o ? 'Hide weather' : 'Weather'; };
if (innerWidth > 760) { document.body.classList.add('open'); }
$('fold').textContent = document.body.classList.contains('open') ? 'Hide weather' : 'Weather'; $('fold').setAttribute('aria-expanded', document.body.classList.contains('open'));
const lightsOn = () => S.lights ?? (sunUp < .03);
let sunUp = 0, dirty = true, ribbonKey = '';

function ribbon() { // the day's real sky colours behind the time slider
  const [y, m, d] = theDate(), key = [y, m, d] + ''; if (key === ribbonKey) return; ribbonKey = key;
  const cv = $('ribbon'), g = cv.getContext('2d'), n = 96, im = g.createImageData(n, 6); let rise, set, prev; cv.width = n; cv.height = 6;
  for (let i = 0; i <= 1440; i += 2) { const a = Math.asin(sunAt(toUTC(y, m, d, i / 60))[1]) / rad + .267; if (prev < 0 && a >= 0) rise = i / 60; if (prev >= 0 && a < 0) set = i / 60; prev = a; }
  for (let x = 0; x < n; x++) { const s = sunAt(toUTC(y, m, d, x / n * 24)), k = Math.hypot(s[0], s[2]) || 1, sx = s[0] / k, sz = s[2] / k; const cs = [80, 45, 22, 10, 5, 2].map(e => skyLight([Math.cos(e * rad) * sx * .8 + .0 * sz, Math.sin(e * rad), Math.cos(e * rad) * sz * .8], s).map((v, i) => v + [3e-8, 3.6e-8, 5.5e-8][i])); const L = cs.reduce((t, c) => t + c[1], 0) / 6, pre = expose(L);
    cs.forEach((c, j) => { c.forEach((v, q) => im.data[(j * n + x) * 4 + q] = 255 * (1 - Math.exp(-v * pre * 1.25)) ** (1 / 2.2)); im.data[(j * n + x) * 4 + 3] = 255; }); }
  g.putImageData(im, 0, 0); $('rise').textContent = 'Sunrise ' + clock(rise); $('set').textContent = 'Sunset ' + clock(set); $('rise').style.left = clamp(rise / 24 * 100, 16, 84) + '%'; $('set').style.left = clamp(set / 24 * 100, 16, 84) + '%';
}
function ui() {
  if (!WX) return; readSlot(); dirty = true; sunUp = sunAt(toUTC(...theDate(), S.h))[1];
  for (const b of $('seasons').children) b.setAttribute('aria-pressed', b.dataset.s === S.season);
  const ms = SEASONS[S.season], mk = S.season; if ($('month').dataset.k !== mk) { $('month').dataset.k = mk; $('month').innerHTML = `<option value="-1">All ${S.season.toLowerCase()}</option>` + ms.map(m => `<option value="${m}">${MON[m]}</option>`).join(''); } $('month').value = S.month;
  $('clock').textContent = clock(S.h); $('time').value = S.h; $('time').setAttribute('aria-valuetext', clock(S.h));
  const when = S.month < 0 ? S.season.toLowerCase() : MON[S.month];
  $('usual').textContent = `Usually ${Math.round(slot.T)}°C`;
  $('note').textContent = S.note || `Chances come from ${slot.L.length.toLocaleString('en-NZ')} real ${when} hours at Wellington Airport, 2015 to 2024.`;
  for (const k of KEYS) { const c = S.c[k], p = chance(k), D = COND[k]; $('c-' + k).classList.toggle('on', c.on); $('sw-' + k).setAttribute('aria-checked', c.on); $('p-' + k).value = c.p; $('v-' + k).textContent = c.on ? D.word(D.val(c.p)) : 'Off';
    $('ch-' + k).innerHTML = `<b>${level(p)}</b> ${c.ch != null ? 'set to ' : ''}${pct(p)}`; $('ch-' + k).setAttribute('aria-label', `${D.name} chance ${level(p)}, ${pct(p)}. Change it`); $('q-' + k).value = p * 100; $('o-' + k).textContent = pct(p); $('t-' + k).textContent = `${D.what}. Recorded: ${pct(slot.p[k])}.`; $('r-' + k).hidden = c.ch == null; }
  $('flip').textContent = Math.cos(S.dir * rad) > 0 ? 'Turn it southerly' : 'Turn it northerly'; if (S.c.wind.on) $('v-wind').textContent += ' ' + compass(S.dir);
  $('lights').textContent = lightsOn() ? 'Lights on' : 'Lights off'; $('lights').setAttribute('aria-pressed', lightsOn()); ribbon(); save();
}
// noise cut-off that makes the drawn sky cover match the reported eighths (measured from the rendered panorama)
const CUT = [[0, .95], [.125, .74], [.25, .675], [.5, .634], [.625, .617], [.75, .595], [.875, .54], [1, .3]], cloudCut = c => { let i = 1; while (i < CUT.length - 1 && CUT[i][0] < c) i++; const [a, A] = CUT[i - 1], [b, B] = CUT[i]; return mix(A, B, clamp((c - a) / (b - a))); };
function expose(L) { return .37 / Math.pow(L + 5e-8, .89); } // an eye that adapts most of the way, so night still looks like night

// ---------- scene ----------
async function start() {
  THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('exp( - fogDensity * fogDensity * vFogDepth * vFogDepth )', 'exp( - fogDensity * vFogDepth )'); // Koschmieder: fog thickens exponentially, not squared
  WX = await gunzip(DATA.wx); N0 = WX.length / 9; monthOf = Array.from({ length: N0 / 24 }, (_, i) => new Date(D0 + i * 864e5).getUTCMonth()); ui();
  await new Promise(r => setTimeout(r, 30));
  const rd = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); if (!rd.capabilities.isWebGL2) throw Error('WebGL 2');
  rd.toneMapping = THREE.ACESFilmicToneMapping; rd.shadowMap.enabled = true; rd.shadowMap.type = THREE.PCFSoftShadowMap; rd.getContext().getExtension('EXT_color_buffer_float'); rd.getContext().getExtension('EXT_color_buffer_half_float');
  let dpr = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.75); rd.setPixelRatio(dpr);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .08, 1400); cam.position.copy(EYEV); cam.rotation.order = 'YXZ'; scene.fog = new THREE.FogExp2('#fff', 0);
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), u = v => ({ value: v });
  const lutRT = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }), CW = small ? 1280 : 2048, CH = small ? 384 : 512, TILES = 16;
  const cRT = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(CW, CH, { depthBuffer: false, wrapS: THREE.RepeatWrapping })), noise = cloudNoise(48);
  const U = { uLut: u(lutRT.texture), uCloudA: u(cRT[0].texture), uCloudB: u(cRT[1].texture), uMixC: u(1), uPre: u(1), uNoise: u(noise), uSun: u(V()), uMoon: u(V()), uSunC: u(V()), uMoonC: u(V()), uDiscC: u(V()), uAmb: u(V()), uHaze: u(V()), uGround: u(V()), uGal: u(V()), uGalC: u(V()), uFlashD: u(V(0, 0, -1)), uEnv: u(0), uFogK: u(0), uCirrus: u(.5), uTime: u(0), uBow: u(0), uFlash: u(0), uMoonE: u(0), uCOff: u(new THREE.Vector2()),
    uEye: u(EYEV), uSunL: u(V()), uMoonL: u(V()), uExt: u(1e-4), uGrey: u(0), uNight: u(0), uDusk: u(0), uGreen: u(1), uPx: u(dpr), uEq: u(new THREE.Matrix3()), uW: windU.uW, uLam: u(2.5), uFall: u(0), uPixel: u(.001), uTimeR: u(0), uHail: u(0), uLampC: u(V()) };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
  const lutM = new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: LUT_FRAG, depthTest: false, uniforms: { uSun: U.uSun, uMoon: U.uMoon, uMoonE: u(0), uTurb: u(1), uPre: U.uPre, uTwi: u(V()) } });
  const cloudM = new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: CLOUD_FRAG, depthTest: false, blending: THREE.NoBlending, uniforms: { uNoise: U.uNoise, uSun: u(V(0, 1, 0)), uOff: u(V()), uCover: u(.4), uTh: u(.5), uBase: u(900), uThick: u(900), uDark: u(0), uTile: u(0), uTiles: u(TILES) } });
  const domeM = new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: U }), sph = new THREE.SphereGeometry(1, 48, 32), dome = new THREE.Mesh(sph, domeM); dome.scale.setScalar(600); dome.position.copy(EYEV); dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
  const envS = new THREE.Scene(), envD = new THREE.Mesh(sph, domeM); envD.scale.setScalar(10); envS.add(envD); const pm = new THREE.PMREMGenerator(rd); let envRT = null;
  const sun = new THREE.DirectionalLight('#fff', 1); sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 90 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .025; sun.target.position.set(-3, 0, 0); scene.add(sun, sun.target);
  const Y = makeYard(scene, small), land = makeLand(scene, readLand(await gunzip(DATA.land)), U, small); makeStars(scene, bytes(DATA.stars), U); const rain = makeRain(scene, U, small), bolt = makeBolt(scene);

  // look around: drag, arrow keys, pinch or wheel to zoom
  let yaw = 1.72, pitch = .16, vy = 0, vp = 0, fov = 60; const pts = new Map(), el = $('view'); let pinch = 0;
  el.onpointerdown = e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); vy = vp = 0; pinch = 0; $('hint').classList.add('gone'); };
  el.onpointermove = e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) fov = clamp(fov * pinch / d, 22, 80); pinch = d; return; } const k = cam.fov * rad / innerHeight; vy = dx * k; vp = dy * k; yaw += vy; pitch += vp; };
  el.onpointerup = el.onpointercancel = e => { pts.delete(e.pointerId); pinch = 0; }; el.addEventListener('wheel', e => { e.preventDefault(); fov = clamp(fov * (1 + e.deltaY * .0008), 22, 80); }, { passive: false });
  el.onkeydown = e => { const k = { ArrowLeft: [.08, 0], ArrowRight: [-.08, 0], ArrowUp: [0, .06], ArrowDown: [0, -.06] }[e.key]; if (k) { yaw += k[0]; pitch += k[1]; e.preventDefault(); } if (e.key === '+' || e.key === '=') fov = clamp(fov - 4, 22, 80); if (e.key === '-') fov = clamp(fov + 4, 22, 80); };
  let ox = 0, oy = 0; const pan = $('panel'), frameView = k => { const wide = innerWidth > 760; ox += ((wide ? pan.offsetWidth * .5 : 0) - ox) * k; oy += ((wide ? 0 : pan.offsetHeight * .5) - oy) * k; cam.setViewOffset(innerWidth, innerHeight, ox, oy, innerWidth, innerHeight); }; // centre the view in the space beside the controls
  const size = () => { rd.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; frameView(1); }; addEventListener('resize', size); size();

  // smoothed weather actually on screen
  const val = k => COND[k].val(S.c[k].p), on = k => S.c[k].on, E = {}, target = () => { const r = on('rain') ? val('rain') : 0, st = on('storm') ? 1 : 0; let c = on('cloud') ? val('cloud') / 8 : 0; if (r) c = Math.max(c, clamp(.66 + r * .025, 0, 1)); if (st) c = Math.max(c, .85);
    return { rain: r, wind: (on('wind') ? val('wind') : 4) / 3.6, cloud: c, vis: on('fog') ? val('fog') : 45000, storm: st, wx: -Math.sin(S.dir * rad), wz: Math.cos(S.dir * rad) }; }; Object.assign(E, target());
  let tile = 0, cur = 1, mixT = 1, cloudClock = 0, wet = E.rain ? 1 : 0, sunVis = 1, amb = [0, 0, 0], envAt = -9, lutKey = '', flash = 0, nextStrike = 4, pulses = [], pbo = null, sync = null, lampOn = 0, frames = 0, slow = 0, last = performance.now(), T = 0, acc = 0, key = {}, coverSun = 1;
  const off = V(4200, 0, 900), px = new Uint8Array(4), gl = rd.getContext();

  function light() { // everything that depends on sun, moon and weather
    const ms = toUTC(...theDate(), S.h), s = sunAt(ms), m = moonAt(ms), cos = s[0] * m[0] + s[1] * m[1] + s[2] * m[2], phase = Math.acos(clamp(-cos, -1, 1)), turb = 1 + .9 * smooth(0, 1, E.rain / 8) + (E.vis < 9000 ? .8 : 0); sunUp = s[1];
    U.uSun.value.set(...s); U.uMoon.value.set(...m); const night = smooth(-.07, -.16, s[1]);
    const full = (1 + Math.cos(phase)) / 2, mE = 2.5e-6 * full ** 2.2 * smooth(-.02, .04, m[1]) * smooth(-.02, -.12, s[1]); // moonlight: 0.25 lux at full
    const sl = sunLight(s[1], turb), hi = sunLight(Math.min(1, s[1] + .035), turb), ml = sunLight(Math.max(m[1], .02), turb);
    amb = [0, 0, 0]; const h = Math.hypot(s[0], s[2]) || 1; let w = 0; for (const e of [75, 40, 18, 6]) for (const a of [0, 1.7, 3.14, 4.6]) { const c = Math.cos(e * rad), d = [c * (s[0] * Math.cos(a) - s[2] * Math.sin(a)) / h, Math.sin(e * rad), c * (s[0] * Math.sin(a) + s[2] * Math.cos(a)) / h], q = Math.cos(e * rad) * (.3 + Math.sin(e * rad)); skyLight(d, s, turb, 9).forEach((v, i) => amb[i] += v * q); w += q; }
    amb = amb.map((v, i) => v / w + mE * [.02, .03, .045][i] + [4e-8, 4.3e-8, 5.5e-8][i]);
    const foggy = smooth(7000, 700, E.vis);
    // under cloud: thicker cover and rain pass less light, and grey it out
    const cv = Math.max(smooth(.45, 1, E.cloud), foggy * .92), pass = mix(1, mix(.42, .13, smooth(0, 14, E.rain) * .7 + E.storm * .3), cv), up = Math.max(0, s[1]), diff = sl.map(x => x * up / Math.PI * .75), A = amb.map((v, i) => { const g = (amb[0] + amb[1] + amb[2]) / 3; return mix(v, (mix(v, g, .55) + diff[i]) * pass * [.93, .985, 1.09][i], cv); });
    lampOn += ((lightsOn() ? 1 : 0) - lampOn) * (E.first ? 1 : .2);
    const lum = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722, mu = up * mix(sunVis, 0, cv * .9), Lum = lum(sl) * mu * .07 + lum(A) * .55 + mE * Math.max(0, m[1]) * .05 + lampOn * 3.2e-7, pT = expose(Lum); U.uPre.value = E.first ? pT : Math.exp(mix(Math.log(U.uPre.value), Math.log(pT), .16)); const pre = U.uPre.value;
    const set = (q, c, k) => q.value.set(c[0] * k, c[1] * k, c[2] * k); const cl = hi.map((x, i) => mix(x, sl[i], .5));
    set(U.uSunC, cl, pre * mix(1, .55, cv) * mix(1, pass * 1.6, cv)); set(U.uMoonC, ml, 1); set(U.uDiscC, sl, pre * 60); set(U.uAmb, A, pre); U.uMoonE.value = mE;
    const pl = Math.hypot(s[0], s[2]) || 1, hz = [1, -1].map(q => skyLight([.98 * q * s[0] / pl, .12, .98 * q * s[2] / pl], s, turb, 9)), H = A.map((v, i) => mix((hz[0][i] + hz[1][i]) / 2 * .5 + v * .5 + 4e-8, v * 1.12, Math.max(cv, .25))); set(U.uHaze, H, pre * (E.vis < 4000 ? 1.08 : 1)); scene.fog.color.setRGB(U.uHaze.value.x, U.uHaze.value.y, U.uHaze.value.z);
    const vis = Math.pow(sunVis, 1.3) * (1 - .97 * smooth(.8, 1, E.cloud)) * Math.exp(-250 / E.vis * 3), useMoon = s[1] < -.03; key = { vis, dir: useMoon ? m : s, c: useMoon ? ml.map(x => x * mE) : sl };
    set(U.uSunL, sl, pre * vis); set(U.uMoonL, ml, mE * pre * vis); const k = key.c.map(x => x * pre * vis * (key.dir[1] > -.02 ? 1 : 0)), mx = Math.max(...k, 1e-9); sun.color.setRGB(k[0] / mx, k[1] / mx, k[2] / mx); sun.intensity = mx; sun.position.set(key.dir[0], Math.max(key.dir[1], .015), key.dir[2]).multiplyScalar(45).add(sun.target.position); sun.visible = mx > 1e-4;
    U.uGround.value.set(.095, .1, .066).multiply(V(A[0] * 2 + sl[0] * mu * .3, A[1] * 2 + sl[1] * mu * .3, A[2] * 2 + sl[2] * mu * .3)).multiplyScalar(pre);
    U.uExt.value = 3.912 / Math.min(E.vis, 42000 / (1 + E.rain * .8)); U.uGrey.value = Math.max(cv, smooth(12000, 2000, E.vis)); scene.fog.density = 3.912 / E.vis; U.uFogK.value = E.vis < 8000 ? 3.9 / E.vis * 160 : .0; U.uFogK.value += E.rain * .0035;
    U.uNight.value = smooth(.02, -.1, s[1]) * (S.h > 23 || S.h < 5.5 ? .12 : S.h > 21.5 || S.h < 6.5 ? .35 : .6); U.uDusk.value = smooth(.0, -.06, s[1]); U.uBow.value = E.rain > .1 && s[1] > 0 && s[1] < .7 ? smooth(.1, 1.2, E.rain) * smooth(.12, .6, sunVis) * (1 - smooth(.9, 1, E.cloud)) : 0; U.uCirrus.value = .3 * (1 - cv);
    lutM.uniforms.uMoonE.value = mE; lutM.uniforms.uTurb.value = turb; lutM.uniforms.uTwi.value.set(...twilight(s[1])); starMatrix(ms, U.uEq.value); U.uGal.value.set(-.8676, -.1981, .456).applyMatrix3(U.uEq.value); U.uGalC.value.set(-.0549, -.8734, -.4838).applyMatrix3(U.uEq.value);
    const nl = lampOn * pre; Y.lamp.intensity = lampOn * Math.min(3.2, 1e-4 * pre); U.uLampC.value.set(1, .75, .48).multiplyScalar(lampOn * pre * 5e-6); for (const [mt, q] of Y.glow) mt.emissiveIntensity = (q < 1 ? U.uNight.value > .2 ? .6 : U.uNight.value : lampOn) * Math.min(1.05, 2.6e-5 * pre);
    const tb = [0, 1, 2].map(i => .75 * (U.uSunL.value.getComponent(i) * .22 + U.uAmb.value.getComponent(i) * .8)), tr = Math.exp(-2795 * (U.uExt.value + 1.5e-5)); land.turbine.mat.color.setRGB(...tb.map((v, i) => v * tr + U.uHaze.value.getComponent(i) * (1 - tr)));
    const inv = .1 + .9 * clamp(lum(A) * pre * 3); Y.wire.color.setRGB(.02 * inv, .022 * inv, .024 * inv); Y.lineMat.color.setRGB(...A.map(v => v * pre * .55));
    rd.setRenderTarget(lutRT); quad.material = lutM; rd.render(qs, qc); rd.setRenderTarget(null); }
  function season() { const m = theDate()[1], d = theDate()[2], g = [.62, .5, .55, .75, .9, 1, 1, 1, 1, .98, .9, .78][m]; U.uGreen.value = g; const gc = C('#a08d4e').lerp(C('#6d8a3a'), g); wettable.find(w => w[0] === Y.grass)[3].copy(gc); wettable.find(w => w[0] === Y.lawn)[3].copy(C('#d8c48e').lerp(C('#ffffff'), g));
    const f = [1, 1, .95, .75, .35, .03, .0, .06, .85, .9, 1, 1][m], col = ['#4f6d2c', '#4c672b', '#66702c', '#a8782a', '#a4532a', '#8a5a30', '#8a5a30', '#f1dbe2', '#f6e6ec', '#8fae52', '#668a3a', '#577a32'][m]; Y.plum.count = Math.round(Y.plumMax * f); wettable.find(w => w[0] === Y.plum.material)[3].set(col); Y.pohu.count = Math.round(Y.pohu.instanceMatrix.count * [.55, .08, 0, 0, 0, 0, 0, 0, 0, 0, .15, 1][m]); }
  function strike() { const a = Math.random() < .6 ? -yaw + (Math.random() - .5) * 1.1 : Math.random() * 6.28, far = 1.5 + Math.random() * 7; U.uFlashD.value.set(Math.sin(a), .22, -Math.cos(a)).normalize(); bolt.strike(a, .35 + .25 / far); pulses = still ? [[0, .35]] : [[0, 1], [.09 + Math.random() * .05, .55], [.22 + Math.random() * .08, .75]]; pulses.t = 0; pulses.k = clamp(3 / far, .3, 1.2); thunder(far); }

  function readSun() { // is the sun (or moon) behind cloud? one pixel, fetched without stalling
    if (sync) { const st = gl.clientWaitSync(sync, 0, 0); if (st === gl.TIMEOUT_EXPIRED) return; gl.deleteSync(sync); sync = null; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); coverSun = px[3] / 255; return; }
    const d = key.dir; if (!d || d[1] <= 0) return; const x = Math.floor(((Math.atan2(d[0], -d[2]) / (2 * Math.PI) + 1) % 1) * CW) % CW, y = Math.min(CH - 1, Math.floor((Math.asin(d[1]) / (Math.PI / 2)) ** .625 * CH));
    if (!pbo) { pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ); } rd.setRenderTarget(cRT[cur]); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); rd.setRenderTarget(null); sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); }
  function cloudTiles(k, all) { // draw k strips of the next cloud panorama; swap when it is complete
    const nx = (cur + 1) % 3, c = cloudM.uniforms; quad.material = cloudM;
    for (let i = 0; i < k; i++) { if (tile === 0) { c.uCover.value = E.cloud; c.uTh.value = window.TH ?? cloudCut(E.cloud); c.uSun.value.set(...(sunUp > -.12 ? U.uSun.value : U.uMoon.value).toArray()); c.uBase.value = S.note.startsWith('Real') && S.base ? clamp(S.base * .3048, 180, 2600) : mix(1150, 480, smooth(0, 10, E.rain)); c.uThick.value = mix(600, 1500, E.cloud) * (1 + E.storm * .8); c.uDark.value = clamp(E.rain / 12 + E.storm * .5); c.uOff.value.set(-off.x, 0, -off.z); }
      const rt = cRT[nx], w = CW / TILES; rt.viewport.set(tile * w, 0, w, CH); rt.scissor.set(tile * w, 0, w, CH); rt.scissorTest = true; c.uTile.value = tile; rd.setRenderTarget(rt); rd.render(qs, qc);
      if (++tile === TILES) { tile = 0; U.uCloudA.value = cRT[cur].texture; U.uCloudB.value = rt.texture; cur = nx; mixT = 0; if (all) { U.uCloudA.value = rt.texture; mixT = 1; } break; } }
    rd.setRenderTarget(null); }
  function env() { U.uEnv.value = 1; envRT?.dispose(); envRT = pm.fromScene(envS, 0, .1, 60); U.uEnv.value = 0; scene.environment = envRT.texture; }

  E.first = true; light(); season(); E.first = false; cloudTiles(TILES, true); env(); $('load').remove(); $('view').focus({ preventScroll: true }); setTimeout(() => $('hint').classList.add('gone'), 7000);

  function frame(now) {
    requestAnimationFrame(frame); let dt = Math.min(.1, (now - last) / 1000); const raw = now - last; last = now; T += dt; frames++;
    // keep it smooth: drop resolution when frames run long
    slow += ((raw > 30 ? 1 : 0) - slow) * .03; if (slow > .6 && dpr > .75 && frames > 60) { dpr = Math.max(.75, dpr * .85); rd.setPixelRatio(dpr); size(); slow = 0; Y.lawnBlades.count *= .8; U.uPx.value = Math.max(1, dpr); }
    if (playing) { S.h += dt * .8; if (S.h >= 24) S.h -= 24; if (S.note) mine(); if (frames % 6 === 0) ui(); else dirty = true; }
    const tg = target(), k = 1 - Math.exp(-dt * 1.6); let moving = false; for (const q in tg) { const d = q === 'vis' ? Math.exp(mix(Math.log(E.vis), Math.log(tg.vis), k)) - E.vis : (tg[q] - E[q]) * k; if (Math.abs(d) > 1e-4 * (q === 'vis' ? 1000 : 1)) moving = true; E[q] += d; }
    const sv = key.dir && key.dir[1] > 0 ? coverSun : 1; if (Math.abs(sv - sunVis) > .004) { sunVis += (sv - sunVis) * (1 - Math.exp(-dt * 2.2)); moving = true; }
    if (dirty || moving || frames % 20 === 0) { light(); if (dirty) season(); dirty = false; }
    // wind: a turbulent gust front riding on the mean, sheltered by the fence
    const gu = 1 + .22 * Math.sin(T * .43 + 1) + .2 * Math.sin(T * .91) * Math.sin(T * .23) + .14 * Math.sin(T * 2.3) + .08 * Math.sin(T * 4.7), sp = E.wind * .62 * gu, wa = .18 * Math.sin(T * .31) + .1 * Math.sin(T * 1.1), cw = Math.cos(wa), sw = Math.sin(wa); windU.uW.value.set((E.wx * cw - E.wz * sw) * sp, 0, (E.wx * sw + E.wz * cw) * sp); windU.uT.value = T; U.uTime.value = T; U.uTimeR.value = T % 4000;
    acc = Math.min(acc + dt, .05); while (acc >= 1 / 90) { stepLine(Y.line, windU.uW.value, T, 1 / 90, wet); acc -= 1 / 90; } if (frames % 2 === 0) for (const c of Y.line.cloths) { c.g.attributes.position.needsUpdate = true; c.g.computeVertexNormals(); } else for (const c of Y.line.cloths) c.g.attributes.position.needsUpdate = true;
    stepBall(Y.ball, windU.uW.value, dt); const rpm = E.wind < 3 || E.wind > 28 ? 0 : clamp(12 + (E.wind - 3) * 2, 12, 33); land.turbine.rot.rotation.x += rpm / 60 * 6.283 * dt; land.turbine.tg.rotation.y = Math.atan2(E.wz, -E.wx);
    // clouds drift faster than the ground wind
    off.x += E.wx * E.wind * 1.5 * dt; off.z += E.wz * E.wind * 1.5 * dt; U.uCOff.value.set(-off.x * 3e-6, -off.z * 3e-6); cloudTiles(moving || playing ? 2 : 1); mixT = Math.min(1, mixT + (moving || playing ? 2 : 1) / TILES); U.uMixC.value = mixT; if (frames % 9 === 0) readSun();
    // wet surfaces
    wet += ((E.rain > .1 ? clamp(.45 + E.rain * .15) : 0) - wet) * dt * (E.rain > .1 ? .5 : .08); for (const [m, r0, r1, c, dk] of wettable) { m.roughness = mix(r0, r1, wet); m.color.copy(c).multiplyScalar(mix(1, dk, wet)); }
    const rn = E.rain < .05 ? 0 : clamp(.05 + .95 * (E.rain / 40) ** .55); rain.drops.visible = rain.sp.visible = rn > 0; rain.drops.geometry.instanceCount = Math.round(rain.N * rn); rain.sp.geometry.instanceCount = Math.round(rain.K * Math.min(1, rn * 1.3)); U.uLam.value = 4.1 * Math.max(.1, E.rain) ** -.21; U.uHail.value = S.hail ? 1 : 0;
    // lightning
    if (on('storm') && (nextStrike -= dt) < 0) { strike(); nextStrike = -Math.log(1 - Math.random() * .98) * 60 / val('storm') + .7; } flash = 0; if (pulses.length) { pulses.t += dt; for (const [t, a] of pulses) if (pulses.t > t) flash += a * Math.exp(-(pulses.t - t) * (still ? 3 : 14)); flash *= pulses.k; if (pulses.t > 1.6) pulses = []; } bolt.visible = flash > .12; bolt.material.color.setRGB(.85, .9, 1).multiplyScalar(Math.min(1.5, flash * 3)); U.uFlash.value = flash * 1.6; scene.environment && (rd.toneMappingExposure = 1 + flash * .9);
    if (now - envAt > (moving || playing ? 260 : 1500)) { envAt = now; env(); }
    if (!pts.size) { yaw += vy; pitch += vp; vy *= .92; vp *= .92; } pitch = clamp(pitch, -1.2, 1.5); cam.fov += (fov * (cam.aspect < .8 ? 1.12 : 1) - cam.fov) * .25; cam.rotation.set(pitch, yaw, 0); frameView(.2); U.uPixel.value = cam.fov * rad / (innerHeight * dpr);
    const b = ((-yaw / rad) % 360 + 360) % 360; if (frames % 10 === 0) $('facing').textContent = 'Facing ' + ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(b / 45) % 8];
    sound(sp, E.rain); rd.render(scene, cam);
  }
  window.__v = { set look([a, b, f]) { yaw = a; pitch = b; vy = vp = 0; if (f) fov = f; }, E, S, cRT, get cur() { return cur; }, CW, CH, ui, roll, strike, U, rd, scene, get frames() { return frames; }, get sunVis() { return sunVis; }, settle() { Object.assign(E, target()); sunVis = coverSun; wet = E.rain ? 1 : 0; E.first = true; light(); season(); light(); E.first = false; tile = 0; cloudTiles(TILES, true); env(); } };
  requestAnimationFrame(frame);
}

// ---------- sound: filtered noise, no recordings ----------
let ac, nodes; $('sound').onclick = () => { if (!ac) { ac = new (window.AudioContext || webkitAudioContext)(); const b = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = b.getChannelData(0); let br = 0; for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const mk = (type, f, q) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; s.loop = true; s.playbackRate.value = .9 + Math.random() * .2; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(ac.destination); s.start(); return { g: g.gain, f: fl.frequency }; }; nodes = { wind: mk('bandpass', 320, .7), low: mk('lowpass', 130, .5), rain: mk('highpass', 2600, .3), patter: mk('bandpass', 900, .5), b }; nodes.on = false; }
  nodes.on = !nodes.on; nodes.on ? ac.resume() : ac.suspend(); $('sound').textContent = nodes.on ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', nodes.on); };
function sound(w, r) { if (!nodes?.on) return; const t = ac.currentTime, s = (p, v) => p.setTargetAtTime(v, t, .15), x = clamp(w / 20); s(nodes.wind.g, .32 * x ** 1.5); s(nodes.wind.f, 200 + 620 * x); s(nodes.low.g, .5 * x ** 1.6); const q = r > .05 ? clamp((r / 40) ** .45) : 0; s(nodes.rain.g, .13 * q); s(nodes.patter.g, .1 * q); }
function thunder(km) { if (!nodes?.on) return; const t = ac.currentTime + km * 1000 / 343, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nodes.b; s.playbackRate.value = .5; f.type = 'lowpass'; f.frequency.setValueAtTime(900 / km, t); f.frequency.exponentialRampToValueAtTime(60, t + 4); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.min(1, 2.2 / km), t + .06); for (let i = 1; i < 7; i++) g.gain.linearRampToValueAtTime(Math.min(1, 2.2 / km) * (.3 + Math.random() * .5) * (1 - i / 7), t + i * .6); g.gain.linearRampToValueAtTime(0, t + 5); s.connect(f).connect(g).connect(ac.destination); s.start(t); s.stop(t + 5.2); }
start().catch(e => { console.error(e); const l = $('load'); if (l) l.innerHTML = '<p>This view needs a browser with WebGL 2 switched on. Try the latest Chrome, Safari, Edge or Firefox.</p>'; });
