/* CTA SCREEN · Mês e ano do Relatório Mensal.
   Botão "📅 Mês/Ano" na barra de cima (só no Relatório Mensal): escolhe o mês e o ano e a apresentação inteira
   é atualizada — capa (mês, ano, "RELATÓRIO · MM/AAAA"), cabeçalhos ("RELATÓRIO MENSAL · MÊS ANO"),
   menções ao mês nos textos e o nome do arquivo. Dá para desfazer (Ctrl+Z). */
(function () {
  'use strict';
  const NOMES = MESES; // JANEIRO … DEZEMBRO
  const cap = s => s.charAt(0) + s.slice(1).toLowerCase();

  // Período atual da apresentação: guardado no DOC, ou lido da capa, ou o mês corrente
  function periodoAtual() {
    if (DOC.periodo && NOMES[DOC.periodo.m] && DOC.periodo.a) return DOC.periodo;
    for (const sl of DOC.slides) {
      const mes = sl.elements.find(e => e.name === 'Mês' && NOMES.includes(String(e.text || '').trim().toUpperCase()));
      const ano = sl.elements.find(e => e.name === 'Ano' && /^\d{4}$/.test(String(e.text || '').trim()));
      if (mes) return { m: NOMES.indexOf(String(mes.text).trim().toUpperCase()), a: ano ? String(ano.text).trim() : ANO };
    }
    const nm = String(DOC.name || '').toUpperCase();
    const achado = NOMES.findIndex(n => nm.includes(n));
    const ano = (nm.match(/\b(20\d\d)\b/) || [])[1];
    return { m: achado >= 0 ? achado : NOW.getMonth(), a: ano || ANO };
  }

  // Troca o mês/ano dentro de um texto, preservando maiúsculas/minúsculas
  function trocar(t, de, para) {
    if (!t) return t;
    const M0 = NOMES[de.m], M1 = NOMES[para.m], mm0 = String(de.m + 1).padStart(2, '0'), mm1 = String(para.m + 1).padStart(2, '0');
    let s = String(t);
    s = s.split(`${mm0}/${de.a}`).join(`${mm1}/${para.a}`);
    const formas = [[M0, M1], [cap(M0), cap(M1)], [M0.toLowerCase(), M1.toLowerCase()]];
    for (const [a, b] of formas) {
      // "DEZEMBRO 2026" / "Dezembro de 2026"
      s = s.replace(new RegExp(`(^|[^\\p{L}])${a}(\\s+(?:de\\s+|/\\s*)?)${de.a}\\b`, 'gu'), `$1${b}$2${para.a}`);
      s = s.replace(new RegExp(`(^|[^\\p{L}])${a}(?![\\p{L}])`, 'gu'), `$1${b}`);
    }
    return s;
  }

  function aplicar(para) {
    const de = periodoAtual();
    if (de.m === para.m && String(de.a) === String(para.a)) { toast('A apresentação já está nesse mês.'); return; }
    let n = 0;
    const troca = (obj, chave) => { const v = obj[chave]; if (typeof v !== 'string') return; const nv = trocar(v, de, para); if (nv !== v) { obj[chave] = nv; n++; } };
    for (const sl of DOC.slides) {
      for (const e of sl.elements) {
        if (e.name === 'Ano' && String(e.text || '').trim() === String(de.a)) { e.text = String(para.a); if (e.runs) e.runs = null; n++; continue; }
        troca(e, 'text');
        if (Array.isArray(e.runs)) e.runs.forEach(r => troca(r, 't'));
        if (Array.isArray(e.paras)) e.paras.forEach(p => (p.r || []).forEach(r => troca(r, 't')));
      }
      troca(sl, 'notes');
    }
    troca(DOC, 'name');
    DOC.periodo = { m: para.m, a: String(para.a) };
    if (typeof $ === 'function' && $('#docName')) $('#docName').value = DOC.name || '';
    if (typeof commit === 'function') commit();
    if (typeof buildThumbs === 'function') buildThumbs();
    if (typeof buildAllPanes === 'function') buildAllPanes();
    redraw(true);
    toast(`Apresentação atualizada para ${cap(NOMES[para.m])} de ${para.a}.`);
  }

  // ---------- interface ----------
  const css = document.createElement('style');
  css.textContent = `
  #bMesAno{display:none}
  #bMesAno.on{display:flex}
  #mesAno{position:fixed;inset:0;z-index:9999;background:rgba(2,6,16,.72);display:none;align-items:center;justify-content:center}
  #mesAno .box{width:min(360px,92vw);background:var(--panel,#0a1329);border:1px solid var(--line,#1b2a52);border-radius:16px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  #mesAno h3{margin:0 0 4px;font-size:16px;letter-spacing:.08em;color:var(--gold2,#f6d58a)}
  #mesAno p{margin:0 0 14px;color:var(--mut,#8291b6);font-size:12px}
  #mesAno .linha{display:flex;gap:8px;margin-bottom:14px}
  #mesAno select,#mesAno input{flex:1;min-width:0;background:var(--panel2,#0f1b38);border:1px solid var(--line,#1b2a52);border-radius:10px;padding:10px;font-size:14px;color:var(--txt,#e6ebf7)}
  #mesAno input{flex:0 0 96px}
  #mesAno .bts{display:flex;gap:8px;justify-content:flex-end}
  #mesAno button{border-radius:10px;padding:9px 14px;cursor:pointer;border:1px solid var(--line,#1b2a52);background:transparent;color:var(--txt,#e6ebf7)}
  #mesAno button.ok{background:linear-gradient(180deg,#f2c862,#c99528);color:#1a1205;border:0;font-weight:700}`;
  document.head.appendChild(css);

  const modal = document.createElement('div');
  modal.id = 'mesAno';
  modal.innerHTML = `<div class="box"><h3>📅 Mês e ano do relatório</h3>
    <p>Atualiza a capa, os cabeçalhos e as menções ao mês em todos os slides.</p>
    <div class="linha"><select id="maMes">${NOMES.map((n, i) => `<option value="${i}">${cap(n)}</option>`).join('')}</select>
    <input id="maAno" type="number" min="2000" max="2100" step="1"></div>
    <div class="bts"><button id="maCancelar">Cancelar</button><button class="ok" id="maOk">Atualizar</button></div></div>`;
  document.body.appendChild(modal);

  const botao = document.createElement('button');
  botao.className = 'tbtn'; botao.id = 'bMesAno'; botao.title = 'Mudar o mês e o ano do relatório';
  botao.innerHTML = '<span class="ic">📅</span>Mês/Ano';
  const primeiraBarra = document.querySelector('#top .tb');
  if (primeiraBarra) primeiraBarra.insertBefore(botao, primeiraBarra.firstChild);

  const abrir = () => {
    const p = periodoAtual();
    document.getElementById('maMes').value = String(p.m);
    document.getElementById('maAno').value = String(p.a);
    modal.style.display = 'flex';
  };
  const fechar = () => { modal.style.display = 'none'; };
  botao.onclick = abrir;
  document.getElementById('maCancelar').onclick = fechar;
  modal.addEventListener('mousedown', ev => { if (ev.target === modal) fechar(); });
  document.getElementById('maOk').onclick = () => {
    const m = Number(document.getElementById('maMes').value), a = String(document.getElementById('maAno').value || '').trim();
    if (!/^\d{4}$/.test(a)) { toast('Informe o ano com 4 dígitos.'); return; }
    fechar(); aplicar({ m, a });
  };

  // Mostra o botão só no Relatório Mensal
  const atualizarBotao = () => { const b = document.getElementById('bMesAno'); if (b) b.classList.toggle('on', typeof DOC !== 'undefined' && !!DOC && DOC.mode === 'men'); };
  const orig = afterLoad;
  afterLoad = function () { const r = orig.apply(this, arguments); atualizarBotao(); return r; };
  setInterval(atualizarBotao, 1500);
  atualizarBotao();
})();
