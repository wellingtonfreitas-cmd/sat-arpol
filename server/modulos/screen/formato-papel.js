/* CTA SCREEN · Formato da página: papel A0 a A5 (retrato ou paisagem) ou tela (16:9, 4:3…).
   - Botão "📐" ao lado do nome da apresentação mostra o formato atual e abre a escolha.
   - PDF, PowerPoint e impressão saem no tamanho real do papel escolhido. */
(function () {
  'use strict';
  // Tamanhos ISO 216 em mm (largura × altura em retrato)
  const PAPEIS = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210] };
  // A tela de edição usa a mesma resolução do A4 300 dpi para todos (mesma proporção √2);
  // na exportação a imagem é ajustada ao tamanho real do papel.
  const PX = [2480, 3508];
  const TELAS = ['w16', 'w16f', 's43', 'p916', 'uw', 'sq'];

  // Reorganiza a lista de formatos: telas, depois papéis (A0…A5, retrato e paisagem), depois personalizado
  const antigos = Object.assign({}, FORMATS);
  for (const k of Object.keys(FORMATS)) delete FORMATS[k];
  for (const k of TELAS) if (antigos[k]) FORMATS[k] = antigos[k];
  const chave = (t, paisagem) => (t === 'A4' ? (paisagem ? 'a4l' : 'a4') : t.toLowerCase() + (paisagem ? 'l' : 'p'));
  for (const t of Object.keys(PAPEIS)) for (const paisagem of [false, true]) {
    const [pw, ph] = PAPEIS[t];
    FORMATS[chave(t, paisagem)] = {
      n: `${t} ${paisagem ? 'paisagem' : 'retrato'} · ${paisagem ? ph : pw}×${paisagem ? pw : ph} mm`,
      w: paisagem ? PX[1] : PX[0], h: paisagem ? PX[0] : PX[1],
      a4: true, paper: PAPEIS[t], pn: t,
    };
  }
  FORMATS.custom = antigos.custom || { n: 'Personalizado…', w: 3840, h: 2160 };

  // dpi da exportação para papel (largura em px ÷ largura do papel em polegadas)
  window.papelDpi = function (w) {
    const f = FORMATS[DOC.format]; if (!f || !f.paper) return 0;
    const [W, H] = dims(); const larg = W < H ? Math.min(...f.paper) : Math.max(...f.paper);
    return Math.round(w / (larg / 25.4));
  };

  // ---------- aplicar um formato ----------
  function aplicarFormato(k) {
    if (!FORMATS[k] || k === DOC.format) return;
    DOC.format = k;
    if (k !== 'custom') { DOC.cw = FORMATS[k].w; DOC.ch = FORMATS[k].h; }
    if (typeof relayoutAll === 'function') relayoutAll();
    const pd = document.getElementById('p-doc'); if (pd) pd._built = false;
    if (typeof buildThumbs === 'function') buildThumbs();
    if (typeof buildAllPanes === 'function') buildAllPanes();
    redraw(true); commit(); if (typeof updExp === 'function') updExp();
    atualizarChip();
    toast('Formato: ' + FORMATS[k].n);
  }

  // ---------- interface ----------
  const css = document.createElement('style');
  css.textContent = `
  #fmtChip{margin-left:6px;flex:none;font-size:10px;line-height:1.2;color:var(--cyan,#7fe0ff);background:transparent;border:1px solid var(--line,#1b2a52);border-radius:7px;padding:2px 7px;cursor:pointer;white-space:nowrap}
  #fmtChip:hover{border-color:var(--gold,#e8b84a);color:var(--gold2,#f6d58a)}
  #fmtBox{position:fixed;inset:0;z-index:9999;background:rgba(2,6,16,.72);display:none;align-items:center;justify-content:center}
  #fmtBox .box{width:min(440px,94vw);background:var(--panel,#0a1329);border:1px solid var(--line,#1b2a52);border-radius:16px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  #fmtBox h3{margin:0 0 12px;font-size:16px;letter-spacing:.08em;color:var(--gold2,#f6d58a)}
  #fmtBox .rot{font-size:11px;letter-spacing:.12em;color:var(--mut,#8291b6);margin:12px 0 6px;text-transform:uppercase}
  #fmtBox .ops{display:flex;flex-wrap:wrap;gap:6px}
  #fmtBox .op{flex:1 1 0;min-width:56px;padding:9px 6px;border-radius:10px;border:1px solid var(--line,#1b2a52);background:var(--panel2,#0f1b38);color:var(--txt,#e6ebf7);cursor:pointer;font-size:13px;text-align:center}
  #fmtBox .op small{display:block;font-size:10px;color:var(--mut,#8291b6);margin-top:2px}
  #fmtBox .op.on{border-color:var(--gold,#e8b84a);background:rgba(232,184,74,.14);color:var(--gold2,#f6d58a)}
  #fmtBox .ori{display:flex;align-items:center;justify-content:center;gap:8px}
  #fmtBox .ori i{display:inline-block;border:2px solid currentColor;border-radius:2px}
  #fmtBox select{width:100%;background:var(--panel2,#0f1b38);border:1px solid var(--line,#1b2a52);border-radius:10px;padding:9px;color:var(--txt,#e6ebf7)}
  #fmtBox .nota{font-size:11px;color:var(--mut,#8291b6);margin-top:12px;line-height:1.45}
  #fmtBox .bts{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
  #fmtBox .bts button{border-radius:10px;padding:9px 14px;cursor:pointer;border:1px solid var(--line,#1b2a52);background:transparent;color:var(--txt,#e6ebf7)}
  #fmtBox .bts .ok{background:linear-gradient(180deg,#f2c862,#c99528);color:#1a1205;border:0;font-weight:700}
  #fmtBox .so-papel{display:block}#fmtBox.tela .so-papel{display:none}#fmtBox .so-tela{display:none}#fmtBox.tela .so-tela{display:block}`;
  document.head.appendChild(css);

  const box = document.createElement('div');
  box.id = 'fmtBox';
  box.innerHTML = `<div class="box"><h3>📐 Formato da página</h3>
    <div class="rot">Tipo</div>
    <div class="ops" id="fmtTipo"><button class="op" data-v="papel">📄 Papel<small>para imprimir</small></button><button class="op" data-v="tela">🖥️ Tela<small>para apresentar</small></button></div>
    <div class="so-papel">
      <div class="rot">Tamanho</div>
      <div class="ops" id="fmtTam">${Object.keys(PAPEIS).map(t => `<button class="op" data-v="${t}">${t}<small>${PAPEIS[t][0]}×${PAPEIS[t][1]}</small></button>`).join('')}</div>
      <div class="rot">Orientação</div>
      <div class="ops" id="fmtOri"><button class="op ori" data-v="r"><i style="width:12px;height:17px"></i>Retrato</button><button class="op ori" data-v="p"><i style="width:17px;height:12px"></i>Paisagem</button></div>
    </div>
    <div class="so-tela"><div class="rot">Proporção</div><select id="fmtTela"></select></div>
    <div class="nota" id="fmtNota"></div>
    <div class="bts"><button id="fmtCancelar">Cancelar</button><button class="ok" id="fmtOk">Aplicar</button></div></div>`;
  document.body.appendChild(box);
  const $f = s => box.querySelector(s);
  for (const k of TELAS.concat('custom')) if (FORMATS[k]) $f('#fmtTela').insertAdjacentHTML('beforeend', `<option value="${k}">${FORMATS[k].n}</option>`);

  let esc = { tipo: 'papel', tam: 'A4', ori: 'r', tela: 'w16' };
  const marcar = () => {
    box.classList.toggle('tela', esc.tipo === 'tela');
    box.querySelectorAll('#fmtTipo .op').forEach(b => b.classList.toggle('on', b.dataset.v === esc.tipo));
    box.querySelectorAll('#fmtTam .op').forEach(b => b.classList.toggle('on', b.dataset.v === esc.tam));
    box.querySelectorAll('#fmtOri .op').forEach(b => b.classList.toggle('on', b.dataset.v === esc.ori));
    $f('#fmtTela').value = esc.tela;
    const [pw, ph] = PAPEIS[esc.tam];
    $f('#fmtNota').textContent = esc.tipo === 'papel'
      ? `${esc.tam} ${esc.ori === 'r' ? 'retrato' : 'paisagem'}: ${esc.ori === 'r' ? pw : ph} × ${esc.ori === 'r' ? ph : pw} mm. O PDF, o PowerPoint e a impressão saem nesse tamanho. Os objetos dos slides são reposicionados na nova proporção; confira os slides depois de trocar.`
      : 'Formato de tela, para apresentar no projetor ou na TV.';
  };
  box.addEventListener('click', ev => {
    const b = ev.target.closest('.op'); if (!b) return;
    const grupo = b.parentElement.id;
    if (grupo === 'fmtTipo') esc.tipo = b.dataset.v; else if (grupo === 'fmtTam') esc.tam = b.dataset.v; else if (grupo === 'fmtOri') esc.ori = b.dataset.v;
    marcar();
  });
  $f('#fmtTela').onchange = () => { esc.tela = $f('#fmtTela').value; };
  const fechar = () => { box.style.display = 'none'; };
  $f('#fmtCancelar').onclick = fechar;
  box.addEventListener('mousedown', ev => { if (ev.target === box) fechar(); });
  $f('#fmtOk').onclick = () => {
    fechar();
    if (esc.tipo === 'tela') return aplicarFormato(esc.tela);
    aplicarFormato(chave(esc.tam, esc.ori === 'p'));
  };

  function abrir() {
    const f = FORMATS[DOC.format] || {};
    if (f.paper) { const [W, H] = dims(); esc = { tipo: 'papel', tam: f.pn, ori: W > H ? 'p' : 'r', tela: 'w16' }; }
    else esc = { tipo: 'tela', tam: 'A4', ori: 'r', tela: FORMATS[DOC.format] ? DOC.format : 'w16' };
    marcar(); box.style.display = 'flex';
  }
  window.abrirFormatoPagina = abrir;

  // Botão com o formato atual, logo abaixo do nome da apresentação
  const chip = document.createElement('button');
  chip.id = 'fmtChip'; chip.title = 'Formato da página: papel (A0 a A5, retrato ou paisagem) ou tela';
  chip.onclick = abrir;
  const rotulo = document.getElementById('fileLabel');
  if (rotulo) {
    const linha = document.createElement('div'); linha.style.cssText = 'display:flex;align-items:center;gap:2px;min-width:0';
    rotulo.parentNode.insertBefore(linha, rotulo); linha.appendChild(rotulo); linha.appendChild(chip);
  }
  function atualizarChip() {
    if (typeof DOC === 'undefined' || !DOC) return;
    const f = FORMATS[DOC.format];
    if (!f) { chip.textContent = '📐 Formato'; return; }
    if (f.paper) { const [W, H] = dims(); chip.textContent = `📐 ${f.pn} · ${W > H ? 'Paisagem' : 'Retrato'}`; }
    else chip.textContent = '📐 ' + (DOC.format === 'custom' ? 'Personalizado' : f.n.split(' · ')[0]);
  }
  const orig = afterLoad;
  afterLoad = function () { const r = orig.apply(this, arguments); atualizarChip(); return r; };
  setInterval(atualizarChip, 1500);
  atualizarChip();
})();
