/* CTA HUB · correções das abas do projeto de implantação.
   - Cronograma: as FASES vêm do próprio projeto (as 4 do modelo + as que o projeto já usa) e dá para criar uma nova;
   - Premissas (projetos do CTA): abre direto (o acesso já é controlado pelo login do CTA), com D0, datas e
     botões para adicionar/remover linhas e títulos;
   - Spare Parts (projetos do CTA): cadastro dos itens (adicionar, editar e remover). */
(function () {
  'use strict';
  var UACE = !!window.__ctaUace;
  var esc3 = function (v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // ================= FASES do cronograma =================
  var FA_BASE = FA.slice();
  function atualizarFases() {
    var extra = {};
    (S.fases || []).concat(S.rows.map(function (r) { return r.f; })).forEach(function (f) { if (f && FA_BASE.indexOf(f) < 0) extra[f] = 1; });
    var todas = FA_BASE.concat(Object.keys(extra).sort(function (a, b) { return a.localeCompare(b, 'pt-BR', { numeric: true }); }));
    FA.length = 0; Array.prototype.push.apply(FA, todas);
  }
  atualizarFases();
  var tableOrig = table;
  table = function () { atualizarFases(); return tableOrig.apply(this, arguments); };
  var selOrig = sel;
  sel = function (i, k, a) {
    var h = selOrig.apply(this, arguments);
    return k === 'f' ? h.replace('</select>', '<option value="__nova__">➕ Nova fase…</option></select>') : h;
  };
  function novaFase(alvo) {
    var nome = (prompt('Nome da nova fase (ex.: "05 Operação assistida"):') || '').replace(/\s+/g, ' ').trim();
    var i = +alvo.dataset.i;
    if (!nome) { alvo.value = S.rows[i] ? S.rows[i].f : FA[0]; return; }
    S.fases = (S.fases || []).filter(function (f) { return f !== nome; }).concat([nome]);
    if (S.rows[i]) S.rows[i].f = nome;
    atualizarFases(); save(); table();
  }
  ['input', 'change'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var t = e.target;
      if (t && t.tagName === 'SELECT' && t.dataset.k === 'f' && t.value === '__nova__') {
        e.stopImmediatePropagation(); e.preventDefault();
        if (ev === 'change') novaFase(t);
      }
    }, true);
  });
  window.__ctaAposSinc = function () { atualizarFases(); };

  // ================= BUSCA nas abas Lista de Ativos, Controle Consolidado e Lista Consolidada =================
  (function () {
    var css = document.createElement('style');
    css.textContent = '.ctaBusca{position:sticky;top:0;z-index:20;display:flex;justify-content:flex-end;gap:6px;align-items:center;margin:0 0 8px;padding:6px 0;background:var(--bg,#e8eefb)}' +
      '.ctaBusca .cx{display:flex;align-items:center;gap:6px;background:#fff;border:2px solid #283890;border-radius:22px;padding:4px 6px 4px 12px;min-width:min(420px,100%)}' +
      '.ctaBusca input{border:0;outline:none;flex:1;font-size:14px;min-width:0;background:transparent}' +
      '.ctaBusca .n{font-size:12px;color:#5a6690;white-space:nowrap}.ctaBusca button{padding:3px 9px;border-radius:14px}' +
      '.ctaHit{outline:3px solid #ffce07 !important;outline-offset:-2px;background:rgba(255,206,7,.22) !important}.ctaHitOn{outline:3px solid #f7941d !important;background:rgba(247,148,29,.32) !important}';
    document.head.appendChild(css);
    var ABAS = { v5: 'Lista de Ativos', v9: 'Controle Consolidado', v10: 'Lista Consolidada' };
    var estado = {};
    var norm = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' '); };
    function textoDe(el) {
      var t = el.textContent || '';
      el.querySelectorAll('input,textarea,select').forEach(function (i) { t += ' ' + (i.tagName === 'SELECT' ? (i.options[i.selectedIndex] || {}).text || '' : i.value); });
      return norm(t);
    }
    function limpar(sec) { sec.querySelectorAll('.ctaHit,.ctaHitOn').forEach(function (e) { e.classList.remove('ctaHit', 'ctaHitOn'); }); }
    function buscar(v, ir) {
      var sec = document.getElementById(v), bar = sec && sec.querySelector('.ctaBusca'); if (!bar) return;
      var q = norm(bar.querySelector('input').value).trim(), n = bar.querySelector('.n');
      limpar(sec);
      if (!q) { estado[v] = { hits: [], i: -1 }; n.textContent = ''; return; }
      var termos = q.split(' ');
      var cand = [].slice.call(sec.querySelectorAll('tbody tr, table tr, summary, h2, h3')).filter(function (el) { return !el.closest('.ctaBusca') && !el.querySelector('tr'); });
      var hits = cand.filter(function (el) { var t = textoDe(el); return termos.every(function (w) { return t.indexOf(w) >= 0; }); });
      // prefere linhas a títulos quando as duas coisas batem
      var linhas = hits.filter(function (el) { return el.tagName === 'TR'; });
      if (linhas.length) hits = linhas;
      hits.forEach(function (el) { el.classList.add('ctaHit'); var d = el.closest('details'); if (d && !d.open) d.open = true; });
      estado[v] = { hits: hits, i: -1 };
      n.textContent = hits.length ? hits.length + ' resultado(s)' : 'Nada encontrado';
      if (hits.length && ir !== false) mover(v, 1);
    }
    function mover(v, passo) {
      var e = estado[v]; if (!e || !e.hits.length) return;
      if (e.hits[e.i]) e.hits[e.i].classList.remove('ctaHitOn');
      e.i = (e.i + passo + e.hits.length) % e.hits.length;
      var el = e.hits[e.i]; el.classList.add('ctaHitOn');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var n = document.querySelector('#' + v + ' .ctaBusca .n'); if (n) n.textContent = (e.i + 1) + ' de ' + e.hits.length;
    }
    function montar(v) {
      var sec = document.getElementById(v); if (!sec || sec.querySelector('.ctaBusca')) return;
      var bar = document.createElement('div'); bar.className = 'ctaBusca';
      bar.innerHTML = '<div class="cx"><span>🔎</span><input type="search" placeholder="Buscar em ' + ABAS[v] + ' (ex.: CAG, casa de bombas, BAGP-001, C1.42)"><span class="n"></span>' +
        '<button type="button" data-b="-1" title="Anterior">▲</button><button type="button" data-b="1" title="Próximo">▼</button></div>';
      sec.insertBefore(bar, sec.firstChild);
      var inp = bar.querySelector('input'), t = 0;
      inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { buscar(v); }, 350); });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var es = estado[v]; if (es && es.hits.length) mover(v, e.shiftKey ? -1 : 1); else buscar(v); } if (e.key === 'Escape') { inp.value = ''; buscar(v); } });
      bar.querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { mover(v, +b.dataset.b); }); });
    }
    Object.keys(ABAS).forEach(montar);
    // ao voltar para a aba (e depois de redesenhar), refaz a marcação sem pular a tela
    document.addEventListener('click', function (e) { var v = e.target.dataset && e.target.dataset.v; if (v && ABAS['v' + v]) setTimeout(function () { montar('v' + v); buscar('v' + v, false); }, 60); });
    var antes = window.__ctaAposSinc;
    window.__ctaAposSinc = function () { if (antes) antes(); Object.keys(ABAS).forEach(function (v) { if (document.querySelector('#' + v + '.on')) buscar(v, false); }); };
  })();

  // ================= LISTA DE ATIVOS: congelar colunas e arrastar a tabela para o lado =================
  (function () {
    var CH = 'cta-congelar-colunas', MAXC = 4; // Pavimento, Localização, Código (TAG), Descrição
    var ler = function () { try { return +localStorage.getItem(CH) || 0; } catch (e) { return 0; } };
    var gravar = function (n) { try { localStorage.setItem(CH, String(n)); } catch (e) {} };
    var css = document.createElement('style');
    css.textContent = '#al5 table.atb th .ctaPin{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin-left:5px;border-radius:4px;border:1px solid rgba(255,255,255,.7);background:transparent;color:#fff;font-size:10px;cursor:pointer;padding:0;vertical-align:middle;opacity:.85}' +
      '#al5 table.atb th .ctaPin.on{background:#ffce07;color:#14213d;border-color:#ffce07;opacity:1}' +
      '#al5 table.atb .ctaFz{position:sticky;z-index:3;background:#fff}#al5 table.atb th.ctaFz{z-index:4;background:#283890}' +
      '#al5 table.atb .ctaFzUlt{box-shadow:4px 0 6px -3px rgba(20,33,61,.45)}' +
      '#al5 .sc.ctaArrastando{cursor:grabbing !important;user-select:none}#al5 .sc{cursor:grab}#al5 .sc input,#al5 .sc textarea,#al5 .sc select{cursor:auto}';
    document.head.appendChild(css);
    function aplicar(tb) {
      var n = ler(), ths = tb.querySelectorAll('thead th');
      ths.forEach(function (th, i) {
        if (i >= MAXC) return;
        var b = th.querySelector('.ctaPin');
        if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'ctaPin'; b.dataset.col = i + 1; th.appendChild(b); }
        b.textContent = '📌'; b.classList.toggle('on', i < n);
        b.title = i < n ? 'Descongelar colunas' : 'Congelar até esta coluna (ela e as anteriores ficam fixas ao arrastar para o lado)';
      });
      var esq = 0, lefts = [];
      for (var i = 0; i < n && i < ths.length; i++) { lefts.push(esq); esq += ths[i].getBoundingClientRect().width; }
      tb.querySelectorAll('tr').forEach(function (tr) {
        [].forEach.call(tr.children, function (c, i) {
          var fz = i < n;
          c.classList.toggle('ctaFz', fz); c.classList.toggle('ctaFzUlt', fz && i === n - 1);
          c.style.left = fz ? lefts[i] + 'px' : '';
        });
      });
    }
    function aplicarTodas() { document.querySelectorAll('#al5 table.atb').forEach(aplicar); }
    var atabOrig = atab;
    atab = function () { var r = atabOrig.apply(this, arguments); try { aplicarTodas(); } catch (e) {} return r; };
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.ctaPin'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      var col = +b.dataset.col; gravar(ler() === col ? 0 : col); aplicarTodas();
    }, true);
    // ao abrir um pavimento, a tabela aparece: ajusta as larguras das colunas fixas
    document.addEventListener('toggle', function (e) { if (e.target.matches && e.target.matches('#al5 details') && e.target.open) e.target.querySelectorAll('table.atb').forEach(aplicar); }, true);
    window.addEventListener('resize', function () { aplicarTodas(); });

    // clicar, segurar e arrastar para o lado move a tabela (só começa a arrastar depois de 6 px de movimento)
    var drag = null;
    document.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      var sc = e.target.closest && e.target.closest('#al5 .sc'); if (!sc || e.target.closest('.ctaPin,select')) return;
      drag = { sc: sc, x: e.clientX, left: sc.scrollLeft, ativo: false };
    });
    document.addEventListener('mousemove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.ativo && Math.abs(dx) > 6) { drag.ativo = true; drag.sc.classList.add('ctaArrastando'); try { window.getSelection().removeAllRanges(); } catch (x) {} if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
      if (drag.ativo) { e.preventDefault(); drag.sc.scrollLeft = drag.left - dx; }
    });
    document.addEventListener('mouseup', function () {
      if (drag && drag.ativo) { drag.sc.classList.remove('ctaArrastando'); var sc = drag.sc; sc.dataset.arrastou = '1'; setTimeout(function () { delete sc.dataset.arrastou; }, 0); }
      drag = null;
    });
    // um arrasto não conta como clique (não abre/fecha nada)
    document.addEventListener('click', function (e) { var sc = e.target.closest && e.target.closest('#al5 .sc'); if (sc && sc.dataset.arrastou) { e.preventDefault(); e.stopPropagation(); } }, true);
    try { aplicarTodas(); } catch (e) {}
  })();

  if (UACE) return;

  // ================= PREMISSAS =================
  try { sessionStorage.setItem(SK, '1'); } catch (e) {}
  var premOrig = prem;
  prem = function () {
    var r = premOrig.apply(this, arguments);
    var v2 = document.getElementById('v2'); if (!v2 || !S.prem) return r;
    // esconde o que só servia ao arquivo original (senha e conexão própria com Supabase)
    v2.querySelectorAll('#pout, .np').forEach(function (el) { (el.closest('div[style*="text-align:right"]') || el).style.display = 'none'; });
    v2.querySelectorAll('p.note').forEach(function (p) { if (/meta de 90 dias/.test(p.textContent)) p.textContent = 'D0 = início da implantação neste empreendimento. Altera os marcos 30/60/90 dias, os períodos do Gantt e a classificação das atividades; as datas de cada atividade são editadas no Cronograma.'; });
    var tb = v2.querySelector('table'); if (!tb) return r;
    tb.querySelectorAll('tr').forEach(function (tr) {
      var c = tr.querySelector('[data-p]'); if (!c || tr.querySelector('.ctaPd')) return;
      var td = document.createElement('td'); td.className = 'ctaPd'; td.style.cssText = 'width:34px;text-align:center;background:transparent';
      td.innerHTML = '<button data-pdel="' + c.dataset.p + '" title="Remover linha" style="padding:2px 7px;background:var(--li);color:#c62828">✕</button>';
      tr.appendChild(td);
    });
    if (!v2.querySelector('#ctaPadd')) {
      var bar = document.createElement('div'); bar.id = 'ctaPadd'; bar.style.cssText = 'margin:10px 0;display:flex;gap:8px';
      bar.innerHTML = '<button data-padd="l">+ Nova linha</button><button data-padd="t" style="background:var(--li);color:var(--ib)">+ Novo título</button>';
      tb.closest('.sc') ? tb.closest('.sc').after(bar) : tb.after(bar);
    }
    return r;
  };
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-pdel],[data-padd]'); if (!t) return;
    if (t.dataset.pdel != null) {
      if (t.dataset.ok !== '1') { t.dataset.ok = '1'; t.textContent = 'Apagar?'; setTimeout(function () { t.dataset.ok = ''; t.textContent = '✕'; }, 3000); return; }
      S.prem.splice(+t.dataset.pdel, 1);
    } else if (t.dataset.padd === 't') S.prem.push({ b: 'NOVO TÍTULO', c: null, d: null });
    else S.prem.push({ b: 'Nova premissa', c: '', d: '' });
    save(); prem();
  });

  // ================= CONTROLE CONSOLIDADO: nomes das empresas editáveis =================
  var cssEn = document.createElement('style');
  cssEn.textContent = '.ccen{outline:none;cursor:text;border-bottom:1px dashed rgba(255,255,255,.6);padding:0 2px;min-width:14px;display:inline-block}.ccb .ccen{border-bottom-color:#9fb0e0}.ccen:focus{background:rgba(255,206,7,.35);border-bottom-style:solid}';
  document.head.appendChild(cssEn);
  // clicar no nome edita (não filtra a lista); Enter confirma
  ['click', 'mousedown'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { if (e.target.closest && e.target.closest('[data-cen]')) e.stopImmediatePropagation(); }, true);
  });
  document.addEventListener('keydown', function (e) { if (e.target.dataset && e.target.dataset.cen != null && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }, true);
  document.addEventListener('input', function (e) {
    var t = e.target; if (!t.dataset || t.dataset.cen == null) return;
    var k = t.dataset.cen, v = t.textContent.replace(/\s+/g, ' ').trim();
    S.empn = S.empn || {}; if (v) S.empn[k] = v; else delete S.empn[k];
    // muda junto em todos os lugares onde o nome aparece
    document.querySelectorAll('[data-cen]').forEach(function (o) { if (o !== t && o.dataset.cen === k) o.textContent = EN(k); });
    save();
  }, true);
  document.addEventListener('focusout', function (e) {
    if (e.target.dataset && e.target.dataset.cen != null) setTimeout(function () { if (!(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.cen != null)) { try { ccv(); } catch (x) {} } }, 0);
  });

  // ================= SPARE PARTS: cadastro dos itens =================
  var CAMPOS = [['i', 'Item', 50], ['di', 'Disciplina', 90], ['fa', 'Família de equipamento', 150], ['de', 'Descrição da peça', 220], ['co', 'Código / referência', 130],
    ['fb', 'Fabricante', 100], ['cr', 'Criticidade', 110], ['un', 'Un', 45], ['b', 'Base instalada', 70], ['mi', 'Qtde mínima', 70], ['qr', 'Qtde recomendada', 80], ['pu', 'Preço unit. (R$)', 90], ['ob', 'Observações', 200]];
  var NUM = { i: 1, b: 1, mi: 1, qr: 1, pu: 1 };
  var CRIT = ['A - Crítica', 'B - Importante', 'C - Consumível'];
  var aberto = false;
  function cadastroSp() {
    var host = document.getElementById('v11'); if (!host) return;
    var box = document.getElementById('ctaSp');
    if (!box) { box = document.createElement('div'); box.id = 'ctaSp'; host.insertBefore(box, host.firstChild); }
    if (!Array.isArray(S.sp)) S.sp = [];
    var lin = S.sp.map(function (it, n) {
      return '<tr>' + CAMPOS.map(function (c) {
        var v = it[c[0]] == null ? '' : it[c[0]];
        if (c[0] === 'cr') return '<td><select data-spi="' + n + '" data-spk="cr" style="min-width:130px">' + [''].concat(CRIT).map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></td>';
        return '<td><input data-spi="' + n + '" data-spk="' + c[0] + '"' + (NUM[c[0]] ? ' type="number" step="any"' : '') + ' value="' + esc3(v) + '" style="min-width:' + c[2] + 'px"></td>';
      }).join('') + '<td style="white-space:nowrap">' + (it.tt ? 'R$ ' + Number(it.tt).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '—') + '</td><td><button data-spdel="' + n + '" style="padding:2px 7px;background:var(--li);color:#c62828">✕</button></td></tr>';
    }).join('');
    box.innerHTML = '<details class="pv"' + (aberto ? ' open' : '') + ' style="margin-bottom:12px"><summary style="cursor:pointer;padding:10px 14px;background:#283890;color:#fff;border-radius:8px;font-weight:700">📦 Cadastro de itens de spare parts do projeto (' + S.sp.length + ' itens) — clique para adicionar, editar ou remover</summary>' +
      '<div style="padding:10px 0"><button id="ctaSpAdd">+ Adicionar item</button> <small class="note">O total (R$) é a qtde recomendada × preço unitário. As alterações aparecem nos painéis desta aba e são sincronizadas com todos.</small></div>' +
      '<div class="sc"><table class="atb"><thead><tr>' + CAMPOS.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '<th>Total (R$)</th><th></th></tr></thead><tbody>' + (lin || '<tr><td colspan="15" class="note">Nenhum item cadastrado.</td></tr>') + '</tbody></table></div></details>';
    box.querySelector('details').addEventListener('toggle', function (e) { aberto = e.target.open; });
  }
  function recalc(it) { var q = Number(it.qr) || 0, p = Number(it.pu) || 0; it.tt = Math.round(q * p * 100) / 100; }
  function atualizarSp() { save(); try { if (typeof spv === 'function') spv(); } catch (e) {} cadastroSp(); }
  document.addEventListener('change', function (e) {
    var t = e.target; if (t.dataset.spi == null) return;
    var it = S.sp[+t.dataset.spi]; if (!it) return;
    var k = t.dataset.spk; it[k] = NUM[k] ? (t.value === '' ? 0 : Number(t.value)) : t.value;
    recalc(it); atualizarSp();
  });
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t.id === 'ctaSpAdd') {
      if (!Array.isArray(S.sp)) S.sp = [];
      var prox = S.sp.reduce(function (m, x) { return Math.max(m, Number(x.i) || 0); }, 0) + 1;
      S.sp.push({ i: prox, di: 'HVAC', fa: '', de: 'Nova peça', co: '', fb: '', cr: 'B - Importante', or: 'Nacional', un: 'pç', b: 0, tx: 0, mi: 0, qr: 0, pu: 0, tt: 0, ob: '' });
      aberto = true; atualizarSp(); return;
    }
    if (t.dataset.spdel != null) {
      if (t.dataset.ok !== '1') { t.dataset.ok = '1'; t.textContent = 'Apagar?'; setTimeout(function () { t.dataset.ok = ''; t.textContent = '✕'; }, 3000); return; }
      S.sp.splice(+t.dataset.spdel, 1); atualizarSp();
    }
    if (t.dataset && t.dataset.v === '11') setTimeout(cadastroSp, 0);
  });
  var aposSinc = window.__ctaAposSinc;
  window.__ctaAposSinc = function () { aposSinc(); if (document.querySelector('#v11.on')) cadastroSp(); };
})();
