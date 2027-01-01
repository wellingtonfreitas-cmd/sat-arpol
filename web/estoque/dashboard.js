/* Estoque HVAC - Dashboard de movimentacoes (carregado pelo index.html).
   Registra a tela #dash, com graficos do periodo e botao para salvar em PDF. */
(function () {
  var COR = { entrada: '#1F5FA8', transferencia: '#F28C28', consumo: '#E2A600', devolucao: '#7FB0DD', saida: '#C0392B', ajuste: '#8A97A3' };
  var ORDEM = ['entrada', 'transferencia', 'consumo', 'devolucao', 'saida', 'ajuste'];
  var f = { per: '30', de: '', ate: '', local: '', cat: '' };
  var PERIODOS = [['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias'], ['mes', 'Mês atual'], ['mesant', 'Mês anterior'], ['ano', 'Este ano'], ['tudo', 'Todo o histórico'], ['pers', 'Personalizado']];

  var css =
    '.app > div{min-width:0}' +
    '.dash-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:0;border:1px solid var(--line);border-radius:12px;background:var(--surface);overflow:hidden;margin-bottom:18px}' +
    '.dash-kpis > div{padding:14px 16px;border-left:4px solid var(--k);box-shadow:inset 0 -1px 0 var(--line),inset -1px 0 0 var(--line)}' +
    '.dash-kpis b{display:block;font-family:var(--fc);font-weight:600;font-size:1.4rem;line-height:1.15;white-space:nowrap}' +
    '.dash-kpis span{font-size:.84rem;color:var(--ink-2)}' +
    '.dash-filtros{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:18px}' +
    '.dash-filtros label.campo{flex:1 1 170px}' +
    '.dash-graf{width:100%;height:auto;display:block}' +
    '.dg-grade{stroke:var(--line);stroke-width:1}' +
    '.dg-txt{fill:var(--ink-2);font:11px var(--f)}' +
    '.dash-leg{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:10px;font-size:.84rem;color:var(--ink-2)}' +
    '.dash-leg i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:6px;vertical-align:-1px}' +
    '.dash-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin-top:18px}' +
    '.dash-2 > .bloco{margin-top:0}' +
    '@media (max-width:860px){.dash-2{grid-template-columns:1fr}}' +
    '.dash-barras{display:flex;flex-direction:column;gap:11px}' +
    '.db-rot{display:flex;justify-content:space-between;gap:10px;font-size:.92rem}' +
    '.db-rot span{overflow-wrap:anywhere}' +
    '.db-trilho{height:9px;background:var(--surface-2);border-radius:3px;margin-top:4px;overflow:hidden}' +
    '.db-trilho i{display:block;height:100%;border-radius:3px}' +
    '.dash-tabela td,.dash-tabela th{font-size:.88rem;padding:7px 8px}' +
    '.dash-tabela tr.oculta{display:none}' +
    '.so-print{display:none}' +
    '.dash-cab-print{display:none;gap:18px;align-items:center;padding-bottom:14px;margin-bottom:16px;border-bottom:3px solid #F28C28}' +
    '.dash-cab-print h1{font-size:1.6rem;color:#0D3B66}' +
    '.dash-cab-print p{margin-top:3px;color:#444;font-size:.9rem}' +
    '.dcp-logo svg,.dcp-logo img{width:130px;height:auto;display:block}' +
    '@media (max-width:860px){.baixo{grid-template-columns:repeat(6,1fr)}}' +
    '@media print{' +
    ':root{--bg:#fff!important;--surface:#fff!important;--surface-2:#EEF1F4!important;--ink:#111!important;--ink-2:#555!important;--line:#D3D9DE!important;color-scheme:light}' +
    'html,body{background:#fff!important}' +
    'body{-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:12px}' +
    '.lateral,.topo,.baixo,.aviso,.modal,.so-tela{display:none!important}' +
    '.app{display:block!important}.principal{padding:0!important;max-width:none!important}' +
    '.so-print{display:block!important}.dash-cab-print{display:flex!important}' +
    '.bloco{break-inside:avoid;padding:12px 14px}' +
    '.dash-2{grid-template-columns:1fr 1fr!important;gap:12px}' +
    '.dash-kpis{grid-template-columns:repeat(3,1fr)!important}' +
    '.dash-tabela tr{break-inside:avoid}.dash-tabela tr.oculta{display:table-row!important}' +
    '.bloco-tabela{break-inside:auto}' +
    '@page{size:A4;margin:12mm}' +
    '}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  function pad(n) { return String(n).padStart(2, '0'); }
  function soma(iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function periodo() {
    var h = hoje(), y = +h.slice(0, 4), mo = +h.slice(5, 7);
    switch (f.per) {
      case '7': return [soma(h, -6), h];
      case '30': return [soma(h, -29), h];
      case '90': return [soma(h, -89), h];
      case 'mes': return [h.slice(0, 8) + '01', h];
      case 'mesant': { var py = mo === 1 ? y - 1 : y, pm = mo === 1 ? 12 : mo - 1, ult = new Date(py, pm, 0).getDate(); return [py + '-' + pad(pm) + '-01', py + '-' + pad(pm) + '-' + pad(ult)]; }
      case 'ano': return [y + '-01-01', h];
      case 'tudo': return ['', h];
      default: return [f.de || soma(h, -29), f.ate || h];
    }
  }
  function valor(m) {
    return m.tipo === 'entrada' && num(m.valor_unitario) > 0 ? num(m.quantidade) * num(m.valor_unitario) : num(m.quantidade) * custo(m.item_id);
  }
  function dados() {
    var p = periodo(), de = p[0], ate = p[1];
    var lista = Object.values(S.movimentos).filter(function (m) {
      if (m.estornado || m.estorno_de) return false;
      var d = m.data || '';
      if (de && d < de) return false;
      if (ate && d > ate) return false;
      if (f.local && m.origem !== f.local && m.destino !== f.local) return false;
      if (f.cat && (S.itens[m.item_id] || {}).categoria !== f.cat) return false;
      return true;
    });
    if (!de) de = lista.reduce(function (a, m) { return !a || (m.data && m.data < a) ? m.data : a; }, '') || ate;
    if (de > ate) { var t = de; de = ate; ate = t; }
    return { de: de, ate: ate, lista: lista };
  }
  function serie(d) {
    var n = Math.round((new Date(d.ate + 'T12:00:00') - new Date(d.de + 'T12:00:00')) / 864e5) + 1;
    var mensal = n > 62, chaves = [];
    if (mensal) {
      var c = d.de.slice(0, 7);
      while (c <= d.ate.slice(0, 7)) { chaves.push(c); var yy = +c.slice(0, 4), mm = +c.slice(5, 7) + 1; if (mm > 12) { mm = 1; yy++; } c = yy + '-' + pad(mm); }
    } else for (var i = 0; i < n; i++) chaves.push(soma(d.de, i));
    var mapa = {};
    chaves.forEach(function (k) { mapa[k] = {}; });
    d.lista.forEach(function (m) { var k = mensal ? (m.data || '').slice(0, 7) : m.data; if (mapa[k]) mapa[k][m.tipo] = (mapa[k][m.tipo] || 0) + valor(m); });
    return { mensal: mensal, chaves: chaves, mapa: mapa };
  }
  function escala(max) { var b = max / 4, p = Math.pow(10, Math.floor(Math.log10(b))), n = b / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function compacto(v) {
    if (v >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (v >= 1e3) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return 'R$ ' + Math.round(v);
  }
  function rotuloK(k, mensal) {
    if (mensal) { var M = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']; return M[+k.slice(5, 7) - 1] + '/' + k.slice(2, 4); }
    return k.slice(8, 10) + '/' + k.slice(5, 7);
  }
  function grafico(s) {
    var W = 760, H = 250, ml = 66, mr = 8, mt = 10, mb = 30;
    var tot = s.chaves.map(function (k) { return ORDEM.reduce(function (a, t) { return a + (s.mapa[k][t] || 0); }, 0); });
    var max = Math.max.apply(null, tot.concat([0]));
    if (!max) return '<div class="vazio">Sem movimentações valorizadas no período.</div>';
    var passo = escala(max), topo = Math.ceil(max / passo) * passo, iw = W - ml - mr, ih = H - mt - mb, bw = iw / s.chaves.length;
    var o = '<svg class="dash-graf" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Valor movimentado por ' + (s.mensal ? 'mês' : 'dia') + '">';
    for (var v = 0; v <= topo + 1e-9; v += passo) {
      var y = mt + ih - (v / topo) * ih;
      o += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" class="dg-grade"/>' +
        '<text x="' + (ml - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" class="dg-txt">' + compacto(v) + '</text>';
    }
    s.chaves.forEach(function (k, i) {
      var x = ml + i * bw + bw * 0.15, w = Math.max(1, bw * 0.7), y0 = mt + ih;
      ORDEM.forEach(function (t) {
        var val = s.mapa[k][t] || 0; if (!val) return;
        var h = val / topo * ih; y0 -= h;
        o += '<rect x="' + x.toFixed(1) + '" y="' + y0.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + COR[t] + '"><title>' + rotuloK(k, s.mensal) + ' - ' + TIPOS[t].nome + ': ' + fmtR(val) + '</title></rect>';
      });
    });
    var cada = Math.ceil(s.chaves.length / 10);
    s.chaves.forEach(function (k, i) {
      if (i % cada) return;
      o += '<text x="' + (ml + i * bw + bw / 2).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" class="dg-txt">' + rotuloK(k, s.mensal) + '</text>';
    });
    return o + '</svg>';
  }
  function barras(lista, cor, vazio) {
    if (!lista.length) return '<p class="sutil peq">' + vazio + '</p>';
    var max = lista[0].valor || 1;
    return '<div class="dash-barras">' + lista.map(function (x) {
      return '<div><div class="db-rot"><span>' + esc(x.rotulo) + '</span><b class="num">' + fmtR(x.valor) + '</b></div>' +
        '<div class="db-trilho"><i style="width:' + Math.max(1.5, x.valor / max * 100).toFixed(1) + '%;background:' + (x.cor || cor) + '"></i></div>' +
        (x.sub ? '<div class="cod">' + esc(x.sub) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }
  var porValor = function (a, b) { return b.valor - a.valor; };
  function logo() {
    var a = ajustes();
    if (a.LOGO_URL) return '<img src="' + esc(a.LOGO_URL) + '" alt="Arpol">';
    return '<svg viewBox="0 0 260 90" role="img" aria-label="Arpol"><defs><linearGradient id="arpolg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#F28C28"/><stop offset="1" stop-color="#F6C343"/></linearGradient></defs>' +
      '<rect width="260" height="90" rx="10" fill="#0D3B66"/><path d="M22 70 L52 18 L82 70 Z" fill="url(#arpolg)"/>' +
      '<text x="96" y="58" fill="#fff" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="34" letter-spacing="2">ARPOL</text></svg>';
  }

  function vDash(el) {
    var d = dados(), s = serie(d), L = d.lista;
    var pt = {}; L.forEach(function (m) { var t = pt[m.tipo] || (pt[m.tipo] = { n: 0, v: 0 }); t.n++; t.v += valor(m); });
    var g = function (t) { return pt[t] || { n: 0, v: 0 }; };

    var pcs = {};
    L.forEach(function (m) { if (m.tipo === 'consumo' && m.origem && m.origem.indexOf('P:') === 0) pcs[m.origem] = (pcs[m.origem] || 0) + valor(m); });
    var listaPC = Object.keys(pcs).map(function (k) { var p = S.pcs[k.slice(2)]; return { rotulo: nomeLocal(k), valor: pcs[k], sub: p ? (contratoTxt(p) || p.cliente || p.descricao || '') : '' }; }).sort(porValor).slice(0, 10);

    var it = {};
    L.forEach(function (m) { if (m.tipo !== 'consumo') return; var x = it[m.item_id] || (it[m.item_id] = { v: 0, q: 0 }); x.v += valor(m); x.q += num(m.quantidade); });
    var listaIt = Object.keys(it).map(function (id) { var i = S.itens[id] || {}; return { rotulo: i.descricao || 'Item excluído', valor: it[id].v, sub: fmtQ(it[id].q) + ' ' + (i.unidade || '') + ' consumidos' }; }).sort(porValor).slice(0, 10);

    var fo = {};
    L.forEach(function (m) { if (m.tipo === 'entrada') { var k = m.fornecedor || 'Fornecedor não informado'; fo[k] = (fo[k] || 0) + valor(m); } });
    var listaFo = Object.keys(fo).map(function (k) { return { rotulo: k, valor: fo[k] }; }).sort(porValor).slice(0, 8);

    var loc = {}, sd = saldos();
    Object.keys(sd).forEach(function (id) { var c = custo(id); Object.keys(sd[id]).forEach(function (k) { if (sd[id][k] > 1e-9) loc[k] = (loc[k] || 0) + sd[id][k] * c; }); });
    var listaLoc = Object.keys(loc).filter(function (k) { return loc[k] > 0.005; }).map(function (k) { return { rotulo: nomeLocal(k), valor: loc[k], cor: corLocal(k) }; }).sort(porValor).slice(0, 10);

    var cats = Array.from(new Set(Object.values(S.itens).map(function (i) { return i.categoria; }).filter(Boolean))).sort();
    var ordenada = L.slice().sort(function (a, b) { return (b.data || '').localeCompare(a.data || '') || (b.criado || '').localeCompare(a.criado || ''); });
    var nomePer = (PERIODOS.filter(function (p) { return p[0] === f.per; })[0] || ['', ''])[1];
    var resumoFiltro = 'Período: ' + fmtD(d.de) + ' a ' + fmtD(d.ate) + (f.per !== 'pers' ? ' (' + nomePer.toLowerCase() + ')' : '') +
      ' | Local: ' + (f.local ? nomeLocal(f.local) : 'todos') + ' | Categoria: ' + (f.cat || 'todas');
    var agora = new Date();

    el.innerHTML =
      '<div class="dash-cab-print"><div class="dcp-logo">' + logo() + '</div><div><h1>Relatório de movimentações de estoque</h1>' +
      '<p>' + esc(resumoFiltro) + '</p><p>Gerado em ' + agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
      (ajustes().USUARIO ? ' por ' + esc(ajustes().USUARIO) : '') + ' | Valores a custo médio</p></div></div>' +

      '<div class="cab so-tela"><div><h1>Dashboard</h1><p class="sutil">Movimentações do período, onde o material foi aplicado e como o estoque está distribuído. Valores a custo médio.</p></div>' +
      '<div class="acoes"><button class="btn" data-acao="csv">Exportar CSV</button><button class="btn primario" data-acao="pdf">Salvar em PDF</button></div></div>' +

      '<div class="dash-filtros so-tela">' +
      '<label class="campo">Período<select id="d-per">' + PERIODOS.map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === f.per ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select></label>' +
      (f.per === 'pers' ? '<label class="campo">De<input type="date" id="d-de" value="' + esc(d.de) + '"></label><label class="campo">Até<input type="date" id="d-ate" value="' + esc(d.ate) + '"></label>' : '') +
      '<label class="campo">Local<select id="d-loc">' + opcoesLocais(f.local, { vazio: 'Todos os locais' }) + '</select></label>' +
      '<label class="campo">Categoria<select id="d-cat"><option value="">Todas as categorias</option>' + cats.map(function (c) { return '<option' + (c === f.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '</div>' +

      '<div class="dash-kpis">' +
      [['entrada', 'Entradas'], ['transferencia', 'Enviado às PCs e locais'], ['consumo', 'Consumido'], ['devolucao', 'Devolvido'], ['saida', 'Baixas']].map(function (k) {
        var x = g(k[0]); return '<div style="--k:' + COR[k[0]] + '"><b class="num">' + fmtR(x.v) + '</b><span>' + k[1] + ' · ' + x.n + ' ' + (x.n === 1 ? 'lançamento' : 'lançamentos') + '</span></div>';
      }).join('') +
      '<div style="--k:#0D3B66"><b class="num">' + L.length + '</b><span>lançamentos no período</span></div>' +
      '</div>' +

      '<section class="bloco"><h2>Valor movimentado por ' + (s.mensal ? 'mês' : 'dia') + '</h2>' + grafico(s) +
      '<div class="dash-leg">' + ORDEM.filter(function (t) { return pt[t]; }).map(function (t) { return '<span><i style="background:' + COR[t] + '"></i>' + TIPOS[t].nome + '</span>'; }).join('') + '</div></section>' +

      '<div class="dash-2">' +
      '<section class="bloco"><h2>Consumo por PC</h2>' + barras(listaPC, '#F28C28', 'Nenhum consumo em PCs no período.') + '</section>' +
      '<section class="bloco"><h2>Itens mais consumidos</h2>' + barras(listaIt, '#E2A600', 'Nenhum consumo no período.') + '</section>' +
      '<section class="bloco"><h2>Entradas por fornecedor</h2>' + barras(listaFo, '#1F5FA8', 'Nenhuma entrada no período.') + '</section>' +
      '<section class="bloco"><h2>Estoque atual por local</h2>' + barras(listaLoc, '#0D3B66', 'Sem saldo valorizado.') + '<p class="cod" style="margin-top:10px">Posição de hoje, independente do período.</p></section>' +
      '</div>' +

      '<section class="bloco" style="margin-top:18px"><h2>Resumo por tipo</h2><div class="tabela-rolo"><table class="dash-tabela"><thead><tr><th>Tipo</th><th class="direita">Lançamentos</th><th class="direita">Valor</th><th class="direita">Participação</th></tr></thead><tbody>' +
      ORDEM.filter(function (t) { return pt[t]; }).map(function (t) {
        var tot = ORDEM.reduce(function (a, x) { return a + g(x).v; }, 0) || 1;
        return '<tr><td><i style="display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:8px;background:' + COR[t] + '"></i>' + TIPOS[t].nome + '</td><td class="direita num">' + g(t).n + '</td><td class="direita num">' + fmtR(g(t).v) + '</td><td class="direita num">' + (g(t).v / tot * 100).toFixed(0) + '%</td></tr>';
      }).join('') +
      (L.length ? '' : '<tr><td colspan="4" class="sutil">Sem movimentações no período.</td></tr>') +
      '</tbody></table></div></section>' +

      '<section class="bloco bloco-tabela" style="margin-top:18px"><h2>Lançamentos do período</h2>' +
      (ordenada.length > 50 ? '<p class="cod so-tela" style="margin-bottom:8px">Mostrando os 50 mais recentes de ' + ordenada.length + '. O PDF e o CSV trazem a lista completa.</p>' : '') +
      '<div class="tabela-rolo"><table class="dash-tabela"><thead><tr><th>Data</th><th>Tipo</th><th>Item</th><th class="direita">Qtd</th><th>Origem / destino</th><th class="direita">Valor</th><th>Documento</th></tr></thead><tbody>' +
      ordenada.slice(0, 2000).map(function (m, i) {
        var item = S.itens[m.item_id] || {};
        var rota = m.origem && m.destino ? nomeLocal(m.origem) + ' para ' + nomeLocal(m.destino) : m.destino ? 'para ' + nomeLocal(m.destino) : m.origem ? 'de ' + nomeLocal(m.origem) : '';
        return '<tr' + (i >= 50 ? ' class="oculta"' : '') + '><td class="num">' + fmtD(m.data) + '</td><td>' + esc(TIPOS[m.tipo] ? TIPOS[m.tipo].nome : m.tipo) + '</td><td>' + esc(item.descricao || 'Item excluído') + '</td><td class="direita num">' + fmtQ(m.quantidade) + ' ' + esc(item.unidade || '') + '</td><td>' + esc(rota) + '</td><td class="direita num">' + fmtR(valor(m)) + '</td><td>' + esc([m.documento, m.fornecedor].filter(Boolean).join(' | ')) + '</td></tr>';
      }).join('') +
      (ordenada.length ? '' : '<tr><td colspan="7" class="sutil">Sem lançamentos no período.</td></tr>') +
      '</tbody></table></div></section>';

    el.querySelector('#d-per').onchange = function (e) { f.per = e.target.value; if (f.per === 'pers' && !f.de) { f.de = d.de; f.ate = d.ate; } vDash(el); };
    var de = el.querySelector('#d-de'), ate = el.querySelector('#d-ate');
    if (de) de.onchange = function (e) { f.de = e.target.value; vDash(el); };
    if (ate) ate.onchange = function (e) { f.ate = e.target.value; vDash(el); };
    el.querySelector('#d-loc').onchange = function (e) { f.local = e.target.value; vDash(el); };
    el.querySelector('#d-cat').onchange = function (e) { f.cat = e.target.value; vDash(el); };
    el.querySelector('[data-acao="csv"]').onclick = function () { exportarMovs(ordenada); };
    el.querySelector('[data-acao="pdf"]').onclick = function () {
      var t = document.title;
      document.title = 'Relatorio-estoque-' + d.de + '-a-' + d.ate;
      var volta = function () { document.title = t; window.removeEventListener('afterprint', volta); };
      window.addEventListener('afterprint', volta);
      aviso('Na janela que abrir, escolha "Salvar como PDF" como destino.');
      setTimeout(function () { window.print(); }, 150);
    };
  }

  ICO.dash = '<path d="M3 21h18"/><path d="M6 17v-5M11 17V6M16 17v-8M21 17V3"/>';
  VIEWS.dash = vDash;
  if (!NAV.some(function (n) { return n[0] === 'dash'; })) NAV.splice(1, 0, ['dash', 'Dashboard']);
  if (!NAV_BAIXO.some(function (n) { return n[0] === 'dash'; })) NAV_BAIXO.splice(4, 0, ['dash', 'Dash']);
  if (document.querySelector('#nav') && document.querySelector('#nav').children.length) { desenharMoldura(); render(); }
})();
