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
