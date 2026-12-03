/* CTA HUB · aba "🏢 Empreendimento" dos projetos de implantação novos (MELICIDADE…).
   Tudo o que no UACE era fixo do prédio passa a ser editável aqui:
   - dados do empreendimento e a IMAGEM do prédio (fachada/corte), que aparece no Painel Req. Normativos;
   - PAVIMENTOS (usados no Painel Normativo, Dashboard por Pavimento, Controle e Lista Consolidada, Spare Parts);
   - LISTA DE ATIVOS: adicionar ativo e importar planilha (CSV do Excel). */
(function () {
  'use strict';
  if (!S.emp || typeof S.emp !== 'object') S.emp = { nome: '', cliente: '', local: '', img: '' };
  if (!Array.isArray(S.pav)) S.pav = [];
  window.__ctaEmp = S.emp;
  const esc2 = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const salvar = () => { window.__ctaEmp = S.emp; save(); };
  const codigoDe = nome => String(nome || '').toUpperCase().replace(/PAVIMENTO/g, 'ANDAR').replace(/TÉRREO/g, 'TERREO').trim();

  // ---------- estilos ----------
  const css = document.createElement('style');
  css.textContent = `
  #v12 .emp{display:grid;grid-template-columns:minmax(280px,1fr) minmax(320px,1.2fr);gap:14px;align-items:start}
  @media(max-width:900px){#v12 .emp{grid-template-columns:1fr}}
  #v12 .ec{background:var(--cd,#fff);border:1px solid var(--bd,#b9c6ec);border-radius:10px;padding:14px}
  #v12 .ec h3{margin:0 0 10px;font-size:13px;letter-spacing:.5px;color:#283890;text-transform:uppercase;border-bottom:3px solid #ffce07;padding-bottom:6px}
  #v12 label.cp{display:block;font-size:11px;color:#5c6584;margin:8px 0 3px}
  #v12 input[type=text],#v12 input[type=number]{width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid var(--bd,#b9c6ec);border-radius:6px;font:inherit}
  #v12 .img{border:2px dashed #9fb0e0;border-radius:10px;min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;color:#5c6584;background:#f4f6fc;cursor:pointer;padding:12px}
  #v12 .img.tem{border-style:solid;cursor:default;padding:0;background:#0b1630;overflow:hidden}
  #v12 .img img{max-width:100%;max-height:420px;display:block}
  #v12 .img b{color:#283890;font-size:15px}
  #v12 .img:not(.tem){background:radial-gradient(ellipse at center,#16336e 0%,#0b1630 72%);color:#c9d6f5;border-color:#6f86c8}
  #v12 .img:not(.tem) b{color:#ffce07}
  #v12 .lin{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  #v12 button{border:0;border-radius:6px;padding:7px 12px;background:#283890;color:#fff;cursor:pointer;font:inherit;font-weight:600}
  #v12 button.sec{background:#eef2fc;color:#283890;border:1px solid var(--bd,#b9c6ec)}
  #v12 button.am{background:#ffce07;color:#283890}
  #v12 table{width:100%;border-collapse:collapse;font-size:12.5px}
  #v12 th{background:#283890;color:#fff;padding:6px;text-align:left;font-weight:600}
  #v12 td{border-bottom:1px solid #e3e8f6;padding:4px}
  #v12 td input{width:100%;box-sizing:border-box;padding:5px 7px;border:1px solid #d5ddf3;border-radius:5px;font:inherit}
  #v12 td.ac{white-space:nowrap;width:1%}
  #v12 td.ac button{padding:4px 7px;background:#eef2fc;color:#283890;border:1px solid #d5ddf3}
  #v12 .ger{display:flex;flex-wrap:wrap;gap:8px;align-items:end;background:#f4f6fc;border:1px solid #e3e8f6;border-radius:8px;padding:8px;margin-bottom:10px}
  #v12 .ger label{font-size:11px;color:#5c6584;display:flex;flex-direction:column;gap:2px}
  #v12 .ger input[type=number]{width:70px}
  #v12 .nota{font-size:11.5px;color:#5c6584;margin:8px 0 0}
  #v12 .ok{color:#2e9e5b;font-weight:600}
  #ctaEmpModal{position:fixed;inset:0;z-index:999;background:rgba(14,17,36,.72);display:flex;align-items:center;justify-content:center}
  #ctaEmpModal .bx{background:#fff;border-radius:12px;padding:22px;width:min(440px,92vw);text-align:center;border-top:6px solid #ffce07}
  #ctaEmpModal h3{margin:0 0 6px;color:#283890} #ctaEmpModal p{color:#5c6584;font-size:13px;margin:0 0 14px}
  #ctaEmpModal button{border:0;border-radius:6px;padding:9px 14px;margin:0 4px;cursor:pointer;font-weight:700}
  #ctaEmpModal .p{background:#283890;color:#fff} #ctaEmpModal .s{background:#eef2fc;color:#283890}`;
  document.head.appendChild(css);

  const arquivoImg = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  const arquivoCsv = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,text/csv', hidden: true });
  document.body.append(arquivoImg, arquivoCsv);

  // ---------- imagem do empreendimento (reduzida para caber no projeto) ----------
  function lerImagem(f) {
    return new Promise((ok, erro) => {
      const fr = new FileReader();
      fr.onload = () => { const im = new Image(); im.onload = () => {
        const k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .86));
      }; im.onerror = () => erro(new Error('Imagem inválida')); im.src = fr.result; };
      fr.onerror = () => erro(fr.error); fr.readAsDataURL(f);
    });
  }
  arquivoImg.onchange = async () => {
    const f = arquivoImg.files[0]; arquivoImg.value = ''; if (!f) return;
    try { S.emp.img = await lerImagem(f); salvar(); desenhar(); const m = document.getElementById('ctaEmpModal'); if (m) m.remove(); }
    catch (e) { alert('Não consegui abrir essa imagem: ' + e.message); }
  };

  // ---------- importação da Lista de Ativos (CSV do Excel: ; ou ,) ----------
  const COLS = [['p', 'PAVIMENTO'], ['l', 'LOCALIZAÇÃO'], ['t', 'CÓDIGO (TAG)'], ['d', 'DESCRIÇÃO'], ['s', 'Nº SERIAL'], ['te', 'TIPO DE EQUIPAMENTO'],
    ['f', 'FUNÇÃO SECUNDÁRIA'], ['c', 'EMPRESA'], ['st', 'STATUS (IMPRESSÃO DE TAG)'], ['v', 'VERIFICAÇÃO'], ['r', 'RELATÓRIO VINCULADO'], ['o', 'OBSERVAÇÕES'], ['a', 'APONTAMENTOS']];
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  function lerCsv(txt) {
    txt = txt.replace(/^﻿/, '');
    const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const linhas = []; let lin = [], campo = '', aspas = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (aspas) { if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += ch; }
      else if (ch === '"') aspas = true;
      else if (ch === sep) { lin.push(campo); campo = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; lin.push(campo); campo = ''; if (lin.some(x => x.trim())) linhas.push(lin); lin = []; }
      else campo += ch;
    }
    lin.push(campo); if (lin.some(x => x.trim())) linhas.push(lin);
    return linhas;
  }
  arquivoCsv.onchange = async () => {
    const f = arquivoCsv.files[0]; arquivoCsv.value = ''; if (!f) return;
    const linhas = lerCsv(await f.text());
    if (linhas.length < 2) { alert('A planilha está vazia.'); return; }
    const cab = linhas[0].map(norm);
    const idx = COLS.map(([k, n]) => [k, cab.findIndex(h => h && (h === norm(n) || h.startsWith(norm(n).slice(0, 8))))]);
    if (idx.find(x => x[0] === 'p')[1] < 0 || idx.find(x => x[0] === 'd')[1] < 0 && idx.find(x => x[0] === 't')[1] < 0) {
      alert('Não encontrei as colunas PAVIMENTO e DESCRIÇÃO (ou CÓDIGO (TAG)). Use o modelo de planilha desta aba.'); return; }
    const novos = linhas.slice(1).map(l => { const r = {}; idx.forEach(([k, i]) => { r[k] = i >= 0 ? String(l[i] || '').trim() : ''; });
      if (!['', 'Aprov.', 'Reprov.', 'Aprov. com Pendência'].includes(r.v)) r.v = /reprov/i.test(r.v) ? 'Reprov.' : /pend/i.test(r.v) ? 'Aprov. com Pendência' : /aprov/i.test(r.v) ? 'Aprov.' : '';
      return r; }).filter(r => r.p || r.d || r.t);
    if (!novos.length) { alert('Nenhum ativo encontrado na planilha.'); return; }
    const substituir = S.at.length && confirm(`Encontrei ${novos.length} ativos.\n\nOK = substituir a lista atual (${S.at.length} ativos)\nCancelar = acrescentar à lista atual`);
    S.at = substituir ? novos : S.at.concat(novos);
    // cria os pavimentos que ainda não existem
    const cods = new Set(S.pav.map(p => p[0]));
    [...new Set(novos.map(r => r.p).filter(Boolean))].forEach(p => { if (!cods.has(p)) { S.pav.push([p, p.charAt(0) + p.slice(1).toLowerCase(), '']); cods.add(p); } });
    salvar(); desenhar(); alert(`${novos.length} ativos importados.`);
  };
  function baixarModelo() {
    const csv = '﻿' + COLS.map(c => c[1]).join(';') + '\n' + ['COBERTURA', 'Casa de máquinas', 'MCHIL-0001', 'CHILLER 250TR N1', '', 'Chiller', 'HVAC', 'Arpol', '', '', '', '', ''].join(';') + '\n';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'modelo_lista_de_ativos.csv'; a.click();
  }

  // ---------- pavimentos ----------
  function gerarPavimentos() {
    const sub = +document.getElementById('gSub').value || 0, and = +document.getElementById('gAnd').value || 0;
    const ter = document.getElementById('gTer').checked, cob = document.getElementById('gCob').checked;
    if (S.pav.length && !confirm('Substituir os pavimentos atuais pela lista gerada?')) return;
    const L = [];
    if (cob) L.push(['COBERTURA', 'Cobertura', '']);
    for (let i = and; i >= 1; i--) L.push([`${i}º ANDAR`, `${i}º Pavimento`, '']);
    if (ter) L.push(['TERREO', 'Térreo', '']);
    for (let i = 1; i <= sub; i++) L.push([`${i}º SUBSOLO`, `${i}º Subsolo`, '']);
    S.pav.splice(0, S.pav.length, ...L); salvar(); desenhar();
  }

  // ---------- tela ----------
  function desenhar() {
    const host = document.getElementById('emp'); if (!host) return;
    const e = S.emp;
    host.innerHTML = `<div class="emp">
      <div>
        <div class="ec"><h3>Dados do empreendimento</h3>
          <label class="cp">Nome do empreendimento</label><input type="text" data-emp="nome" value="${esc2(e.nome)}" placeholder="Ex.: Hospital ...">
          <label class="cp">Cliente</label><input type="text" data-emp="cliente" value="${esc2(e.cliente)}" placeholder="Ex.: nome do cliente">
          <label class="cp">Endereço / local</label><input type="text" data-emp="local" value="${esc2(e.local)}" placeholder="Cidade, endereço">
        </div>
        <div class="ec" style="margin-top:14px"><h3>Imagem do empreendimento</h3>
          <div class="img${e.img ? ' tem' : ''}" id="empImgBox">${e.img ? `<img src="${e.img}" alt="Empreendimento">` : `${window.__ctaPend ? `<img src="${window.__ctaPend}" alt="CTA" style="width:170px;max-height:none;border-radius:20px;box-shadow:0 0 18px rgba(60,140,255,.35)">` : ''}<b>📷 Imagem do empreendimento pendente</b><span>Clique para enviar: fachada, corte do prédio ou foto aérea.<br>Ela aparece no Painel Req. Normativos.</span>`}</div>
          <div class="lin">${e.img ? '<button class="sec" id="empTroca">Trocar imagem</button><button class="sec" id="empTira">Remover</button>' : '<button class="am" id="empTroca">📷 Escolher imagem</button>'}</div>
        </div>
      </div>
      <div>
        <div class="ec"><h3>Pavimentos (de cima para baixo)</h3>
          <div class="ger"><label>Subsolos<input type="number" id="gSub" min="0" max="20" value="0"></label><label>Andares<input type="number" id="gAnd" min="0" max="120" value="0"></label>
            <label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" id="gTer" checked> Térreo</label><label style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" id="gCob" checked> Cobertura</label>
            <button class="sec" id="gGerar">Gerar lista</button></div>
          ${S.pav.length ? `<table><tr><th>Nome no painel</th><th>Código na Lista de Ativos</th><th>Observação</th><th></th></tr>${S.pav.map((p, i) => `<tr>
            <td><input data-pv="${i}" data-pc="1" value="${esc2(p[1])}"></td><td><input data-pv="${i}" data-pc="0" value="${esc2(p[0])}"></td><td><input data-pv="${i}" data-pc="2" value="${esc2(p[2])}"></td>
            <td class="ac"><button data-pmv="${i}" data-d="-1" title="Subir">▲</button> <button data-pmv="${i}" data-d="1" title="Descer">▼</button> <button data-pdel="${i}" title="Remover">✕</button></td></tr>`).join('')}</table>`
            : '<p class="nota">Nenhum pavimento cadastrado. Gere a lista acima ou adicione um a um.</p>'}
          <div class="lin"><button class="sec" id="pAdd">+ Adicionar pavimento</button></div>
          <p class="nota">O <b>código</b> precisa ser igual à coluna PAVIMENTO da Lista de Ativos, para os painéis cruzarem os dados.</p>
        </div>
        <div class="ec" style="margin-top:14px"><h3>Lista de Ativos</h3>
          <p class="nota" style="margin-top:0"><span class="ok">${S.at.length}</span> ativo(s) cadastrado(s).</p>
          <div class="lin"><button class="am" id="aImp">⬆ Importar planilha (CSV)</button><button class="sec" id="aMod">Baixar modelo da planilha</button><button class="sec" id="aAdd">+ Adicionar ativo</button></div>
          <p class="nota">No Excel: <i>Arquivo → Salvar como → CSV UTF-8</i>. As colunas seguem a aba Lista de Ativos; os pavimentos novos são criados sozinhos.</p>
        </div>
      </div></div>`;
  }

  document.addEventListener('input', ev => {
    const t = ev.target;
    if (t.dataset.emp) { S.emp[t.dataset.emp] = t.value; salvar(); return; }
    if (t.dataset.pv != null) {
      const p = S.pav[+t.dataset.pv]; if (!p) return; const c = +t.dataset.pc;
      if (c === 1) {
        const antigo = p[1]; p[1] = t.value;
        // o código acompanha o nome enquanto não for editado à mão
        if (!p[0] || p[0] === codigoDe(antigo)) { p[0] = codigoDe(t.value); const cod = document.querySelector(`#v12 [data-pv="${t.dataset.pv}"][data-pc="0"]`); if (cod) cod.value = p[0]; }
      } else p[c] = t.value;
      salvar();
    }
  });
  document.addEventListener('click', ev => {
    const t = ev.target.closest ? ev.target.closest('button,#empImgBox') : ev.target; if (!t) return;
    if (t.dataset && t.dataset.v === '12') { desenhar(); return; }
    if (!t.closest('#v12') && !t.closest('#ctaEmpModal')) return;
    if (t.id === 'empTroca' || (t.id === 'empImgBox' && !S.emp.img) || t.id === 'ctaEmpEnviar') arquivoImg.click();
    else if (t.id === 'empTira') { if (confirm('Remover a imagem do empreendimento?')) { S.emp.img = ''; salvar(); desenhar(); } }
    else if (t.id === 'gGerar') gerarPavimentos();
    else if (t.id === 'pAdd') { S.pav.push(['', '', '']); salvar(); desenhar(); const ins = document.querySelectorAll('#v12 [data-pc="1"]'); if (ins.length) ins[ins.length - 1].focus(); }
    else if (t.dataset.pdel != null) { S.pav.splice(+t.dataset.pdel, 1); salvar(); desenhar(); }
    else if (t.dataset.pmv != null) { const i = +t.dataset.pmv, j = i + (+t.dataset.d); if (j < 0 || j >= S.pav.length) return; const x = S.pav[i]; S.pav[i] = S.pav[j]; S.pav[j] = x; salvar(); desenhar(); }
    else if (t.id === 'aImp') arquivoCsv.click();
    else if (t.id === 'aMod') baixarModelo();
    else if (t.id === 'aAdd') {
      S.at.push({ p: (S.pav[0] || [''])[0], l: '', t: '', d: 'Novo ativo', s: '', te: '', f: '', c: '', st: '', v: '', r: '', o: '', a: '' });
      salvar(); document.querySelector('nav button[data-v="5"]').click();
      setTimeout(() => { const d = [...document.querySelectorAll('#al5 details.pv')].pop(); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'end' }); } }, 120);
    }
    else if (t.id === 'ctaEmpDepois') document.getElementById('ctaEmpModal').remove();
  });

  // Botão "+ Adicionar ativo" também na própria aba Lista de Ativos
  const tb5 = document.querySelector('#v5 .tb5');
  if (tb5) { const b = document.createElement('button'); b.textContent = '+ Adicionar ativo'; b.style.marginLeft = '6px';
    b.onclick = () => { S.at.push({ p: (S.pav[0] || [''])[0], l: '', t: '', d: 'Novo ativo', s: '', te: '', f: '', c: '', st: '', v: '', r: '', o: '', a: '' }); save(); atab();
      const d = [...document.querySelectorAll('#al5 details.pv')].pop(); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'end' }); } };
    tb5.insertBefore(b, tb5.children[1] || null); }

  // Quadro "imagem pendente" do Painel Req. Normativos (fica dentro do shadow DOM) leva à aba Empreendimento
  document.addEventListener('click', ev => {
    const pend = ev.composedPath && ev.composedPath().some(el => el.classList && el.classList.contains('pend') && el.classList.contains('empimg'));
    if (pend) { const b = document.querySelector('nav button[data-v="12"]'); if (b) b.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  desenhar();
  // Pedido da imagem do empreendimento ao abrir um projeto que ainda não tem
  if (!S.emp.img) {
    const m = document.createElement('div'); m.id = 'ctaEmpModal';
    m.innerHTML = `<div class="bx">${window.__ctaPend ? `<img src="${window.__ctaPend}" alt="CTA" style="width:130px;display:block;margin:0 auto 10px;border-radius:20px;box-shadow:0 0 18px rgba(60,140,255,.35)">` : ''}<h3>🏢 Imagem do empreendimento</h3><p>Para montar este projeto, envie uma imagem do empreendimento (fachada, corte do prédio ou foto aérea) e depois cadastre os pavimentos na aba <b>🏢 Empreendimento</b>.</p>
      <button class="p" id="ctaEmpEnviar">📷 Enviar imagem</button><button class="s" id="ctaEmpDepois">Agora não</button></div>`;
    setTimeout(() => document.body.appendChild(m), 600);
  }
})();
