// Ingobility 4.0 · Startseite „Ein Tag im Netz“. Reines WebGL2 ohne Bibliothek, Daten aus netz.json
// (erzeugt von scripts/build_landing.mjs). Die einzige Skriptdatei der Startseite.
//
// Ohne JavaScript, ohne WebGL2, bei reduzierter Bewegung oder dauerhaft unter 20 Bildern pro Sekunde
// bleibt bzw. wird die Seite eine normale Seite mit vorab erzeugten Standbildern (Ersatzansicht).
// Adressparameter: ?p=<Szene 0-5>&t=<Stunde> zeigt ein ruhendes Bild (für Standbilder und Tests),
// ?fps=<Grenze> ändert die Bildrate, unter der die Ersatzansicht erscheint (0 schaltet die Prüfung ab),
// ?ersatz erzwingt die Ersatzansicht.
(() => {
'use strict';
const doc = document.documentElement, q = new URLSearchParams(location.search);
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
const webgl2 = () => { try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return true; } catch (e) { return false; } };
const an = !ruhig.matches && !q.has('ersatz') && webgl2();
if (an) doc.classList.add('an');
let stopp = () => {};
// ---------- Ersatzansicht: Standbilder erst jetzt laden ----------
function ersatz(grund) {
  const war = doc.classList.contains('an'), sc = +(doc.dataset.szene || 0);
  stopp();
  doc.classList.remove('an'); doc.dataset.netz = 'ersatz'; if (grund) doc.dataset.grund = grund;
  for (const f of document.querySelectorAll('.still[data-bild]')) {
    if (f.querySelector('img')) continue;
    const b = f.dataset.bild, i = document.createElement('img');
    Object.assign(i, { src: `${b}-960.jpg`, srcset: `${b}-960.jpg 960w, ${b}-1600.jpg 1600w`, sizes: '(min-width: 900px) 58vw, 100vw', width: 1600, height: 1000, alt: f.dataset.alt, loading: 'lazy', decoding: 'async' });
    f.append(i);
  }
  for (const s of document.querySelectorAll('.p')) { s.inert = false; s.style.cssText = ''; }
  for (const e of document.querySelectorAll('.days,.clock,#tl,#cue')) e.hidden = true;
  const h1 = document.getElementById('h');                // the fallback shows the weekday, as the static page
  if (h1 && h1.dataset.t) h1.textContent = JSON.parse(h1.dataset.t)[0];
  document.querySelectorAll('[data-d]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.d === '0')));
  const ui = document.querySelector('.ui'), h = document.querySelector('.ersatz-hinweis');
  if (ui && h && grund !== 'start') h.textContent = JSON.parse(ui.dataset.text).ersatz;
  if (war) { const s = document.getElementById('szene-' + (sc + 1)); if (s) s.scrollIntoView(); }
}
ruhig.addEventListener('change', e => { if (e.matches && doc.classList.contains('an')) ersatz('bewegung'); });
document.addEventListener('DOMContentLoaded', () => {
  if (!an) { ersatz('start'); return; }
  fetch('netz.json').then(r => { if (!r.ok) throw Error(r.status); return r.json(); })
    .then(D => start(D).catch(e => { if (e !== AUS) { console.error(e); ersatz('fehler'); } }))
    .catch(() => ersatz('daten'));
});

// Der Aufbau läuft in kleinen Schritten: dazwischen kann der Browser zeichnen und auf Eingaben antworten.
// (MessageChannel statt setTimeout: Zeitgeber werden in verdeckten Tabs stark gebremst.)
const AUS = Symbol('Ersatzansicht');
async function luft() {
  await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  if (!doc.classList.contains('an')) throw AUS;         // inzwischen hat die Ersatzansicht übernommen
}

async function start(D) {
const $ = i => document.getElementById(i), ov = $('ov'), cv = $('gl'), L = doc.lang === 'en' ? 'en-GB' : 'de-DE';
const TXT = JSON.parse(document.querySelector('.ui').dataset.text), fill = (s, o) => s.replace(/\{(\w)\}/g, (_, k) => o[k]);
const fest = q.has('p'); if (fest) doc.classList.add('fest'); const schwelle = q.has('fps') ? +q.get('fps') : 20;
const T0 = 240, T1 = 1500, HZ = .74, N = 6, NF = new Intl.NumberFormat(L), f = n => NF.format(Math.round(n)), cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
// ---------- Geometrie ----------
const halts = []; for (let i = 0; i < D.halte.length; i += 5) halts.push({ p: [D.halte[i], D.halte[i + 1]], d: [D.halte[i + 2], D.halte[i + 3], D.halte[i + 4]] });
const rings = D.ringe.map(([a, c]) => { const r = []; for (let i = 0; i < c.length; i += 2) r.push([c[i], c[i + 1]]); return [a, r]; });
let bx = [1e9, -1e9, 1e9, -1e9]; for (const [, r] of rings) for (const [x, y] of r) bx = [Math.min(bx[0], x), Math.max(bx[1], x), Math.min(bx[2], y), Math.max(bx[3], y)];
const tn = m => (m - T0) / (T1 - T0); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mk = (list, k) => { const o = []; for (const p of list) for (const s of p[k]) o.push({ r: p[0], h: p[1], o: p[2], s, a: s + p[2][0], b: s + p[2][p[2].length - 1], z: rnd() }); return o; };
const trips = []; for (const k of [3, 4, 5]) { trips.push(mk(D.muster, k)); await luft(); }
const neu = mk(D.zusatz, 5);
const segs = Lx => { const v = []; for (const x of Lx) for (let i = 1; i < x.h.length; i++) { const A = halts[x.h[i - 1]].p, B = halts[x.h[i]].p; v.push([A[0], A[1], tn(x.s + x.o[i - 1]), B[0], B[1], tn(x.s + x.o[i]), x.r, x.z, 1]); } return v.sort((a, b) => a[2] - b[2]); };
const netz = Lx => { const m = new Map(); for (const x of Lx) for (let i = 1; i < x.h.length; i++) { const a = x.h[i - 1], b = x.h[i], k = (a < b ? a + '_' + b : b + '_' + a) + '_' + x.r; m.set(k, (m.get(k) || 0) + 1); } return [...m].map(([k, n]) => { const [a, b, r] = k.split('_').map(Number), A = halts[a].p, B = halts[b].p; return [A[0], A[1], 0, B[0], B[1], 0, r, 0, n]; }); };
const NS = 180, st = (T1 - T0) / NS, curve = trips.map(a => Array.from({ length: NS + 1 }, (_, i) => { const m = T0 + i * st; let n = 0; for (const x of a) if (m >= x.a && m <= x.b) n++; return n; })), MX = Math.max(...curve[0]);
await luft();
const at = (x, m) => { const r = m - x.s, o = x.o; let i = 1; while (i < o.length - 1 && o[i] < r) i++; const A = halts[x.h[i - 1]].p, B = halts[x.h[i]].p, u = o[i] > o[i - 1] ? cl((r - o[i - 1]) / (o[i] - o[i - 1])) : 1; return [mix(A[0], B[0], u), mix(A[1], B[1], u)]; };
const cen = {}; for (const [ags, r] of rings) { let a = 0, x = 0, y = 0; for (let i = 0; i < r.length - 1; i++) { const p = r[i], s = r[i + 1], w = p[0] * s[1] - s[0] * p[1]; a += w; x += (p[0] + s[0]) * w; y += (p[1] + s[1]) * w; } a = a || 1e-9; if (!cen[ags] || Math.abs(a) > cen[ags][2]) cen[ags] = [x / 3 / a, y / 3 / a, Math.abs(a)]; }
const dA = new Set(D.dunkel.map(g => g[0])), nd = new Set(D.fallkreis); let nc = [0, 0, 0]; for (const a of nd) { const c = cen[a]; if (c) { nc[0] += c[0] * c[2]; nc[1] += c[1] * c[2]; nc[2] += c[2]; } } nc = [nc[0] / nc[2], nc[1] / nc[2]];
// ---------- WebGL ----------
const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: fest });
if (!gl) { ersatz('webgl'); return; }
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); ersatz('webgl'); });
const half = gl.getExtension('EXT_color_buffer_float');
const prog = (v, s) => { const p = gl.createProgram(); for (const [t, c] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, s]]) { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\nprecision highp float;\n' + c); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
const LINE = prog(`layout(location=0) in vec2 c;layout(location=1) in vec3 A;layout(location=2) in vec3 B;layout(location=3) in vec3 m;
uniform mat4 M;uniform vec2 V,S;uniform float R,W,px;out float t,s,r,v;flat out float w;
void main(){w=m.z;vec4 a=M*vec4(A.xy,A.z*R,1.),b=M*vec4(B.xy,B.z*R,1.);vec2 d=(b.xy/b.w-a.xy/a.w)*V;d=length(d)<1e-4?vec2(1,0):normalize(d);vec4 p=mix(a,b,c.x);p.xy+=(vec2(-d.y,d.x)*c.y*px*2./V+S)*p.w;t=mix(A.z,B.z,c.x);s=c.y;r=m.x;v=clamp((W*1.12-m.y)/.12,0.,1.);gl_Position=p;}`,
`in float t,s,r,v;flat in float w;uniform float T,tau,base,hot;uniform vec3 c0,c1;out vec4 o;void main(){if(v<=0.||t<0.)discard;float g=T-t,k=g<0.?0.:exp(-g/tau);float e=1.-abs(s);e*=e*(3.-2.*e);o=vec4(mix(c0,c1,r)*(base*w*mix(1.,2.2,r)+k*hot)*e*v,1.);}`);
await luft();
const PT = prog(`layout(location=0) in vec3 a;layout(location=1) in vec4 d;uniform mat4 M;uniform vec2 S;uniform vec3 W;uniform float R,px,mode;out vec4 c;
void main(){vec4 p=M*vec4(a.xy,a.z*R,1.);p.xy+=S*p.w;gl_Position=p;if(mode>.5){c=vec4(mix(vec3(1.,.86,.6),vec3(.75,.93,1.),d.x)*2.6,1.);if(d.y>.5)c.rgb=vec3(.55,1.,.77)*3.;gl_PointSize=px*(d.x>.5?1.25:1.);}
else{float on=dot(vec3(greaterThan(d.xyz,vec3(0.))),W);on=smoothstep(d.w-.08,d.w+.08,on*1.16-.08);float n=dot(d.xyz,W);c=vec4(mix(vec3(.10,.17,.19),vec3(1.,.8,.5)*(.28+min(.6,sqrt(n)*.022)),on),1.);gl_PointSize=px*mix(1.15,1.2+min(1.4,sqrt(n)*.05),on);}}`,
`in vec4 c;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(c.rgb*smoothstep(1.,.35,d),1.);}`);
await luft();
const TEX = prog(`layout(location=0) in vec2 c;uniform mat4 M;uniform vec2 S,E;out vec2 u;void main(){vec2 q=vec2(c.x*2.-1.,c.y);u=vec2(c.x,.5-c.y*.5);vec4 p=M*vec4(q*E,0.,1.);p.xy+=S*p.w;gl_Position=p;}`,
`in vec2 u;uniform sampler2D A,B;uniform float d,n,l;out vec4 o;void main(){vec4 b=texture(B,u);o=vec4(texture(A,u).rgb*l+vec3(1.,.30,.16)*b.r*d*.2+vec3(.4,1.,.75)*b.g*n*.05,1.);}`);
await luft();
const FX = prog(`layout(location=0) in vec2 c;out vec2 u;void main(){vec2 q=vec2(c.x*2.-1.,c.y);u=q*.5+.5;gl_Position=vec4(q,0.,1.);}`,
`in vec2 u;uniform sampler2D A,B;uniform vec2 d;uniform float mode;uniform vec3 bg;out vec4 o;void main(){if(mode<.5){vec3 s=texture(A,u).rgb*.2042;for(int i=1;i<5;i++){float w=i==1?.1802:i==2?.1238:i==3?.0663:.0276;vec2 k=d*(float(i)*1.5);s+=(texture(A,u+k).rgb+texture(A,u-k).rgb)*w;}o=vec4(s,1.);}
else{vec3 c=texture(A,u).rgb+texture(B,u).rgb*.75;c=1.-exp(-c*1.25);o=vec4(bg+(1.-bg)*c,1.);}}`);
// angestrahlte Wahrzeichen (Szenen 1, 4 und 5): LoD2-Modelle in Dezimetern um ihren Ort, indizierte Dreiecke
await luft();
const BAU = prog(`layout(location=0) in vec3 p;uniform mat4 M;uniform vec2 S;uniform vec3 O;uniform float sk;out vec3 m;void main(){m=p*.1;vec4 o=M*vec4(O.xy+p.xy*sk,p.z*sk+O.z,1.);o.xy+=S*o.w;gl_Position=o;}`,
`in vec3 m;uniform float a,hm;out vec4 o;void main(){vec3 n=cross(dFdx(m),dFdy(m));float l=length(n);n=l>1e-9?n/l:vec3(0.,0.,1.);float top=smoothstep(.35,.6,abs(n.z)),side=.6+.4*abs(n.x*.8+n.y*.6);o=vec4(vec3(.93,.95,1.)*mix(side,1.05,top)*mix(1.,.5,clamp(m.z/hm,0.,1.))*a,1.);}`);
const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
const qv = gl.createVertexArray(); gl.bindVertexArray(qv); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
// indizierte Dreiecke: vier Ecken je Abschnitt, kein drawArraysInstanced (fiel auf 3 Bilder/s)
const lines = d => { const n = d.length, fl = new Float32Array(n * 44), x = new Uint32Array(n * 6); let o = 0; for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) { fl[o++] = k & 1; fl[o++] = k > 1 ? 1 : -1; for (let j = 0; j < 9; j++) fl[o++] = d[i][j]; } x.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6); }
  const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, fl, gl.STATIC_DRAW); [[0, 2, 0], [1, 3, 8], [2, 3, 20], [3, 3, 32]].forEach(([l, c, q2]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 44, q2); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, x, gl.STATIC_DRAW); let lang = 0; for (const z of d) lang = Math.max(lang, z[5] - z[2]); return { v, n, a: Float32Array.from(d, z => z[2]), lang }; };
const von = (Lx, t) => { let a = 0, b = Lx.n; while (a < b) { const m = a + b >> 1; Lx.a[m] < t ? a = m + 1 : b = m; } return a; }, zeig = (Lx, a = 0, b = Lx.n) => { if (b <= a) return; gl.bindVertexArray(Lx.v); gl.drawElements(gl.TRIANGLES, (b - a) * 6, gl.UNSIGNED_INT, a * 24); };
const pts = (d, u) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, u); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); return { v, b, n: d.length / 7 }; };
const LB = [], LF = [];
for (const l of trips) { await luft(); const s = segs(l); await luft(); LB.push(lines(s)); await luft(); LF.push(lines(netz(l))); }
await luft();
const LN = lines(segs(neu)), HP = pts(new Float32Array(halts.flatMap(h => [h.p[0], h.p[1], 0, h.d[0], h.d[1], h.d[2], rnd()])), gl.STATIC_DRAW), hd = new Float32Array(7 * 400), HD = pts(hd, gl.DYNAMIC_DRAW);
const MU = D.mu || 0, WB = (D.wahrzeichen || []).map(w => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(w.v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 6, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(w.i), gl.STATIC_DRAW); const e = document.createElement('span'); e.className = 'wz'; e.textContent = w.o; ov.append(e); return { o: w.o, h: w.h, r: w.r, p: w.p, v, c: w.i.length, e, b: 0 }; });
const EX = (bx[1] - bx[0]) / 2 * 1.02, EY = .51, tex = dr => { const c = document.createElement('canvas'); c.height = 1500; c.width = Math.round(1500 * EX / EY); const g = c.getContext('2d'), X = p => [(p[0] / EX * .5 + .5) * c.width, (.5 - p[1] / EY * .5) * c.height]; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); dr(g, r => { g.beginPath(); r.forEach((p, i) => i ? g.lineTo(...X(p)) : g.moveTo(...X(p))); g.closePath(); }); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an2 = gl.getExtension('EXT_texture_filter_anisotropic'); if (an2) gl.texParameterf(gl.TEXTURE_2D, an2.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; };
await luft();
const TA = tex((g, path) => { for (const [, r] of rings) { path(r); g.fillStyle = '#09151a'; g.fill(); } for (const [, r] of rings) { path(r); g.strokeStyle = '#1c343d'; g.lineWidth = 2; g.stroke(); } });
await luft();
const TB = tex((g, path) => { g.globalCompositeOperation = 'lighter'; for (const [a, r] of rings) { if (dA.has(a)) { path(r); g.fillStyle = '#660000'; g.fill(); g.strokeStyle = '#cc0000'; g.lineWidth = 3; g.stroke(); } if (nd.has(a)) { path(r); g.fillStyle = '#00aa00'; g.fill(); } } });
await luft();                                           // letzte Pause: ab hier greifen Ereignisse auf alles Folgende zu
let W, H, DPR, cap = Math.min(1.6, devicePixelRatio || 1), F = [];
const fbo = (w, h, tief) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); half ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.R11F_G11F_B10F, w, h, 0, gl.RGB, gl.HALF_FLOAT, null) : gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const b = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); let z = null; if (tief) { z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z); } return { t, b, w, h, z }; };
let frei = [], kopfH = 64, tlW = 0, tlH = 0, tlO = 0, tlBild = null;
// freie Höhe über jedem Szenentext (Anteil der Fensterhöhe), für die Kamera auf kleinen Hochformaten
const messen = () => { const ui = document.querySelector('.ui'), pt = parseFloat(getComputedStyle(ui).paddingTop) || 0; kopfH = pt; frei = [...document.querySelectorAll('.p')].map(e => (e.offsetTop - pt) / innerHeight); tlW = $('tl').clientWidth; tlH = $('tl').clientHeight; tlO = $('tl').offsetHeight; tlBild = null; };
function size() { messen(); W = innerWidth; H = innerHeight; DPR = cap; cv.width = W * DPR; cv.height = H * DPR; F.forEach(x => { if (x.z) gl.deleteRenderbuffer(x.z); gl.deleteTexture(x.t); gl.deleteFramebuffer(x.b); }); const w = cv.width, h = cv.height, s = 4; F = [fbo(w, h, true), fbo(w / s | 0, h / s | 0), fbo(w / s | 0, h / s | 0)]; $('len').style.height = (1.2 * (N - 1) + 1) * 100 + 'vh'; dirty = true; }
// ---------- Kamera ----------
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }, nrm = a => { const l = Math.hypot(...a); return a.map(x => x / l); }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const KF = [{ y: -14, e: 54, d: 1.92, x: 0, v: -.02, z: 0, r: 0 }, { y: 24, e: 17, d: 2.42, x: 0, v: 0, z: .44, r: 1 }, { y: 70, e: 19, d: 2.42, x: 0, v: 0, z: .44, r: 1 }, { y: 0, e: 80, d: 2.0, x: 0, v: 0, z: 0, r: 0 }, { y: -24, e: 34, d: 1.38, x: nc[0], v: nc[1], z: .10, r: .42 }, { y: -34, e: 24, d: 2.35, x: 0, v: 0, z: .16, r: .6 }];
let M, SH = [0, 0], port; const cam = (p, yaw) => { const i = Math.min(N - 2, Math.floor(p)), u = ss(.12, .88, p - i), a = KF[i], b = KF[i + 1], k = {}; for (const n in a) k[n] = mix(a[n], b[n], u); const asp = W / H; port = asp < 1 || W < 700; const A = mix(frei[i] ?? 1, frei[i + 1] ?? 1, u), eng = port && !q.has('bild') ? ss(340, 250, A * H) : 0;   // kleine Hochformate: Karte über dem Text halten
  const dist = k.d * (port ? Math.max(1.3, .75 / asp) : Math.max(1, 1.52 / asp)) / mix(1, Math.max(.6, Math.min(1, A * H / 260)), eng), Y = (k.y + yaw) * Math.PI / 180, E = k.e * Math.PI / 180, t = [k.x, k.v, k.z * HZ], eye = [t[0] + Math.sin(Y) * Math.cos(E) * dist, t[1] - Math.cos(Y) * Math.cos(E) * dist, t[2] + Math.sin(E) * dist], fw = nrm(t.map((x, j) => eye[j] - x)), rt = nrm(crs([0, 0, 1], fw)), up = crs(fw, rt); const view = [rt[0], up[0], fw[0], 0, rt[1], up[1], fw[1], 0, rt[2], up[2], fw[2], 0, -dot(rt, eye), -dot(up, eye), -dot(fw, eye), 1], fo = 1 / Math.tan(16 * Math.PI / 180), n = .05, fr = 20; M = mul([fo / asp, 0, 0, 0, 0, fo, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0], view); const fr2 = ss(2.2, 2.7, p); SH = q.has('bild') ? [0, 0] : port ? [0, mix(mix(.36, .27, fr2), 1 - 2 * (kopfH / H + A / 2), eng)] : [.36, mix(.085, .0, fr2)]; return k; };
const prj = (x, y, z) => { const w = M[3] * x + M[7] * y + M[11] * z + M[15]; return [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + SH[0] + 1) * W / 2, (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w - SH[1]) * H / 2]; };
// ---------- Zustand ----------
const pan = [...document.querySelectorAll('.p')], tl = $('tl'), tx = tl.getContext('2d'), clock = document.querySelector('.clock'), playB = $('play'), cue = $('cue'), hell = $('projekt');
const hrs = [6, 9, 12, 15, 18, 21, 24].map(h => { const s = document.createElement('span'); s.className = 'h'; s.textContent = fill(TXT.hour, { h }); ov.append(s); return [h, s]; });
const gs = D.dunkel.map(([a, n]) => { const s = document.createElement('span'); s.className = 'g'; s.textContent = n; ov.append(s); return [a, s, 0]; }); const breite = () => { gs.forEach(g => { g[2] = g[1].offsetWidth; }); WB.forEach(w => { w.b = w.e.offsetWidth; }); }; breite(); document.fonts.ready.then(() => { breite(); messen(); weck(); });
for (const e of [document.querySelector('.days'), clock, tl, cue]) e.hidden = false;
let t = +(q.get('t') || 5.4) * 60, run = !q.has('t'), p = +(q.get('p') || 0), yaw = 0, spin = 0, man = -1, scene = -1, Wd = [1, 0, 0], drag = null, ms = 16, cnt = 0, slow = 0, dirty = true, raf = 0, last = 0;
const goal = () => fest ? +q.get('p') : scrollY / (1.2 * innerHeight);
const h1 = $('h'), h1t = JSON.parse(h1.dataset.t), numEl = $('z'), nN = JSON.parse(numEl.dataset.n);
function ui() { const d = man >= 0 ? man : (goal() > 1.5 ? 2 : 0); document.querySelectorAll('[data-d]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.d === d))); if (h1.textContent !== h1t[d]) h1.textContent = h1t[d]; }
document.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { man = +b.dataset.d; ui(); weck(); }));
const play = () => { playB.textContent = run ? TXT.pause : TXT.play; };
playB.addEventListener('click', () => { run = !run; play(); weck(); });
cue.addEventListener('click', () => scrollTo({ top: 1.2 * innerHeight, behavior: 'smooth' }));
cv.addEventListener('pointerdown', e => { drag = e.clientX; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => { if (drag !== null) { yaw += (e.clientX - drag) * -.28; drag = e.clientX; weck(); } });
cv.addEventListener('pointerup', () => { drag = null; }); cv.addEventListener('pointercancel', () => { drag = null; });
const setT = m => { t = cl(m, T0, T1); run = false; play(); weck(); };
const scrub = e => { const r = tl.getBoundingClientRect(); setT(T0 + cl((e.clientX - r.left) / r.width) * (T1 - T0)); };
tl.addEventListener('pointerdown', e => { tl.setPointerCapture(e.pointerId); scrub(e); tl.onpointermove = scrub; });
tl.addEventListener('pointerup', () => { tl.onpointermove = null; }); tl.addEventListener('pointercancel', () => { tl.onpointermove = null; });
tl.addEventListener('keydown', e => { const k = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -60, PageUp: 60 }[e.key]; if (k) setT(t + k); else if (e.key === 'Home') setT(T0); else if (e.key === 'End') setT(T1); else return; e.preventDefault(); });
// Kurven und Beschriftung liegen fertig in zwei Bildern (gedämpft und hell); je Bild bewegen sich nur die helle Füllung und der Zeiger
function time(d) {
  const w = tlW, h = tlH, r = devicePixelRatio || 1, pw = Math.round(w * r), ph = Math.round(h * r); if (!w || !h) return;
  if (tl.width !== pw || tl.height !== ph) { tl.width = pw; tl.height = ph; }
  const X = m => tn(m) * w, b = h - 26, x = X(t);
  if (!tlBild || tlBild.d !== d || tlBild.r !== r) {
    const Y = n => b - n / MX * (b - 6), schrift = getComputedStyle(document.body).fontFamily;
    const bild = zeichne => { const c = document.createElement('canvas'); c.width = pw; c.height = ph; const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); zeichne(g, k => { g.beginPath(); g.moveTo(0, b); for (let i = 0; i <= NS; i++) g.lineTo(X(T0 + i * st), Y(k[i])); g.lineTo(w, b); g.closePath(); }); return c; };
    tlBild = { d, r,
      matt: bild((g, kurve) => { kurve(curve[0]); g.fillStyle = 'rgba(60,90,100,.28)'; g.fill(); if (d) { g.strokeStyle = '#4a6a75'; g.lineWidth = 1.1; g.stroke(); } kurve(curve[d]); g.fillStyle = 'rgba(255,198,110,.3)'; g.fill(); g.fillStyle = '#97aab0'; g.font = `14px ${schrift}`; g.textAlign = 'center'; for (let k = 6; k <= 24; k += w < 600 ? 6 : 3) g.fillText(fill(TXT.hour, { h: k }), Math.min(w - 24, X(k * 60)), h - 6); }),
      hell: bild((g, kurve) => { kurve(curve[d]); g.fillStyle = '#ffc66e'; g.fill(); }) };
  }
  tx.setTransform(1, 0, 0, 1, 0, 0); tx.clearRect(0, 0, pw, ph); tx.drawImage(tlBild.matt, 0, 0);
  tx.save(); tx.beginPath(); tx.rect(0, 0, x * r, ph); tx.clip(); tx.drawImage(tlBild.hell, 0, 0); tx.restore();
  tx.setTransform(r, 0, 0, r, 0, 0); tx.fillStyle = '#f5f0e4'; tx.fillRect(x - 1, 0, 2, b);
}
// ---------- Bild ----------
function draw(dt, roh = dt) {
  const g0 = goal(); p = fest ? g0 : p + (g0 - p) * Math.min(1, roh * .006); if (Math.abs(g0 - p) < .0005) p = g0; p = cl(p, 0, N - 1); const sc = Math.round(p);
  if (sc !== scene) { if (scene >= 0 && sc !== 0) man = -1; scene = sc; doc.dataset.szene = sc; pan.forEach((e, i) => { e.inert = i !== sc; }); ui(); }
  const auto = ss(1.38, 1.95, p), tw = man >= 0 ? [0, 1, 2].map(i => +(i === man)) : [1 - auto, 0, auto], kk = man >= 0 || Wd[1] > .01 ? Math.min(1, dt * .004) : 1; Wd = Wd.map((w, i) => fest ? tw[i] : Math.abs(tw[i] - w) < .004 ? tw[i] : w + (tw[i] - w) * kk); const d = Wd.indexOf(Math.max(...Wd));
  const k = cam(p, yaw + spin), R = k.r * HZ, T = tn(t), s3 = ss(2.45, 2.95, p) * (1 - ss(3.2, 3.7, p)), s4 = ss(3.4, 3.9, p) * (1 - ss(4.35, 4.8, p)), end = ss(4.3, 4.9, p); if (!fest && drag === null) spin += dt * .0016 * ss(.5, 1, k.r); if (k.r < .2) { spin *= 1 - Math.min(1, dt * .003); if (drag === null) yaw *= 1 - Math.min(1, dt * .002); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, F[0].b); gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(TEX.p); gl.uniformMatrix4fv(TEX.u.M, false, M); gl.uniform2fv(TEX.u.S, SH); gl.uniform2f(TEX.u.E, EX, EY); gl.uniform1f(TEX.u.d, s3); gl.uniform1f(TEX.u.n, s4); gl.uniform1f(TEX.u.l, mix(.5, .4, k.r)); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, TA); gl.uniform1i(TEX.u.A, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, TB); gl.uniform1i(TEX.u.B, 1); gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.useProgram(LINE.p); gl.uniformMatrix4fv(LINE.u.M, false, M); gl.uniform2f(LINE.u.V, cv.width, cv.height); gl.uniform2fv(LINE.u.S, SH); gl.uniform1f(LINE.u.R, R); gl.uniform1f(LINE.u.T, T); gl.uniform1f(LINE.u.tau, mix(.0052, .014, k.r)); gl.uniform1f(LINE.u.px, DPR * mix(1.35, .95, k.r)); gl.uniform3f(LINE.u.c0, 1, .62, .22); gl.uniform3f(LINE.u.c1, .35, .75, 1);
  const tau = mix(.0052, .014, k.r), hot = mix(1.5, 1.1, k.r) * (1 - .75 * s4); [0, 1, 2].forEach(i => { if (Wd[i] < .004) return; const flach = k.r < .004; gl.uniform1f(LINE.u.W, flach ? 1 : Wd[i]); gl.uniform1f(LINE.u.hot, 0); gl.uniform1f(LINE.u.base, mix([.0085, .016, .03][i], [.13, .2, .34][i], ss(0, .6, k.r)) * (1 - .45 * s4) * (1 - .3 * end) * (flach ? Wd[i] : 1)); zeig(flach ? LF[i] : LB[i]); gl.uniform1f(LINE.u.W, Wd[i]); gl.uniform1f(LINE.u.base, 0); gl.uniform1f(LINE.u.hot, hot); zeig(LB[i], von(LB[i], T - tau * 6 - LB[i].lang), von(LB[i], T)); });
  if (s4 > .01 || end > .01) { gl.uniform1f(LINE.u.W, Math.max(s4, end)); gl.uniform1f(LINE.u.base, 1.15); gl.uniform1f(LINE.u.px, DPR * 1.7); gl.uniform3f(LINE.u.c0, .2, 1, .55); gl.uniform1f(LINE.u.hot, 0); zeig(LN); }
  gl.useProgram(PT.p); gl.uniformMatrix4fv(PT.u.M, false, M); gl.uniform2fv(PT.u.S, SH); gl.uniform1f(PT.u.R, R); gl.uniform3fv(PT.u.W, Wd); gl.uniform1f(PT.u.mode, 0); gl.uniform1f(PT.u.px, DPR * (port ? 1.9 : 2.5) * Math.max(.8, H / 900)); gl.bindVertexArray(HP.v); gl.drawArrays(gl.POINTS, 0, HP.n);
  let n = 0, all = 0; for (const x of trips[d]) { if (t < x.a || t > x.b) continue; all++; if (n < 400 && x.z < Wd[d] * 1.1) { const z = at(x, t); hd.set([z[0], z[1], T, x.r, 0, 0, 0], n++ * 7); } } if (s4 > .5) for (const x of neu) if (t >= x.a && t <= x.b && n < 400) { const z = at(x, t); hd.set([z[0], z[1], T, 0, 1, 0, 0], n++ * 7); }
  if (n) { gl.bindVertexArray(HD.v); gl.bindBuffer(gl.ARRAY_BUFFER, HD.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, hd.subarray(0, n * 7)); gl.uniform1f(PT.u.mode, 1); gl.uniform1f(PT.u.px, DPR * mix(port ? 5 : 6.5, 4.5, k.r)); gl.drawArrays(gl.POINTS, 0, n); }
  // Wahrzeichen: Modell und Ortsname nur, wo der Name auf keinem anderen Text liegt (Kopf, Szenentext, andere Namen)
  const used = [], box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, frei2 = b => !used.some(u => b[0] < u[2] + 5 && b[2] > u[0] - 5 && b[1] < u[3] + 1 && b[3] > u[1] - 1);
  const wa = (1 - ss(.25, .7, p)) + ss(2.6, 3, p) * (1 - ss(4.4, 4.8, p));
  if ((s3 >= .03 || wa > .04) && !q.has('bild')) { used.push(box(document.querySelector('.kopf'))); const cur = pan[sc]; if (cur) for (const e of cur.querySelectorAll('h1,h2,p,li,.days')) used.push(box(e)); for (const e of [clock, tl, cue]) if (!e.hidden && !e.classList.contains('aus')) used.push(box(e)); }
  if (WB.length) { gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); }
  for (const w of WB) {
    let o = 0;
    if (wa > .04) {
      const a0 = prj(w.p[0], w.p[1], 0), u = prj(w.p[0] + w.r * MU, w.p[1], 0), px = Math.max(.01, Math.hypot(u[0] - a0[0], u[1] - a0[1])), fz = (port ? 13 : 19) * (s4 > .5 && w.o === 'Neuburg' ? 1.7 : 1) / px, top = prj(w.p[0], w.p[1], w.h * MU * fz);
      if (!w.b) w.b = w.e.offsetWidth;
      const lb = [top[0] - w.b / 2, top[1] - 21, top[0] + w.b / 2, top[1] - 3], mb = [a0[0] - 14, top[1], a0[0] + 14, a0[1]];
      const drin = lb[0] > 4 && lb[2] < W - 4 && lb[1] > 0 && a0[1] < H && (port || q.has('bild') || a0[0] > W * .46);
      if (drin && (q.has('bild') || (frei2(lb) && frei2(mb)))) {
        gl.useProgram(BAU.p); gl.uniformMatrix4fv(BAU.u.M, false, M); gl.uniform2fv(BAU.u.S, SH); gl.uniform1f(BAU.u.a, 1.5 * wa); gl.uniform1f(BAU.u.hm, w.h); gl.uniform1f(BAU.u.sk, MU * .1 * fz * Math.min(1, .4 + wa * .6)); gl.uniform3f(BAU.u.O, w.p[0], w.p[1], .001); gl.bindVertexArray(w.v); gl.drawElements(gl.TRIANGLES, w.c, gl.UNSIGNED_SHORT, 0);
        o = s3 > .2 ? 0 : wa; if (o) { used.push(lb); w.e.style.transform = `translate(${lb[0]}px,${lb[1]}px)`; }
      }
    }
    w.e.style.opacity = Math.min(1, o);
  }
  if (WB.length) gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND); gl.useProgram(FX.p); gl.bindVertexArray(qv); gl.uniform1i(FX.u.A, 0); gl.uniform1i(FX.u.B, 1); gl.uniform1f(FX.u.mode, 0); gl.activeTexture(gl.TEXTURE0);
  for (const [a, b, x, y] of [[0, 1, 1, 0], [1, 2, 0, 1], [2, 1, 2.2, 0], [1, 2, 0, 2.2]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, F[b].b); gl.viewport(0, 0, F[b].w, F[b].h); gl.bindTexture(gl.TEXTURE_2D, F[a].t); gl.uniform2f(FX.u.d, x / F[b].w, y / F[b].h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.uniform1f(FX.u.mode, 1); gl.uniform3f(FX.u.bg, .043, .086, .11); gl.bindTexture(gl.TEXTURE_2D, F[0].t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, F[2].t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  // Texte
  const dn = ss(2.2, 2.7, p) * (tlO + 60) * (port ? .82 : .42); pan.forEach((e, i) => { const o = 1 - ss(.22, .46, Math.abs(p - i)); e.style.opacity = o; e.style.visibility = o > .02 ? 'visible' : 'hidden'; e.style.transform = `translateY(${(i - p) * 46 + dn}px)`; });
  const text = (e, x) => { if (e.textContent !== x) e.textContent = x; };   // gleicher Text: nichts neu berechnen
  text(numEl, f(mix(nN[0], nN[2], auto))); const lo = p > 2.45; clock.classList.toggle('aus', lo); tl.classList.toggle('aus', lo); cue.classList.toggle('aus', p > .3);
  const hh = String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0'); text($('c'), hh); text($('n'), all === 1 ? TXT.one : fill(TXT.on, { n: f(all) })); const ci = cl(Math.round((t - T0) / st), 0, NS); text($('w'), d ? fill(TXT.w, { n: f(curve[0][ci]) }) : fill(TXT.so, { n: f(curve[2][ci]) })); if (tl.getAttribute('aria-valuetext') !== hh) { tl.setAttribute('aria-valuenow', Math.round(t)); tl.setAttribute('aria-valuetext', hh); } if (!lo) time(d);
  const ho = ss(.6, .95, k.r); for (const [h, s] of hrs) { if (ho < .02) { s.style.opacity = 0; continue; } const a = prj(0, 0, tn(h * 60) * R), hx = Math.min(W - (port ? 74 : 86), a[0] + (port ? W * .36 : H * .46)); s.style.opacity = ho; s.style.transform = `translate(${hx}px,${a[1] - 10}px)`; }
  // Gemeindenamen: nie auf einem anderen Text (Szenentext, Kopf, andere Namen)
  for (const [a, s, w] of gs) { const c = cen[a]; if (s3 < .03 || !c) { s.style.opacity = 0; continue; } const pa = prj(c[0], c[1], 0), b = [pa[0] - w / 2, pa[1] - 9, pa[0] + w / 2, pa[1] + 9], hit = !frei2(b) || b[2] > W - 6 || b[0] < (port || q.has('bild') ? 4 : W * .46) || b[1] < 0 || b[3] > H; s.style.opacity = hit ? 0 : s3; if (!hit) { used.push(b); s.style.transform = `translate(${b[0]}px,${b[1]}px)`; } }
  dirty = false;
}
// ---------- Schleife: ruht im Hintergrund und unter dem hellen Abschnitt ----------
const sichtbar = () => document.visibilityState === 'visible' && hell.getBoundingClientRect().top > 0;
function loop(z) {
  raf = 0; if (!sichtbar()) return;
  const roh = Math.min(400, z - last || 16), dt = Math.min(60, roh); last = z;
  if (run) { t += dt * .019; if (t > T1) t = T0; }
  if (!fest || dirty) draw(dt, roh);
  doc.dataset.netz = 'bereit';
  if (fest) return;                                     // ruhendes Bild: zeichnet nur bei Bedarf
  ms = ms * .93 + roh * .07;
  if (++cnt > 45 && ms > Math.min(28, schwelle > 0 ? 1000 / schwelle : 28) && cap > .6) { cap = cap > 1 ? 1 : cap > .8 ? .75 : .6; cnt = 0; ms = 16; size(); }
  if (schwelle > 0 && cap <= .6 && cnt > 10 && ms > 1000 / schwelle) slow += roh; else slow = 0;
  if (slow > 3000) { ersatz('bildrate'); return; }
  raf = requestAnimationFrame(loop);
}
function weck() { dirty = true; if (!raf && sichtbar()) { last = performance.now(); slow = 0; cnt = 0; raf = requestAnimationFrame(loop); } }
stopp = () => { if (raf) cancelAnimationFrame(raf); raf = 0; removeEventListener('scroll', weck); removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', weck); };
const onResize = () => { size(); weck(); };
addEventListener('resize', onResize); addEventListener('scroll', weck, { passive: true }); document.addEventListener('visibilitychange', weck);
size(); play(); ui(); window.__netz = () => ({ ms, cap, p, szene: scene, laeuft: !!raf, segs: LB.map(l => l.n) }); weck();
}
})();
