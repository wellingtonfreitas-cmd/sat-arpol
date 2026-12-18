/* ═════════ ícones vetoriais (nítidos em qualquer resolução) ═════════ */
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const IC = {
  bolt: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'), clip: svg('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="m9 13 2 2 4-4"/>'),
  cup: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  book: svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 8h6M9 12h6"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  vol: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'), mute: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6m0-6 6 6"/>'),
  full: svg('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
  flame: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2s5 4.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="#ffd34d" stroke="#b97800" stroke-width="1"><path d="m12 2 2.9 6.6 7.1.6-5.4 4.7 1.7 7-6.3-3.8-6.3 3.8 1.7-7L2 9.2l7.1-.6z"/></svg>'
};
const trofeuSVG = cor => `<svg viewBox="0 0 24 24" fill="none" style="color:${cor}"><path d="M12 15c3 0 5-3 5-6V4H7v5c0 3 2 6 5 6z" fill="${cor}" stroke="#000" stroke-opacity=".5" stroke-width=".8"/><path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3" stroke="${cor}" stroke-width="1.6" stroke-linecap="round"/><path d="M12 15v4M8 21h8" stroke="${cor}" stroke-width="2" stroke-linecap="round"/><path d="M9 6.2c.2 1.6.8 3 2 4" stroke="#fff" stroke-opacity=".7" stroke-width="1.2" stroke-linecap="round"/></svg>`;

/* ilustração vetorial do ciclo frigorífico (fundo animado da tela inicial) */
function cicloSVG() {
  const lab = (x, y, t, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}" fill="#9df0ff" font-family="Orbitron,sans-serif" font-size="15" letter-spacing="4" opacity=".8">${t}</text>`;
  const zig = (x0, x1, y, h, n) => { let d = `M${x0} ${y}`; const w = (x1 - x0) / n; for (let i = 0; i < n; i++) d += ` L${x0 + w * (i + .5)} ${y + (i % 2 ? -h : h)}`; return d + ` L${x1} ${y}`; };
  return `<svg class="cycle-art" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><filter id="gl"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <g fill="none" stroke-width="5" filter="url(#gl)">
   <path class="flow" stroke="#ff6a3d" d="M880 254V110H660"/><path class="flow" stroke="#ffb347" d="M340 110H120V276"/>
   <path class="flow" stroke="#4de1ff" d="M120 324V490H340"/><path class="flow" stroke="#7fd0ff" d="M660 490H880V346"/></g>
  <g fill="none" stroke="#7cc8ff" stroke-width="2.5" opacity=".9">
   <rect x="340" y="76" width="320" height="68" rx="16"/><path d="${zig(360, 640, 110, 22, 12)}" stroke="#ff9a6a"/>
   <rect x="340" y="456" width="320" height="68" rx="16"/><path d="${zig(360, 640, 490, 22, 12)}" stroke="#4de1ff"/>
   <path d="M100 276h40l-20 24zM100 324h40l-20-24z" fill="rgba(77,225,255,.2)"/>
   <circle cx="880" cy="300" r="46" fill="rgba(47,140,255,.12)"/><path d="M862 322V278l36 22z" fill="rgba(255,106,61,.3)" stroke="#ff9a6a"/></g>
  ${lab(120, 250, 'EXPANSÃO')}${lab(880, 380, 'COMPRESSOR')}${lab(120, 560, 'EVAPORADOR', 'start')}${lab(880, 60, 'CONDENSADOR', 'end')}</svg>`;
}

/* ═════════ interface: toast, modal, abas, transições ═════════ */
function toast(msg, tipo = '') { const t = document.createElement('div'); t.className = 'toast ' + tipo; t.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3300); }
let modalFim = null;
function modalAbrir(html, aoFechar) {
  const bg = $('#modal-bg'); bg.innerHTML = `<div class="glass modal">${html}</div>`; bg.classList.add('on'); modalFim = aoFechar; Sfx.play('whoosh');
}
function modalFechar(v) { const bg = $('#modal-bg'); bg.classList.remove('on'); bg.innerHTML = ''; const f = modalFim; modalFim = null; if (f) f(v); }
function confirmar({ titulo, texto = '', ok = 'Confirmar', perigo = false }) {
  return new Promise(res => {
    modalAbrir(`<h3>${esc(titulo)}</h3>${texto ? `<p>${esc(texto)}</p>` : ''}<div class="row"><button class="btn ${perigo ? 'red' : ''}" id="m-ok">${esc(ok)}</button><button class="btn dark" id="m-no">Cancelar</button></div>`, res);
    $('#m-ok').onclick = () => modalFechar(true); $('#m-no').onclick = () => modalFechar(false); setTimeout(() => $('#m-no').focus(), 60);
  });
}
const MOOD = { menu: 1, quiz: .35, teste: .3, resultado: .8, revisao: 0 };
const ENTRAR = {}; let atual = null, goTk = 0;
function go(id, opc) {
  const tk = ++goTk, prox = $('#s-' + id), cur = atual && $('#s-' + atual);
  return new Promise(res => {
    const mostrar = () => {
      if (tk !== goTk) return res();
      ENTRAR[id]?.(opc); $$('.screen.on').forEach(s => s.classList.remove('on', 'leave', 'enter')); prox.classList.add('on', 'enter'); prox.scrollTop = 0; atual = id;
      if (cur && cur !== prox && ['quiz', 'teste'].includes(cur.id.slice(2))) cur.innerHTML = '';
      BG.humor(MOOD[id] ?? 1); setTimeout(() => prox.classList.remove('enter'), 1500); res();
    };
    if (cur && cur !== prox) { cur.classList.add('leave'); const sw = $('#sweep'); sw.classList.remove('go'); void sw.offsetWidth; sw.classList.add('go'); Sfx.play('whoosh'); setTimeout(mostrar, REDUZIDO ? 0 : 230); } else mostrar();
  });
}
const ST = i => `data-st style="--i:${i}"`;

/* ═════════ identificação (vem do CTA; não há login aqui) ═════════ */
const NOME = (() => { try { return decodeURIComponent((location.hash.match(/nome=([^&]*)/) || [])[1] || '').replace(/\+/g, ' ').trim().slice(0, 40); } catch { return ''; } })() || 'Jogador';
const NO_CTA = window.parent !== window;
const PEND = {};
addEventListener('message', e => {
  if (!NO_CTA || e.source !== window.parent || !e.data || e.data.tipo !== 'am-game-posicao') return;
  const f = PEND[e.data.id]; if (f) { delete PEND[e.data.id]; f(e.data); }
});
// envia o resultado ao CTA (que grava no ranking do Dashboard) e espera a posição de volta
function enviarResultado(dados) {
  return new Promise(res => {
    if (!NO_CTA) return res({ offline: true });
    const id = uid(); PEND[id] = res; setTimeout(() => { if (PEND[id]) { delete PEND[id]; res({ offline: true }); } }, 9000);
    window.parent.postMessage({ tipo: 'am-game-resultado', id, ...dados }, '*');
  });
}
function mostrarPosicao(r, ts) {
  const p = $('#pos-valor'), s = $('#salvo'); if (!p) return;
  if (r.ok) { p.textContent = r.posicao ? r.posicao + 'º' : '—'; s.textContent = r.novoRecorde ? '★ Novo recorde pessoal salvo no ranking do Dashboard' : 'Resultado salvo (seu recorde continua valendo)'; s.className = 'salvo ok'; }
  else { p.textContent = '—'; s.textContent = r.erro || 'Não foi possível salvar este resultado no ranking.'; s.className = 'salvo bad'; }
}

/* ═════════ menu ═════════ */
function tile(a, ic, t, d, cls = '', i = 0) { return `<button class="tile ${cls}" data-a="${a}" ${ST(i)}><span class="ic">${IC[ic]}</span><h3>${t}</h3><p>${d}</p><span class="go">▶</span></button>`; }
ENTRAR.menu = () => {
  $('#s-menu').innerHTML = `<div class="inner">
    <div class="welcome" ${ST(0)}>Game Active Mind</div>
    <div class="bar" ${ST(0)} style="justify-content:center"><div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center"><span class="chip"><span class="dot"></span>${esc(NOME)}</span><span class="chip">Banco <b>${BANK.length}</b></span></div></div>
    <div class="grid" id="grid-menu" style="max-width:760px">${[
      tile('quiz', 'bolt', 'Survival Técnico', 'Acerte sem errar. Um erro encerra a missão e cada resposta vale pontos.', '', 1),
      tile('teste', 'clip', 'Avaliação de Elite', 'Prova de 10 questões com nota de 0 a 10. A melhor nota vai para o ranking.', 'teal', 2)].join('')}</div>
    <p class="sub" style="font-size:.78rem;opacity:.7" ${ST(3)}>Os rankings ficam no Dashboard do Active Mind.</p></div>`;
  if (!$('#s-menu .cycle-art')) $('#s-menu').insertAdjacentHTML('afterbegin', cicloSVG());
};
function acao(a) { Sfx.play('click'); if (a === 'quiz') iniciarSurvival(); else if (a === 'teste') iniciarAvaliacao(); }

/* ═════════ motor de perguntas ═════════ */
let G = null, ULTIMA = null;
function limparJogo() { $('#s-quiz').innerHTML = ''; $('#s-teste').innerHTML = ''; }
function pararJogo() { if (G) { clearInterval(G.timer); G.sessao = -1; } G = null; }
const letras = ['A', 'B', 'C', 'D'];
function ordenarProgressivo(banco) { const por = { facil: [], medio: [], dificil: [] }; banco.forEach(q => por[q.n].push(q)); return [...embaralhar(por.facil), ...embaralhar(por.medio), ...embaralhar(por.dificil)]; }
function amostraProva(n = 10) {
  const por = { facil: [], medio: [], dificil: [] }; embaralhar(BANK).forEach(q => por[q.n].push(q)); const meta = { facil: 3, medio: 4, dificil: 3 }, fila = [];
  Object.keys(meta).forEach(k => fila.push(...por[k].splice(0, meta[k]))); const resto = embaralhar([...por.facil, ...por.medio, ...por.dificil]);
  while (fila.length < n && resto.length) fila.push(resto.pop()); return embaralhar(fila).slice(0, n);
}
function opcoesHTML(g) { return g.opcoes.map((o, i) => `<button class="opt" data-i="${i}" style="--i:${i}"><span class="k">${letras[i]}</span><span>${esc(o.t)}</span></button>`).join(''); }
const C_ANEL = 2 * Math.PI * 34;
const lvlTag = n => `<span class="lvl ${n}">${NIVEIS[n]}</span>`;

async function iniciarSurvival() {
  if (BANK.length < 1) return toast('O banco de questões está vazio.', 'bad');
  pararJogo(); G = { modo: 'quiz', nome: NOME, fila: ordenarProgressivo(BANK), i: 0, pontos: 0, acertos: 0, streak: 0, melhor: 0, t0: performance.now(), respostas: [], sessao: Date.now(), travado: false };
  limparJogo(); questaoSurvival(); await go('quiz');
}
function questaoSurvival() {
  const g = G; if (!g) return; if (g.i >= g.fila.length) return finalizarSurvival('completo');
  const q = g.fila[g.i]; g.opcoes = embaralhar(q.a.map((t, i) => ({ t, ok: i === q.r }))); g.travado = false; g.pronto = false; Sfx.play('whoosh');
  $('#s-quiz').innerHTML = `<div class="inner"><div class="glass panel wide">
    <div class="hud">
      <div class="grow"><div class="hud-t"><span>Módulo ${g.i + 1} / ${g.fila.length}</span><span>${g.acertos} acertos</span></div><div class="progress"><i style="width:${(g.i / g.fila.length) * 100}%"></i></div></div>
      <div class="ring" id="ring"><svg viewBox="0 0 80 80"><circle class="bg" cx="40" cy="40" r="34" fill="none" stroke-width="7"/><circle class="fg" id="ring-fg" cx="40" cy="40" r="34" fill="none" stroke-width="7" stroke-dasharray="${C_ANEL}" stroke-dashoffset="0"/></svg><b id="tm">30</b></div>
      <div class="score"><small>Pontos</small><b id="pt">${g.pontos}</b></div></div>
    <div class="qcard"><div class="cat"><span>${esc(q.c || 'Geral')}</span>${lvlTag(q.n)}${g.streak >= 2 ? `<span class="streak">${IC.flame} sequência ×${g.streak}</span>` : ''}</div>
      <p class="qtext">${esc(q.t)}</p><div class="opts ${g.opcoes.some(o => o.t.length > 48) ? '' : 'two'}" id="opts">${opcoesHTML(g)}</div><div id="fb"></div>
      <div class="row"><button class="btn gold hidden" id="nx"></button></div></div>
    <button class="link" id="abandona">Abandonar missão</button></div></div>`;
  $('#opts').onclick = e => { const b = e.target.closest('.opt'); if (b) responderSurvival(+b.dataset.i, b); };
  $('#abandona').onclick = async () => { if (await confirmar({ titulo: 'Abandonar missão?', texto: 'O progresso desta partida não será salvo no ranking.', ok: 'Abandonar', perigo: true })) { pararJogo(); go('menu'); } };
  g.limite = 30; g.tq0 = performance.now(); let ult = 30; const sess = g.sessao; clearInterval(g.timer);
  g.timer = setInterval(() => {
    if (G !== g || g.sessao !== sess) return clearInterval(g.timer);
    const rest = Math.max(0, g.limite - (performance.now() - g.tq0) / 1000), r = $('#ring'); if (!r) return;
    $('#ring-fg').style.strokeDashoffset = C_ANEL * (1 - rest / g.limite); $('#tm').textContent = Math.ceil(rest); r.classList.toggle('warn', rest <= 10 && rest > 5); r.classList.toggle('crit', rest <= 5);
    const s = Math.ceil(rest); if (s !== ult) { ult = s; if (s <= 5 && s > 0) Sfx.play('tick'); }
    if (rest <= 0) { clearInterval(g.timer); responderSurvival(-1); }
  }, 100);
}
function marcarRevelando(g, idx) {
  $$('#opts .opt').forEach((b, i) => { b.disabled = true; const ok = g.opcoes[i].ok; if (ok) b.classList.add('ok'); else if (i === idx) b.classList.add('bad'); else b.classList.add('dim'); });
}
function responderSurvival(idx, btn) {
  const g = G; if (!g || g.travado) return; g.travado = true; clearInterval(g.timer);
  const q = g.fila[g.i], seg = (performance.now() - g.tq0) / 1000, certa = idx >= 0 && g.opcoes[idx].ok, rest = Math.max(0, g.limite - seg);
  g.respostas.push({ pergunta: q.t, cat: q.c, nivel: q.n, respostaDada: idx >= 0 ? g.opcoes[idx].t : 'Sem resposta (tempo esgotado)', correta: q.a[q.r], isAcerto: certa, exp: q.e || '' });
  marcarRevelando(g, idx); const alvo = (btn || $('#opts .opt.ok')).getBoundingClientRect(), cx = alvo.left + alvo.width / 2, cy = alvo.top + alvo.height / 2;
  let ganho = 0;
  if (certa) {
    g.streak++; g.melhor = Math.max(g.melhor, g.streak); g.acertos++; ganho = (PESOS[q.n] || 10) + Math.min(5, Math.floor(rest / 6)); g.pontos += ganho; Sfx.play('ok');
    FXT.explodir(cx, cy, ['#2be39a', '#b6ffe3', '#4de1ff', '#fff'], 38); const p = document.createElement('div'); p.className = 'pop'; p.textContent = '+' + ganho; p.style.left = cx - 24 + 'px'; p.style.top = cy - 20 + 'px'; document.body.appendChild(p); setTimeout(() => p.remove(), 1000);
    contar($('#pt'), g.pontos, 500); const v = document.createElement('div'); v.className = 'vig ok'; document.body.appendChild(v); setTimeout(() => v.remove(), 800);
  } else {
    g.streak = 0; Sfx.play('bad'); FXT.explodir(cx, cy, ['#ff4d6d', '#ff9a6a', '#fff'], 26, 300); const c = $('.panel'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
    const v = document.createElement('div'); v.className = 'vig bad'; document.body.appendChild(v); setTimeout(() => v.remove(), 800);
  }
  $('#fb').innerHTML = `<div class="explain ${certa ? 'ok' : 'bad'}"><b>${certa ? `Correto! +${ganho} pts` : idx < 0 ? 'Tempo esgotado' : 'Resposta incorreta'}</b>${esc(q.e || (certa ? '' : 'A alternativa correta está destacada em verde.'))}</div>`;
  const nx = $('#nx'); nx.classList.remove('hidden'); nx.textContent = certa ? 'Próxima ▶' : 'Ver resultado ▶'; g.pronto = true;
  g.avancar = () => { Sfx.play('click'); if (certa) { g.i++; questaoSurvival(); } else finalizarSurvival('erro'); }; nx.onclick = g.avancar; setTimeout(() => nx.focus(), 50);
}
function tituloDe(pct) { return pct >= .9 ? 'Mestre HVAC-R' : pct >= .7 ? 'Especialista' : pct >= .5 ? 'Técnico de Campo' : 'Aprendiz do Frio'; }
function estrelasHTML(n) { return `<div class="stars">${[1, 2, 3, 4, 5].map(i => `<span style="--i:${i}" class="${i <= n ? '' : 'off'}">${IC.star}</span>`).join('')}</div>`; }
function finalizarSurvival(motivo) {
  const g = G; if (!g) return; clearInterval(g.timer); const tempo = (performance.now() - g.t0) / 1000;
  ULTIMA = { tipo: 'quiz', nome: g.nome, respostas: g.respostas, pontos: g.pontos, acertos: g.acertos, total: g.fila.length, tempo, melhor: g.melhor };
  const a = g.acertos, est = motivo === 'completo' ? 5 : a >= 25 ? 4 : a >= 15 ? 3 : a >= 8 ? 2 : a >= 3 ? 1 : 0, pct = a / g.fila.length;
  G = null; $('#s-resultado').dataset.tipo = 'quiz';
  $('#s-resultado').innerHTML = `<div class="inner"><div class="glass panel wide" ${ST(0)}>
    <div class="eyebrow">${motivo === 'completo' ? 'Missão perfeita' : 'Survival concluído'}</div><h2 class="title">${motivo === 'completo' ? 'Banco completo!' : 'Fim da missão'}</h2>
    <div class="big"><span id="cnt">0</span><small>PTS</small></div>${estrelasHTML(est)}
    <div class="rankname">${tituloDe(Math.max(pct, est / 5 * .9))}</div><p class="sub" style="font-size:1.15rem;font-weight:800;color:#fff;letter-spacing:.14em;text-transform:uppercase">${esc(ULTIMA.nome)}</p>
    <div class="stats"><div class="stat"><small>Acertos</small><b>${a}</b></div><div class="stat"><small>Melhor sequência</small><b>${ULTIMA.melhor}</b></div><div class="stat"><small>Tempo</small><b>${formatarTempo(tempo)}</b></div><div class="stat"><small>Posição</small><b id="pos-valor">…</b></div></div><div class="salvo" id="salvo">Salvando no ranking…</div>
    <div class="row"><button class="btn" data-r="rel">Ver telemetria</button><button class="btn gold" data-r="again">Jogar novamente</button></div><button class="link" data-r="menu">Menu principal</button></div></div>`;
  go('resultado').then(() => { contar($('#cnt'), g.pontos, 1300); if (a > 0) FXT.confete(a >= 8 ? 140 : 60); });
  enviarResultado({ modo: 'survival', valor: g.pontos, acertos: a, total: g.fila.length, segundos: Math.round(tempo) }).then(r => { mostrarPosicao(r); if (r.ok && r.posicao === 1 && r.novoRecorde && g.pontos > 0) setTimeout(() => celebrar('Novo recordista do ranking Survival', ULTIMA.nome), 900); });
}

async function iniciarAvaliacao() {
  if (BANK.length < 1) return toast('O banco de questões está vazio.', 'bad');
  pararJogo(); const fila = amostraProva(10); G = { modo: 'teste', nome: NOME, fila, i: 0, acertos: 0, t0: performance.now(), respostas: [], sessao: Date.now(), travado: false };
  limparJogo(); questaoProva(); await go('teste');
}
function questaoProva() {
  const g = G; if (!g) return; if (g.i >= g.fila.length) return concluirProva();
  const q = g.fila[g.i]; g.opcoes = embaralhar(q.a.map((t, i) => ({ t, ok: i === q.r }))); g.travado = false; Sfx.play('whoosh');
  $('#s-teste').innerHTML = `<div class="inner"><div class="glass panel wide">
    <div class="hud"><div class="grow"><div class="hud-t"><span>Questão ${g.i + 1} de ${g.fila.length}</span><span id="el">00:00:00</span></div><div class="progress"><i style="width:${(g.i / g.fila.length) * 100}%"></i></div></div></div>
    <div class="qcard"><div class="cat"><span>Avaliação de elite</span></div><p class="qtext">${esc(q.t)}</p><div class="opts ${g.opcoes.some(o => o.t.length > 48) ? '' : 'two'}" id="opts">${opcoesHTML(g)}</div></div>
    <button class="link" id="abandona">Cancelar avaliação</button></div></div>`;
  $('#opts').onclick = e => { const b = e.target.closest('.opt'); if (b) responderProva(+b.dataset.i, b); };
  $('#abandona').onclick = async () => { if (await confirmar({ titulo: 'Cancelar a avaliação?', texto: 'Nada será salvo.', ok: 'Cancelar prova', perigo: true })) { pararJogo(); go('menu'); } };
  const sess = g.sessao; clearInterval(g.timer); g.timer = setInterval(() => { if (G !== g || g.sessao !== sess) return clearInterval(g.timer); const e = $('#el'); if (e) e.textContent = formatarTempo((performance.now() - g.t0) / 1000); }, 500);
}
function responderProva(idx, btn) {
  const g = G; if (!g || g.travado) return; g.travado = true; Sfx.play('click'); const q = g.fila[g.i], certa = g.opcoes[idx].ok;
  btn.classList.add('sel'); $$('#opts .opt').forEach(b => { b.disabled = true; if (b !== btn) b.classList.add('dim'); }); const r = btn.getBoundingClientRect(); FXT.explodir(r.left + r.width / 2, r.top + r.height / 2, ['#4de1ff', '#2f8cff', '#fff'], 16, 220);
  g.respostas.push({ pergunta: q.t, cat: q.c, nivel: q.n, respostaDada: g.opcoes[idx].t, correta: q.a[q.r], isAcerto: certa, exp: q.e || '' }); if (certa) g.acertos++;
  const sess = g.sessao; setTimeout(() => { if (G === g && g.sessao === sess) { g.i++; questaoProva(); } }, 420);
}
function concluirProva() {
  const g = G; if (!g) return; clearInterval(g.timer); g.tempo = (performance.now() - g.t0) / 1000; const total = g.fila.length, nota = (g.acertos / total * 10);
  ULTIMA = { tipo: 'teste', nome: g.nome, respostas: g.respostas, nota: nota.toFixed(2), acertos: g.acertos, total, tempo: g.tempo }; G = null;
  const est = Math.round(nota / 2);
  $('#s-resultado').innerHTML = `<div class="inner"><div class="glass panel wide" ${ST(0)}><div class="eyebrow">Avaliação concluída</div><h2 class="title">Resultado final</h2>
    <div class="big"><span id="cnt">0.00</span><small>/ 10</small></div>${estrelasHTML(est)}<div class="rankname">${tituloDe(nota / 10)}</div>
    <p class="sub" style="font-size:1.15rem;font-weight:800;color:#fff;letter-spacing:.14em;text-transform:uppercase">${esc(ULTIMA.nome)}</p>
    <div class="stats"><div class="stat"><small>Acertos</small><b>${ULTIMA.acertos}/${total}</b></div><div class="stat"><small>Tempo</small><b>${formatarTempo(ULTIMA.tempo)}</b></div><div class="stat"><small>Posição</small><b id="pos-valor">…</b></div></div><div class="salvo" id="salvo">Salvando no ranking…</div>
    <div class="row"><button class="btn" data-r="rel">Gerar relatório técnico</button><button class="btn gold" data-r="menu">Menu principal</button></div></div></div>`;
  go('resultado').then(() => { contar($('#cnt'), nota, 1300, 2); if (nota >= 6) FXT.confete(nota >= 9 ? 170 : 80); });
  enviarResultado({ modo: 'avaliacao', acertos: ULTIMA.acertos, total, segundos: Math.round(ULTIMA.tempo) }).then(r => { mostrarPosicao(r); if (r.ok && r.posicao === 1 && r.novoRecorde && nota > 0) setTimeout(() => celebrar('Nova melhor nota do ranking Avaliação', ULTIMA.nome), 900); });
}
$('#s-resultado').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; Sfx.play('click'); const r = b.dataset.r; if (r === 'rel') go('revisao'); else if (r === 'again') iniciarSurvival(); else go('menu'); });

/* ═════════ relatório técnico (tela + impressão A4) ═════════ */
ENTRAR.revisao = () => {
  const u = ULTIMA || { tipo: 'quiz', nome: 'TÉCNICO', respostas: [], tempo: 0 }, quiz = u.tipo === 'quiz';
  const itens = u.respostas.map((r, i) => `<div class="it"><div class="tag">${esc(r.cat || 'Geral')} · ${NIVEIS[r.nivel] || ''}</div><div class="q">${i + 1}. ${esc(r.pergunta)}</div>
    <div>Sua resposta: <span class="${r.isAcerto ? 'ok' : 'no'}">${esc(r.respostaDada)}</span></div>${!r.isAcerto ? `<div>Correção: <span class="ok">${esc(r.correta)}</span></div>` : ''}${r.exp ? `<div class="ex">${esc(r.exp)}</div>` : ''}</div>`).join('');
  $('#s-revisao').innerHTML = `<div class="inner"><div class="paper"><h2>RELATÓRIO TÉCNICO</h2><div style="text-align:center;color:#557;font-size:.8rem;letter-spacing:.3em">QUIZ HVAC-R · ${quiz ? 'SURVIVAL TÉCNICO' : 'AVALIAÇÃO DE ELITE'}</div>
    <div class="meta"><div><div><b>PROFISSIONAL:</b> ${esc(u.nome.toUpperCase())}</div><div><b>DATA:</b> ${new Date().toLocaleDateString('pt-BR')}</div></div>
    <div style="text-align:right"><div><b>${quiz ? 'PONTUAÇÃO' : 'AVALIAÇÃO'}:</b> ${quiz ? (u.pontos ?? 0) + ' pts' : u.nota + ' / 10,00'}</div><div><b>ACERTOS:</b> ${u.acertos ?? 0} de ${quiz ? u.respostas.length : u.total}</div><div><b>TEMPO:</b> ${formatarTempo(u.tempo)}</div></div></div>
    ${itens || '<p>Sem respostas registradas.</p>'}<div class="row no-print" style="margin-top:22px"><button class="btn" id="imprimir">Imprimir (A4)</button><button class="btn dark" id="fechar-rel">Fechar</button></div></div></div>`;
  $('#imprimir').onclick = () => window.print(); $('#fechar-rel').onclick = () => go(ULTIMA ? 'resultado' : 'menu');
};

/* ═════════ celebração ═════════ */
function celebrar(sub, nome) {
  $('.cel-name').textContent = `${sub} · ${nome}`; $('#celebra').classList.add('on'); Sfx.play('fanfare'); Trofeu.abrir(); setTimeout(() => FXT.confete(200), 300); setTimeout(() => FXT.confete(140), 1800);
}
function fecharCelebracao() { $('#celebra').classList.remove('on'); Trofeu.fechar(); Sfx.play('click'); }

/* ═════════ eventos globais ═════════ */
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('.btn'); if (b && !b.disabled) { const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height), sp = document.createElement('span'); sp.className = 'ripple'; sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`; b.appendChild(sp); setTimeout(() => sp.remove(), 700); }
});
document.addEventListener('pointermove', e => {
  const t = e.target.closest?.('.glass,.tile'); if (!t) return; const r = t.getBoundingClientRect(); t.style.setProperty('--mx', (e.clientX - r.left) + 'px'); t.style.setProperty('--my', (e.clientY - r.top) + 'px');
  if (t.classList.contains('tile') && e.pointerType === 'mouse' && !REDUZIDO) { const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; t.style.transform = `perspective(800px) rotateX(${(-y * 9).toFixed(2)}deg) rotateY(${(x * 11).toFixed(2)}deg) translateY(-4px)`; }
});
document.addEventListener('pointerout', e => { const t = e.target.closest?.('.tile'); if (t && !t.contains(e.relatedTarget)) t.style.transform = ''; });
$('#s-menu').addEventListener('click', e => { const t = e.target.closest('.tile'); if (t) acao(t.dataset.a); });
document.addEventListener('keydown', e => {
  const modal = $('#modal-bg').classList.contains('on'), cel = $('#celebra').classList.contains('on');
  if (e.key === 'Escape') { if (modal) modalFechar(null); else if (cel) fecharCelebracao(); return; }
  if (modal || cel) return;
  const g = G; if (!g || !['quiz', 'teste'].includes(atual) || e.target.matches('input,textarea')) return;
  if (g.pronto && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); g.avancar?.(); return; }
  const k = e.key.toLowerCase(); if (k.length !== 1 || g.travado) return;
  let i = '1234'.indexOf(k); if (i < 0) i = 'abcd'.indexOf(k); if (i >= 0) $$('#opts .opt')[i]?.click();
});
function telaCheia() { const d = document, el = d.documentElement; if (!d.fullscreenElement && !d.webkitFullscreenElement) (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => { }); else (d.exitFullscreen || d.webkitExitFullscreen)?.call(d); }

/* ═════════ inicialização ═════════ */
function init() {
  carregarBanco();
  $('#tool-som').innerHTML = Sfx.on ? IC.vol : IC.mute; $('#tool-som').classList.toggle('off', !Sfx.on);
  $('#tool-som').onclick = () => { const on = Sfx.alternar(); $('#tool-som').innerHTML = on ? IC.vol : IC.mute; $('#tool-som').classList.toggle('off', !on); };
  $('#tool-full').innerHTML = IC.full; $('#tool-full').onclick = telaCheia;
  $('#btn-fechar-cel').onclick = fecharCelebracao; $('#trophy-fb').innerHTML = trofeuSVG('#ffd34d');
  addEventListener('beforeunload', () => pararJogo());
  if (!BANK.length) { $('#s-menu').innerHTML = '<div class="inner"><div class="glass panel"><h2 class="title">Banco de questões vazio</h2><p class="sub">Não foi possível carregar o arquivo banco.js.</p></div></div>'; go('menu'); return; }
  go('menu');
}
init();
