// Sun, moon and sky physics. The JS half drives light colours, exposure and the day ribbon;
// the GLSL half draws the same atmosphere on the dome. Units: sunlight above the air = 1.
const SITE = { lat: -41.3135, lon: 174.7795 };
const rad = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// ---------- clock: Wellington local time to UTC, with the NZ daylight-saving rule ----------
const sundayOf = (y, m, first) => { // first Sunday (April) or last Sunday (September)
  if (first) { const d = new Date(Date.UTC(y, m, 1)).getUTCDay(); return 1 + (7 - d) % 7; }
  return 30 - new Date(Date.UTC(y, m, 30)).getUTCDay();
};
function nzOffset(y, m, d, h) {
  const t = (m + 1) * 10000 + d * 100 + h;
  return t < 40000 + sundayOf(y, 3, true) * 100 + 3 || t >= 90000 + sundayOf(y, 8, false) * 100 + 2 ? 13 : 12;
}
const toUTC = (y, m, d, hours) => Date.UTC(y, m, d) + (hours - nzOffset(y, m, d, Math.floor(hours))) * 3600e3;

// ---------- ephemeris (low-precision almanac formulas, good to about 0.3 degrees) ----------
function sidereal(ms) { const n = ms / 864e5 + 2440587.5 - 2451545; return (280.46062 + 360.98564737 * n + SITE.lon) * rad; }
function horizontal(ra, dec, ms) {
  const H = sidereal(ms) - ra, f = SITE.lat * rad;
  const up = Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H);
  const e = -Math.cos(dec) * Math.sin(H), n = Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.cos(H) * Math.sin(f);
  return [e, up, -n]; // x east, y up, z south
}
const eclToEq = (l, b) => { const e = 23.439 * rad;
  return [Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l))]; };
function sunAt(ms) {
  const n = ms / 864e5 + 2440587.5 - 2451545, g = (357.528 + 0.9856003 * n) * rad;
  const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const v = horizontal(...eclToEq(l, 0), ms);
  return refract(v);
}
function moonAt(ms) {
  const T = (ms / 864e5 + 2440587.5 - 2451545) / 36525, s = (a, b) => Math.sin((a + b * T) * rad);
  const l = 218.32 + 481267.881 * T + 6.29 * s(135, 477198.87) - 1.27 * s(259.3, -413335.36) + 0.66 * s(235.7, 890534.22) + 0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03);
  const b = 5.13 * s(93.3, 483202.02) + 0.28 * s(228.2, 960400.89) - 0.28 * s(318.3, 6003.15) - 0.17 * s(217.6, -407332.21);
  const v = horizontal(...eclToEq(l * rad, b * rad), ms);
  const alt = Math.asin(v[1]) - 0.95 * rad * Math.cos(Math.asin(v[1])), k = Math.cos(alt) / Math.hypot(v[0], v[2]); // parallax
  return refract([v[0] * k, Math.sin(alt), v[2] * k]);
}
function refract(v) {
  const a = Math.asin(v[1]) / rad; if (a < -1.5) return v;
  const b = (a + 1.02 / Math.tan((a + 10.3 / (a + 5.11)) * rad) / 60) * rad, k = Math.cos(b) / Math.hypot(v[0], v[2]);
  return [v[0] * k, Math.sin(b), v[2] * k];
}

// ---------- atmosphere, JS twin (km) ----------
const RG = 6371, RT = 6471, bR = [5.802e-3, 13.558e-3, 33.1e-3], bMs = 3.996e-3, bMe = 4.44e-3, bO = [0.65e-3, 1.881e-3, 0.085e-3];
const airTop = (h, mu) => { const r = RG + h; return -r * mu + Math.sqrt(r * r * (mu * mu - 1) + RT * RT); };
function optical(h, mu, N = 10) { // rayleigh, mie, ozone columns towards direction mu
  const L = airTop(h, mu), r = RG + h, o = [0, 0, 0]; let p = 0;
  for (let i = 1; i <= N; i++) { const q = (mu < 0.1 ? i / N : (i / N) ** 2) * L, t = (p + q) / 2, d = q - p; p = q; // even steps for grazing rays
    const y = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG);
    o[0] += Math.exp(-y / 8) * d; o[1] += Math.exp(-y / 1.2) * d; o[2] += Math.max(0, 1 - Math.abs(y - 25) / 15) * d; }
  return o;
}
const through = (o, turb, k = 1) => bR.map((b, i) => Math.exp(-k * (b * o[0] + bMe * turb * o[1] + bO[i] * o[2])));
const lit = (h, mu) => { const dip = -Math.sqrt(1 - (RG / (RG + h)) ** 2); return smooth(dip - 0.006, dip + 0.006, mu); };
function sunLight(mu, turb = 1) { const s = lit(0.001, mu); return s ? through(optical(0.001, Math.max(mu, -0.01), 24), turb).map(x => x * s) : [0, 0, 0]; }
// blue-hour light bounced around the upper air: fitted to typical measured zenith brightness for each sun depression
const TWI = [[-90, -13], [-18, -8.7], [-12, -7.1], [-8, -5.6], [-6, -4.7], [-4, -3.9], [0, -2.6], [3, -2.5], [9, -4]];
function twilight(sunUp) {
  const e = Math.asin(clamp(sunUp, -1, 1)) / rad; let i = 1; if (e >= 9) return [0, 0, 0];
  while (TWI[i][0] < e) i++;
  const [a, A] = TWI[i - 1], [b, B] = TWI[i], L = 2 * 10 ** mix(A, B, (e - a) / (b - a)); return [0.4 * L, 1.02 * L, 2 * L];
}
function skyLight(dir, sun, turb = 1, N = 14) { // radiance along dir for sunlight of strength 1
  const mu = Math.max(dir[1], 0.005), c = dir[0] * sun[0] + dir[1] * sun[1] + dir[2] * sun[2], L = airTop(0.05, mu), r0 = RG + 0.05, g = 0.8;
  const pR = 0.0597 * (1 + c * c), pM = 0.1194 * (1 - g * g) * (1 + c * c) / ((2 + g * g) * (1 + g * g - 2 * g * c) ** 1.5);
  const out = twilight(sun[1]).map(x => x * (1.5 - 0.5 * mu)), v = [0, 0, 0]; let p = 0;
  for (let i = 1; i <= N; i++) { const q = (i / N) ** 2 * L, t = (p + q) / 2, d = q - p; p = q;
    const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mu), y = r - RG, ms = (r0 * sun[1] + t * c) / r;
    const dR = Math.exp(-y / 8) * d, dM = Math.exp(-y / 1.2) * d * turb;
    v[0] += dR; v[1] += dM / turb; v[2] += Math.max(0, 1 - Math.abs(y - 25) / 15) * d;
    const Tv = through(v, turb), o = optical(y, ms, ms < 0.1 ? 16 : 6), Ts = through(o, turb), Tm = through(o, turb, 0.4), s = lit(y, ms);
    for (let k = 0; k < 3; k++) out[k] += Tv[k] * ((bR[k] * dR * pR + bMs * dM * pM) * Ts[k] * s + (bR[k] * dR + bMs * dM) * 0.035 * Tm[k]); }
  return out;
}

// ---------- GLSL ----------
// like smoothstep, but also defined when the edges run downwards
const SSTEP = `float sstep(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
vec3 sstep(vec3 a,vec3 b,vec3 x){vec3 t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
`;
const PI2 = SSTEP + `
#define PI 3.14159265
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
`;
const ATMOS = PI2 + `
const float RG=6371.,RT=6471.; const vec3 bR=vec3(5.802e-3,13.558e-3,33.1e-3); const float bMs=3.996e-3,bMe=4.44e-3; const vec3 bO=vec3(.65e-3,1.881e-3,.085e-3);
float top(float r,float mu){return -r*mu+sqrt(r*r*(mu*mu-1.)+RT*RT);}
vec3 dens(float y){return vec3(exp(-y/8.),exp(-y/1.2),max(0.,1.-abs(y-25.)/15.));}
vec3 optical(float r,float mu){float L=top(r,mu),p=0.;vec3 o=vec3(0.);for(int i=1;i<=16;i++){float q=float(i)/16.;q*=mu<.1?L:q*L;float t=(p+q)*.5,d=q-p;p=q;o+=dens(max(0.,sqrt(r*r+t*t+2.*r*t*mu)-RG))*d;}return o;}
vec3 thru(vec3 o,float turb,float k){return exp(-k*(bR*o.x+bMe*turb*o.y+bO*o.z));}
float lit(float r,float mu){float dip=-sqrt(1.-RG*RG/(r*r));return sstep(dip-.006,dip+.006,mu);}
vec3 sky(vec3 dir,vec3 sun,float turb){
  float mu=max(dir.y,.003),c=dot(dir,sun),r0=RG+.05,L=top(r0,mu),p=0.,g=.8;
  float pR=.0597*(1.+c*c),pM=.1194*(1.-g*g)*(1.+c*c)/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5));
  vec3 v=vec3(0.),o=vec3(0.);
  for(int i=1;i<=30;i++){float q=float(i)/30.;q*=q*L;float t=(p+q)*.5,d=q-p;p=q;
    float r=sqrt(r0*r0+t*t+2.*r0*t*mu),ms=(r0*sun.y+t*c)/r;vec3 e=dens(r-RG)*d;v+=e;
    vec3 op=optical(r,ms);vec3 sR=bR*e.x;float sM=bMs*turb*e.y;
    o+=thru(v,turb,1.)*((sR*pR+sM*pM)*thru(op,turb,1.)*lit(r,ms)+(sR+sM)*.035*thru(op,turb,.4));}
  return o;}
`;
const QUAD = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;

// sky lookup table: u = bearing, v = sqrt(elevation/90)
const LUT_FRAG = ATMOS + `varying vec2 vUv;uniform vec3 uSun,uMoon;uniform float uMoonE,uTurb,uPre;uniform vec3 uTwi;
void main(){float a=vUv.x*2.*PI,e=vUv.y*vUv.y*PI*.5;vec3 d=vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e));
  vec3 c=(sky(d,uSun,uTurb)+uTwi*(1.5-.5*d.y))*uPre; if(uMoonE>0.)c+=sky(d,uMoon,uTurb)*uMoonE*uPre; gl_FragColor=vec4(min(c,vec3(200.)),1.);}`;

// volumetric clouds, ray-marched into a slowly refreshed panorama.
// r = sunlight scattered to us, g = skylight, b = aerial fade, a = what still shows through
const CLOUD_FRAG = `precision highp sampler3D;` + PI2 + `
varying vec2 vUv;uniform sampler3D uNoise;uniform vec3 uSun,uOff;uniform float uTh,uCover,uBase,uThick,uDark,uTile,uTiles;
float den(vec3 p,bool fine){
  float h=(length(p+vec3(0.,6371000.,0.))-6371000.-uBase)/uThick; if(h<0.||h>1.)return 0.;
  vec3 q=p+uOff; vec4 n=texture(uNoise,q/vec3(5200.,3600.,5200.)); vec4 m=texture(uNoise,q.zyx/vec3(17000.,9000.,17000.)+.37);
  float shape=sstep(0.,.12,h)*sstep(1.,mix(.35,.8,uCover),h);
  float s=n.r*.68+m.r*.32; float th=uTh;
  float d=(s-th-(1.-shape)*.34)/max(.12,1.-th); if(d<=0.)return 0.;
  if(fine){float w=texture(uNoise,q/vec3(1150.)).g;d-=(1.-w)*.22*(1.-d);w=texture(uNoise,q/370.).g;d-=(1.-w)*.1*(1.-d);}
  return clamp(d*2.4,0.,1.)*mix(.6,1.,h);}
float shell(float sy,float H){float R=6371000.;return -R*sy+sqrt(R*R*sy*sy+2.*R*H+H*H);}
void main(){
  float u=(vUv.x+uTile)/uTiles,a=u*2.*PI,e=pow(vUv.y,1.6)*PI*.5; vec3 d=vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e));
  if(uCover<.01){gl_FragColor=vec4(0.,0.,0.,1.);return;}
  float t0=shell(d.y,uBase),t1=min(shell(d.y,uBase+uThick),t0+uThick*5.); const int N=26; float dt=(t1-t0)/float(N);
  float t=t0+dt*hash(vUv*913.+uTile),T=1.,S=0.,A=0.,D=0.,W=0.; float sig=.028*mix(1.,1.7,uDark);
  vec3 sd=normalize(vec3(uSun.x,max(uSun.y,.02),uSun.z));
  for(int i=0;i<N;i++){vec3 p=d*t;float r=den(p,true);
    if(r>0.){float l=0.,s=uThick*.045;for(int j=0;j<5;j++){l+=den(p+sd*s,false)*s;s*=1.9;}
      float od=l*sig,TS=max(exp(-od),.55*exp(-od*.22))*(1.-.6*exp(-r*7.)*step(.3,uSun.y));
      float k=1.-exp(-r*sig*dt),h=clamp((p.y-uBase)/uThick,0.,1.);
      S+=T*k*TS;A+=T*k*mix(mix(.62,.3,uDark),1.,h);D+=T*k*t;W+=T*k;T*=1.-k;if(T<.01){T=0.;break;}}
    t+=dt;}
  float dist=W>0.?D/W:0.; float dn=(hash(gl_FragCoord.xy)-.5)/255.;
  gl_FragColor=vec4(S+dn,A+dn,1.-exp(-dist/26000.),T);}`;

const DOME_VERT = `varying vec3 vD;void main(){vD=position;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;}`;
const SKY_COMMON = PI2 + `
uniform sampler2D uLut,uCloudA,uCloudB;uniform float uMixC,uPre;
vec3 lut(vec3 d){return texture2D(uLut,vec2(atan(d.x,-d.z)/(2.*PI)+(d.x<0.?1.:0.),sqrt(max(asin(clamp(d.y,0.,1.))/(PI*.5),0.)))).rgb;}
vec4 cloud(vec3 d){vec2 q=vec2(atan(d.x,-d.z)/(2.*PI),pow(max(asin(clamp(d.y,0.,1.))/(PI*.5),0.),.625));return mix(texture2D(uCloudA,q),texture2D(uCloudB,q),uMixC);}
`;
const DOME_FRAG = `precision highp sampler3D;` + SKY_COMMON + `
varying vec3 vD;uniform sampler3D uNoise;uniform vec3 uSun,uMoon,uSunC,uMoonC,uDiscC,uAmb,uHaze,uGround,uGal,uGalC,uFlashD;uniform float uEnv,uFogK,uCirrus,uTime,uBow,uFlash,uMoonE;uniform vec2 uCOff;
float hg(float c,float g){return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.0796;}
void main(){
  vec3 d=normalize(vD),D=vec3(d.x,max(d.y,.0005),d.z);D=normalize(D);
  vec3 col=lut(D); float cs=dot(D,uSun),cm=dot(D,uMoon);
  // night: airglow, city glow towards the CBD (north-north-east), the Milky Way
  float gl=dot(uGal,D),band=exp(-gl*gl*22.); vec4 gn=texture(uNoise,D*.9+.2),g2=texture(uNoise,D*2.7);
  float core=.35+.65*sstep(-.4,1.,dot(D,uGalC));
  float mw=band*core*(.35+1.1*gn.g)*(1.-.75*exp(-gl*gl*160.)*sstep(.35,.7,g2.g+gn.r*.3));
  vec3 night=vec3(2.6,3.1,4.6)*1e-8*(1.+1.2*exp(-D.y*5.))+vec3(9.,6.2,4.2)*1e-8*exp(-D.y*7.)*(.55+.45*dot(normalize(D.xz+1e-5),normalize(vec2(.3,-1.))))+vec3(7.,6.8,7.6)*1e-8*mw;
  col+=night*uPre;
  float under=1.;
  if(uEnv<.5){
    float sd=acos(clamp(cs,-1.,1.))/.004654; if(sd<1.02)col+=uDiscC*min(400.,3000.)*(.45+.55*sqrt(max(0.,1.-sd*sd)))*sstep(1.02,.97,sd);
    vec3 mx=normalize(cross(uMoon,vec3(0.,1.,0.))),my=cross(mx,uMoon);vec2 m=vec2(dot(D,mx),dot(D,my))/.0051;float mr=dot(m,m);
    if(mr<1.&&cm>0.){vec3 n=mx*m.x+my*m.y-uMoon*sqrt(1.-mr);float ph=sstep(-.03,.12,dot(n,uSun));float mare=.72+.4*texture(uNoise,n*.45+.1).r;
      col+=uMoonC*.045*min(uPre,3e4)*ph*mare*sstep(1.,.86,mr);}
  }
  // high cirrus
  if(uCirrus>0.&&D.y>.01){vec2 q=D.xz/(D.y+.09)*.16+uCOff;float w=texture(uNoise,vec3(q.x*.5+q.y*.3,q.y*2.1,.3)).r*.6+texture(uNoise,vec3(q.x*2.1,q.y*6.3,.7)).g*.4;
    float m=texture(uNoise,vec3(q*.23,.5)).r; float k=sstep(.42,.95,w*.75+m*.42)*uCirrus*sstep(.01,.12,D.y);
    col=mix(col,uSunC*(.07+.35*hg(cs,.65))+uAmb*.75+uMoonC*uMoonE*uPre*.1,k*.6);}
  // rainbow: 42 degrees from the point opposite the sun
  if(uBow>0.){float an=acos(clamp(-cs,-1.,1.))*57.2958;vec3 b=exp(-pow((an-vec3(42.2,41.4,40.6))/.62,vec3(2.)))+.35*exp(-pow((an-vec3(50.6,51.8,53.))/.95,vec3(2.)))+.10*sstep(42.,38.,an);col+=b*uBow*uSunC*.05;}
  vec4 c=cloud(D); float a=1.-c.a;
  if(a>.003){vec3 base=lut(normalize(vec3(D.x,max(D.y,.03),D.z)));
    float ph=.16+.42*hg(cs,.72)+.06*hg(cs,-.3); float pm=.16+.42*hg(cm,.72);
    vec3 cc=uSunC*c.r*ph+uMoonC*uMoonE*uPre*c.r*pm+uAmb*c.g; cc+=uFlash*vec3(.75,.8,1.)*c.g*exp(-(1.-dot(D,uFlashD))*3.5);
    cc+=vec3(8.2,6.9,6.)*9e-8*uPre*a;
    cc=mix(cc,mix(base,uHaze,.45)*a,c.b*.8); col=col*c.a+cc;}
  col=mix(col,uHaze,1.-exp(-uFogK/max(D.y,.012)));
  if(d.y<0.)col=mix(col,uGround,sstep(0.,-.03,d.y));
  if(uEnv>.5)col=min(col,vec3(30.));
  gl_FragColor=vec4(col+(hash(gl_FragCoord.xy)-.5)*.0015,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// tileable 3D noise: r = billowy base, g = cellular detail
function cloudNoise(N = 48) {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, out = new Uint8Array(N * N * N * 4);
  const cells = f => { const p = new Float32Array(f * f * f * 3).map(rnd);
    return (x, y, z) => { x *= f; y *= f; z *= f; const X = x | 0, Y = y | 0, Z = z | 0; let m = 9;
      for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        const a = X + i, b = Y + j, c = Z + k, n = (((c + f) % f) * f * f + ((b + f) % f) * f + (a + f) % f) * 3;
        const u = a + p[n] - x, v = b + p[n + 1] - y, w = c + p[n + 2] - z, d = u * u + v * v + w * w; if (d < m) m = d; }
      return 1 - Math.min(1, Math.sqrt(m)); }; };
  const value = f => { const p = new Float32Array(f * f * f).map(rnd), g = (a, b, c) => p[(c % f) * f * f + (b % f) * f + a % f], w = t => t * t * (3 - 2 * t);
    return (x, y, z) => { x *= f; y *= f; z *= f; const X = x | 0, Y = y | 0, Z = z | 0, u = w(x - X), v = w(y - Y), t = w(z - Z);
      return mix(mix(mix(g(X, Y, Z), g(X + 1, Y, Z), u), mix(g(X, Y + 1, Z), g(X + 1, Y + 1, Z), u), v), mix(mix(g(X, Y, Z + 1), g(X + 1, Y, Z + 1), u), mix(g(X, Y + 1, Z + 1), g(X + 1, Y + 1, Z + 1), u), v), t); }; };
  const v1 = value(4), v2 = value(8), v3 = value(16), w1 = cells(4), w2 = cells(8), w3 = cells(14);
  for (let k = 0, i = 0; k < N; k++) for (let j = 0; j < N; j++) for (let x = 0; x < N; x++, i += 4) {
    const a = x / N, b = j / N, c = k / N, p = v1(a, b, c) * .55 + v2(a, b, c) * .3 + v3(a, b, c) * .15, A = w1(a, b, c), B = w2(a, b, c), C = w3(a, b, c);
    out[i] = 255 * clamp((p * .55 + (A * .6 + B * .3 + C * .1) * .6 - .18) / .68); out[i + 1] = 255 * clamp((B * .6 + C * .4) * 1.25); out[i + 3] = 255; }
  const t = new THREE.Data3DTexture(out, N, N, N); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
