'use strict';
/* ═════════ utilitários ═════════ */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const REDUZIDO = matchMedia('(prefers-reduced-motion: reduce)').matches;
const semAcento = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function embaralhar(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function formatarTempo(s) {
  s = Math.max(0, Math.round(s || 0));
  const h = String(Math.floor(s / 3600)).padStart(2, '0'), m = String(Math.floor((s % 3600) / 60)).padStart(2, '0'), c = String(s % 60).padStart(2, '0');
  return `${h}:${m}:${c}`;
}
function contar(el, ate, ms = 1100, casas = 0) {
  if (!el) return; if (REDUZIDO) { el.textContent = ate.toFixed(casas); return; }
  const t0 = performance.now();
  (function f(t) { const p = clamp((t - t0) / ms, 0, 1), e = 1 - Math.pow(1 - p, 3); el.textContent = (ate * e).toFixed(casas); if (p < 1) requestAnimationFrame(f); })(t0);
}
const NIVEIS = { facil: 'Aprendiz', medio: 'Técnico', dificil: 'Especialista' };
const PESOS = { facil: 10, medio: 15, dificil: 20 };

/* ═════════ armazenamento (à prova de falhas) ═════════ */
const Store = {
  mem: {},
  raw(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? (k in this.mem ? this.mem[k] : d) : v; } catch { return k in this.mem ? this.mem[k] : d; } },
  setRaw(k, v) { try { localStorage.setItem(k, v); } catch { this.mem[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch { } delete this.mem[k]; },
  get(k, d) { const v = this.raw(k); if (v === null || v === undefined) return d; try { return JSON.parse(v); } catch { return d; } },
  set(k, v) { this.setRaw(k, JSON.stringify(v)); }
};

/* ═════════ banco de questões (arquivo banco.js, ao lado deste) ═════════ */
let BANK = [];
function validaQ(q) { return q && typeof q.t === 'string' && q.t.trim() && Array.isArray(q.a) && q.a.length === 4 && q.a.every(x => typeof x === 'string' && x.trim()) && Number.isInteger(q.r) && q.r >= 0 && q.r < 4 && NIVEIS[q.n]; }
function carregarBanco() {
  const base = Array.isArray(window.BANCO_BASE) ? window.BANCO_BASE : [];
  const vistos = new Set();
  BANK = base.filter(validaQ).filter(q => { const k = semAcento(q.t); if (vistos.has(k)) return false; vistos.add(k); return true; }).map((q, i) => ({ ...q, id: 'q' + i }));
}

/* ═════════ sons (sintetizados, sem arquivos) ═════════ */
const Sfx = {
  on: Store.raw('hvac_som') !== '0', ctx: null,
  ensure() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { } } if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => { }); return this.ctx; },
  tom(f, t0, d, tipo = 'sine', vol = .16, f2) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = tipo; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + .012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + d + .05);
  },
  play(n) {
    if (!this.on) return; const c = this.ensure(); if (!c) return; const t = c.currentTime;
    switch (n) {
      case 'click': this.tom(880, t, .06, 'triangle', .07); break;
      case 'ok': this.tom(660, t, .14, 'sine', .15); this.tom(990, t + .09, .26, 'sine', .15); this.tom(1320, t + .09, .3, 'triangle', .04); break;
      case 'bad': this.tom(190, t, .38, 'sawtooth', .12, 70); this.tom(140, t + .02, .38, 'square', .05, 60); break;
      case 'tick': this.tom(1500, t, .035, 'square', .035); break;
      case 'whoosh': this.tom(260, t, .3, 'sine', .06, 1100); break;
      case 'fanfare': [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { this.tom(f, t + i * .13, .55, 'triangle', .13); this.tom(f * 2, t + i * .13, .5, 'sine', .04); });
        this.tom(1046.5, t + .62, 1.3, 'triangle', .14); this.tom(1318.5, t + .62, 1.3, 'sine', .08); this.tom(1568, t + .62, 1.3, 'sine', .06); break;
    }
  },
  alternar() { this.on = !this.on; Store.setRaw('hvac_som', this.on ? '1' : '0'); if (this.on) this.play('click'); return this.on; }
};

/* ═════════ fundo animado em alta resolução (cristais + aurora) ═════════ */
const BG = (() => {
  const cv = $('#fx-bg'), cx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, flakes = [], sprites = [], humor = 1, alvo = 1, t = 0, ultimo = 0;
  function sprite(px) {
    const s = document.createElement('canvas'); s.width = s.height = px; const c = s.getContext('2d'); c.translate(px / 2, px / 2);
    c.lineCap = 'round'; c.shadowColor = 'rgba(120,225,255,.9)'; c.shadowBlur = px / 14; c.strokeStyle = 'rgba(214,246,255,.95)'; c.lineWidth = px / 26;
    const R = px * .4; for (let i = 0; i < 6; i++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, R); c.moveTo(0, R * .45); c.lineTo(R * .26, R * .7); c.moveTo(0, R * .45); c.lineTo(-R * .26, R * .7); c.moveTo(0, R * .72); c.lineTo(R * .16, R * .88); c.moveTo(0, R * .72); c.lineTo(-R * .16, R * .88); c.stroke(); }
    c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(0, 0, px / 40, 0, 7); c.fill(); return s;
  }
  function redim() {
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = clamp(Math.round(W * H / 20000), 26, 80); flakes = Array.from({ length: n }, () => novo(true));
  }
  function novo(inicio) { const z = rnd(.25, 1); return { x: rnd(0, W), y: inicio ? rnd(0, H) : rnd(-60, -10), z, s: 8 + z * 24, v: 12 + z * 34, ph: rnd(0, 7), rot: rnd(0, 6.28), sp: rnd(-.5, .5), sp2: rnd(0, 3), sp3: rnd(.5, 1.5), sp: rnd(-.6, .6), sp4: rnd(0, 1), sp5: sprites.length ? Math.floor(rnd(0, sprites.length)) : 0 }; }
  function frame(now) {
    requestAnimationFrame(frame); if (document.hidden) return;
    const dt = Math.min(.05, (now - ultimo) / 1000 || .016); ultimo = now; t += dt; humor += (alvo - humor) * Math.min(1, dt * 2.5);
    cx.clearRect(0, 0, W, H);
    // aurora
    cx.globalCompositeOperation = 'lighter';
    const blobs = [[.2, .25, 'rgba(47,140,255,', .16, .13], [.8, .3, 'rgba(77,225,255,', .1, .17], [.5, .85, 'rgba(110,70,255,', .08, .11]];
    blobs.forEach(([bx, by, col, a, sp], i) => {
      const x = W * (bx + Math.sin(t * sp + i) * .12), y = H * (by + Math.cos(t * sp * 1.3 + i * 2) * .1), r = Math.max(W, H) * .5;
      const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col + (a * (.5 + humor * .5)) + ')'); g.addColorStop(1, col + '0)'); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    });
    cx.globalCompositeOperation = 'source-over';
    // cristais
    if (!REDUZIDO) flakes.forEach(f => {
      f.y += f.v * dt * (.35 + humor * .65); f.x += Math.sin(t * f.sp3 + f.ph) * 10 * dt * f.z + f.sp * 6 * dt; f.rot += f.sp * dt * .6;
      if (f.y > H + 40) Object.assign(f, novo(false), { x: rnd(0, W) });
      const sp = sprites[f.sp5 % sprites.length]; if (!sp) return;
      cx.globalAlpha = (.18 + f.z * .55) * (.3 + humor * .7); cx.save(); cx.translate(f.x, f.y); cx.rotate(f.rot); cx.drawImage(sp, -f.s / 2, -f.s / 2, f.s, f.s); cx.restore();
    });
    cx.globalAlpha = 1;
  }
  sprites = [sprite(160), sprite(160), sprite(160)];
  addEventListener('resize', redim); redim(); requestAnimationFrame(frame);
  return { humor(v) { alvo = v; } };
})();

/* ═════════ partículas e confete (camada superior) ═════════ */
const FXT = (() => {
  const cv = $('#fx-top'), cx = cv.getContext('2d'); let W, H, dpr, ps = [], rodando = false, ultimo = 0;
  function redim() { dpr = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  addEventListener('resize', redim); redim();
  function loop(now) {
    const dt = Math.min(.04, (now - ultimo) / 1000 || .016); ultimo = now; cx.clearRect(0, 0, W, H);
    ps = ps.filter(p => (p.vida -= dt) > 0 && p.y < H + 40);
    ps.forEach(p => {
      p.vy += p.g * dt; p.vx *= p.arrasto; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      cx.globalAlpha = clamp(p.vida / p.max * 2, 0, 1); cx.fillStyle = p.cor; cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
      if (p.forma === 'c') { cx.beginPath(); cx.arc(0, 0, p.s, 0, 7); cx.fill(); } else { cx.fillRect(-p.s, -p.s / 2.4, p.s * 2, p.s / 1.2); }
      cx.restore();
    });
    cx.globalAlpha = 1;
    if (ps.length) requestAnimationFrame(loop); else { rodando = false; cx.clearRect(0, 0, W, H); }
  }
  function add(arr) { ps.push(...arr); if (!rodando) { rodando = true; ultimo = performance.now(); requestAnimationFrame(loop); } }
  return {
    explodir(x, y, cores, n = 34, v = 420) {
      if (REDUZIDO) return;
      add(Array.from({ length: n }, () => { const a = rnd(0, 6.283), s = rnd(.25, 1) * v; return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, g: 700, arrasto: .985, s: rnd(2, 5), cor: cores[Math.floor(rnd(0, cores.length))], vida: rnd(.5, 1.1), max: 1.1, rot: rnd(0, 6), vr: rnd(-9, 9), forma: Math.random() < .5 ? 'c' : 'r' }; }));
    },
    confete(n = 160) {
      if (REDUZIDO) return; const cores = ['#ffd34d', '#4de1ff', '#2f8cff', '#fff', '#ff9f1c', '#2be39a', '#ff7a93'];
      add(Array.from({ length: n }, () => ({ x: rnd(0, W), y: rnd(-H * .4, -10), vx: rnd(-60, 60), vy: rnd(80, 260), g: 120, arrasto: .995, s: rnd(3, 7), cor: cores[Math.floor(rnd(0, cores.length))], vida: rnd(3, 6), max: 6, rot: rnd(0, 6), vr: rnd(-8, 8), forma: 'r' })));
    }
  };
})();

/* ═════════ troféu 3D (Three.js embutido; sem internet) ═════════ */
const Trofeu = (() => {
  let R = null, cena, cam, grupo, estrelas, brilhos, raf = 0, ro = null, ptr = { x: 0, y: 0 };
  const caixa = () => $('#trophy');
  function texBrilho() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.2, 'rgba(255,230,140,.9)'); g.addColorStop(.5, 'rgba(255,190,60,.25)'); g.addColorStop(1, 'rgba(255,190,60,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2; x.beginPath(); x.moveTo(64, 4); x.lineTo(64, 124); x.moveTo(4, 64); x.lineTo(124, 64); x.stroke(); return new THREE.CanvasTexture(c);
  }
  function monta() {
    const box = caixa(); const w = box.clientWidth || 600, h = box.clientHeight || 420;
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); R.setSize(w, h); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15;
    box.innerHTML = ''; box.appendChild(R.domElement);
    cena = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, w / h, .1, 200); cam.position.set(0, 4.2, 21); cam.lookAt(0, 3.4, 0);
    // ambiente de estúdio (reflexos no ouro)
    const pm = new THREE.PMREMGenerator(R), env = new THREE.Scene(); env.background = new THREE.Color(0x050b1c);
    const painel = (c, sx, sy, px, py, pz, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * c[3], c[1] * c[3], c[2] * c[3]), side: THREE.DoubleSide })); m.position.set(px, py, pz); m.rotation.y = ry; env.add(m); return m; };
    painel([1, 1, 1, 9], 22, 6, 0, 14, 0, 0).rotation.x = Math.PI / 2; painel([.8, .95, 1, 5], 4, 18, -14, 3, 4, Math.PI / 2.4); painel([1, .8, .5, 5], 4, 18, 14, 3, 4, -Math.PI / 2.4); painel([.4, .8, 1, 3], 18, 3, 0, 2, -14, 0);
    cena.environment = pm.fromScene(env, .03).texture; pm.dispose();
    const ouro = new THREE.MeshStandardMaterial({ color: 0xffc43a, metalness: 1, roughness: .16, envMapIntensity: 1.5, side: THREE.DoubleSide });
    const ouroF = new THREE.MeshStandardMaterial({ color: 0xffe08a, metalness: 1, roughness: .08, envMapIntensity: 1.8 });
    const marmore = new THREE.MeshStandardMaterial({ color: 0x0a1226, metalness: .55, roughness: .18, envMapIntensity: 1.1 });
    grupo = new THREE.Group();
    // base
    const cil = (r1, r2, hh, y, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, hh, 64), mat); m.position.y = y; grupo.add(m); return m; };
    cil(3.0, 3.2, .5, 0, marmore); cil(2.55, 2.95, .55, .52, marmore); cil(1.55, 1.85, .34, .92, ouroF);
    const anel = new THREE.Mesh(new THREE.TorusGeometry(2.62, .07, 16, 96), ouroF); anel.rotation.x = Math.PI / 2; anel.position.y = .82; grupo.add(anel);
    const anel2 = anel.clone(); anel2.scale.set(1.16, 1.16, 1); anel2.position.y = .27; grupo.add(anel2);
    // taça (torno)
    const perfil = [[0, 1.0], [1.5, 1.0], [1.62, 1.14], [1.3, 1.3], [.55, 1.6], [.36, 2.0], [.36, 2.7], [.75, 3.0], [1.2, 3.3], [1.95, 4.0], [2.35, 4.9], [2.5, 6.0], [2.46, 6.25], [2.34, 6.25], [2.34, 6.02], [2.2, 4.95], [1.78, 4.15], [.9, 3.7], [0, 3.6]].map(p => new THREE.Vector2(p[0], p[1]));
    const copa = new THREE.Mesh(new THREE.LatheGeometry(perfil, 96), ouro); grupo.add(copa);
    const aro = new THREE.Mesh(new THREE.TorusGeometry(2.4, .09, 16, 96), ouroF); aro.rotation.x = Math.PI / 2; aro.position.y = 6.15; grupo.add(aro);
    const nodo = new THREE.Mesh(new THREE.SphereGeometry(.62, 48, 32), ouroF); nodo.position.y = 2.35; nodo.scale.y = .8; grupo.add(nodo);
    // alças
    [-1, 1].forEach(s => { const a = new THREE.Mesh(new THREE.TorusGeometry(.9, .15, 20, 64, Math.PI), ouro); a.scale.set(1, 1.25, 1); a.rotation.z = s * Math.PI / 2 * -1; a.position.set(s * 2.12, 4.85, 0); grupo.add(a); });
    // placa
    const placa = new THREE.Mesh(new THREE.BoxGeometry(2.2, .6, .08), ouroF); placa.position.set(0, .55, 2.93); grupo.add(placa);
    // estrela
    const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .55 : 1.3, a = Math.PI / 2 + i * Math.PI / 5; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } sh.closePath();
    estrelas = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .35, bevelEnabled: true, bevelThickness: .12, bevelSize: .1, bevelSegments: 3 }), new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xff9d00, emissiveIntensity: .75, metalness: .6, roughness: .25, envMapIntensity: 1.4 })); estrelas.position.set(0, 8.0, -.2); grupo.add(estrelas);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: texBrilho(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); gl.scale.set(6, 6, 1); gl.position.set(0, 8.2, 0); grupo.add(gl); grupo.userData.gl = gl;
    grupo.position.y = -.4; cena.add(grupo);
    // piso brilhante
    const disco = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshBasicMaterial({ map: texBrilho(), blending: THREE.AdditiveBlending, transparent: true, opacity: .35, depthWrite: false })); disco.rotation.x = -Math.PI / 2; disco.position.y = -.65; cena.add(disco);
    // faíscas
    const n = 260, pos = new Float32Array(n * 3), vel = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), r = rnd(2, 9); pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = rnd(-1, 13); pos[i * 3 + 2] = Math.sin(a) * r; vel[i] = rnd(.3, 1.1); }
    const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gp.userData.vel = vel;
    brilhos = new THREE.Points(gp, new THREE.PointsMaterial({ map: texBrilho(), size: .55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe9a8 })); cena.add(brilhos);
    cena.add(new THREE.AmbientLight(0x6688cc, .35)); const luz = new THREE.DirectionalLight(0xffffff, 2.2); luz.position.set(6, 12, 9); cena.add(luz);
    const luz2 = new THREE.PointLight(0x4de1ff, 60, 40); luz2.position.set(-9, 5, 6); cena.add(luz2);
    ro = new ResizeObserver(() => { const b = caixa(); if (!R || !b.clientWidth) return; R.setSize(b.clientWidth, b.clientHeight); cam.aspect = b.clientWidth / b.clientHeight; cam.updateProjectionMatrix(); }); ro.observe(box);
  }
  function anima(now) {
    raf = requestAnimationFrame(anima); const t = now / 1000;
    grupo.rotation.y = t * .55 + ptr.x * .5; grupo.position.y = -.4 + Math.sin(t * 1.2) * .18; estrelas.rotation.y = Math.sin(t * 1.5) * .7; grupo.userData.gl.material.opacity = .75 + Math.sin(t * 3) * .25;
    cam.position.y = 4.2 + ptr.y * -1.2; cam.lookAt(0, 3.4, 0);
    const p = brilhos.geometry.attributes.position, v = brilhos.geometry.userData.vel; for (let i = 0; i < v.length; i++) { let y = p.getY(i) + v[i] * .018; if (y > 13) y = -1; p.setY(i, y); } p.needsUpdate = true; brilhos.rotation.y = t * .05;
    R.render(cena, cam);
  }
  addEventListener('pointermove', e => { ptr.x = (e.clientX / innerWidth - .5) * 2; ptr.y = (e.clientY / innerHeight - .5) * 2; });
  return {
    abrir() {
      const box = caixa(), fb = $('.trophy-fb');
      if (typeof THREE === 'undefined') { fb.style.display = 'grid'; return; }
      try { if (!R) monta(); fb.style.display = 'none'; cancelAnimationFrame(raf); raf = requestAnimationFrame(anima); const b = caixa(); R.setSize(b.clientWidth, b.clientHeight); cam.aspect = b.clientWidth / b.clientHeight; cam.updateProjectionMatrix(); }
      catch (e) { console.warn('WebGL indisponível, usando troféu 2D', e); R = null; box.innerHTML = ''; fb.style.display = 'grid'; }
    },
    fechar() { cancelAnimationFrame(raf); raf = 0; }
  };
})();
