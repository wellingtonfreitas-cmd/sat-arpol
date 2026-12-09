/* CTA HUB · correções das abas do projeto de implantação.
   - Cronograma: as FASES vêm do próprio projeto (as 4 do modelo + as que o projeto já usa) e dá para criar uma nova;
   - Premissas (projetos do CTA): abre direto (o acesso já é controlado pelo login do CTA), com D0, datas e
     botões para adicionar/remover linhas e títulos;
   - Spare Parts (projetos do CTA): cadastro dos itens (adicionar, editar e remover). */
(function () {
  'use strict';
  var UACE = !!window.__ctaUace;
  // ================= celular: nenhuma aba fica mais larga que a tela (só as tabelas rolam de lado) =================
  (function () {
    var css = document.createElement('style');
    css.textContent = '@media (max-width:760px){' +
      'html,body{max-width:100%}' +
      '#v2 .pr{grid-template-columns:minmax(0,1fr) minmax(0,44%)!important}#v2 .pr>*{min-width:0;max-width:100%}' +
      '.mk .ar{grid-template-columns:repeat(2,minmax(0,1fr))!important}.mk .ar>*{min-width:0;max-width:100%}' +
      '#v4 summary{grid-template-columns:auto minmax(0,1fr) minmax(0,1fr) auto!important}#v4 summary>*{min-width:0;overflow:hidden;text-overflow:ellipsis}' +
      '.ccg{grid-template-columns:minmax(0,1fr)!important}.ccg>*{min-width:0;max-width:100%;overflow-x:auto}' +
      '.v .sc,.v .ch{max-width:100%;overflow-x:auto}.v table:not(.atb){max-width:100%}' +
      '.v{max-width:100%;overflow-wrap:anywhere}' +
      '}';
    document.head.appendChild(css);
  })();

  // ================= abas liberadas para este usuário (escolhidas no cadastro) =================
  // Cliente: só vê as abas marcadas; nenhuma marcada = nenhuma aba. Demais perfis: nenhuma marcada = todas.
  (function () {
    var C = window.__ctaSinc || {}, ok = (C.abas || []).map(String);
    if (!ok.length && !C.restringirAbas) return;
    if (!ok.length) {
      var css0 = document.createElement('style');
      css0.textContent = 'nav button[data-v]{display:none!important} main, #app > :not(nav) {visibility:hidden}'
        + ' body::after{content:"🔒 Nenhuma aba deste projeto foi liberada para você. Peça a liberação ao administrador do CTA.";position:fixed;inset:0;display:grid;place-items:center;padding:24px;text-align:center;font:600 16px system-ui,sans-serif;color:#33475b;background:#eef3f9;z-index:99999}';
      document.head.appendChild(css0);
      return;
    }
    var pode = function (v) { return ok.indexOf(String(v)) >= 0; };
    var css = document.createElement('style');
    css.textContent = ok.length ? 'nav button[data-v]{display:none}' + ok.map(function (v) { return 'nav button[data-v="' + v + '"]'; }).join(',') + '{display:inline-block}' : '';
    document.head.appendChild(css);
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('nav button[data-v]');
      if (b && !pode(b.dataset.v)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    var abrirPrimeira = function () {
      var on = document.querySelector('nav button.on');
      if (on && pode(on.dataset.v)) return;
      var b = document.querySelector('nav button[data-v="' + ok[0] + '"]') || [].find.call(document.querySelectorAll('nav button[data-v]'), function (x) { return pode(x.dataset.v); });
      if (b) b.click();
    };
    abrirPrimeira(); setTimeout(abrirPrimeira, 300); setTimeout(abrirPrimeira, 1500);
  })();

  // ================= perfil Cliente: somente visualização =================
  (function () {
    var C = window.__ctaSinc || {};
    if (!C.leitura) return;
    document.documentElement.classList.add('cta-leitura');
    var css = document.createElement('style');
    css.textContent = '.cta-leitura-faixa{position:sticky;top:0;z-index:999;background:#283890;color:#fff;text-align:center;padding:6px 10px;font:600 13px system-ui,sans-serif}' +
      '.cta-leitura [contenteditable]{cursor:default}';
    document.head.appendChild(css);
    var faixa = document.createElement('div'); faixa.className = 'cta-leitura-faixa';
    faixa.textContent = '👁️ Somente visualização: no CTA HUB, só Supervisor ou acima pode alterar arquivos.';
    document.body.insertBefore(faixa, document.body.firstChild);
    var livre = function (el) { return el.closest && el.closest('.ctaBusca, nav, .ctaLoc, details > summary'); };
    var EDITA0 = /(\+|➕|🗑|apagar|excluir|remover|adicionar|incluir|nova |novo |salvar alter|importar|limpar|editar|duplicar|restaurar)/i;
    function esconderBotoes(raiz) {
      (raiz.querySelectorAll ? raiz : document).querySelectorAll('button, .btn').forEach(function (b) {
        if (livre(b) || b.id === 'ctaSync') return;
        if (EDITA0.test((b.textContent || '') + ' ' + (b.title || ''))) b.style.display = 'none';
      });
    }
    function travar(raiz) {
      esconderBotoes(raiz);
      (raiz.querySelectorAll ? raiz : document).querySelectorAll('input, textarea, select, [contenteditable="true"], [contenteditable=""]').forEach(function (el) {
        if (livre(el)) return;
        if (el.isContentEditable || el.hasAttribute('contenteditable')) { el.setAttribute('contenteditable', 'false'); return; }
        if (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio' || el.type === 'file' || el.type === 'date') el.disabled = true; else el.readOnly = true;
      });
    }
    travar(document);
    new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) travar(n); }); }); }).observe(document.body, { childList: true, subtree: true });
    // bloqueia botões de edição (adicionar, apagar, salvar, importar…); navegação, filtros e busca continuam
    var EDITA = /(\+|➕|🗑|✕|×|apagar|excluir|remover|adicionar|incluir|nova|novo|salvar|importar|limpar|editar|duplicar|restaurar|desbloquear)/i;
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button, .btn, [role=button]');
      if (!b || livre(b) || b.id === 'ctaSync') return;
      if (EDITA.test((b.textContent || '') + ' ' + (b.title || ''))) { e.preventDefault(); e.stopPropagation(); alert('Perfil Cliente: somente visualização.'); }
    }, true);
  })();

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
      // comando especial: "localidade" → painel com as linhas do Controle Consolidado + Lista Consolidada que citam um lugar
      if (/^#?localidades?$/.test(q)) { estado[v] = { hits: [], i: -1, loc: true }; locPainel(v); return; }
      locFechar(v);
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
    // ---------- comando "localidade" ----------
    var LUGARES = [
      // estados
      'Acre', 'Alagoas', 'Amapá', 'Amazonas', 'Bahia', 'Ceará', 'Distrito Federal', 'Espírito Santo', 'Goiás', 'Maranhão', 'Mato Grosso', 'Mato Grosso do Sul',
      'Minas Gerais', 'Paraíba', 'Paraná', 'Pernambuco', 'Piauí', 'Rio de Janeiro', 'Rio Grande do Norte', 'Rio Grande do Sul', 'Rondônia', 'Roraima',
      'Santa Catarina', 'São Paulo', 'Sergipe', 'Tocantins',
      // capitais
      'Rio Branco', 'Maceió', 'Macapá', 'Manaus', 'Salvador', 'Fortaleza', 'Brasília', 'Vitória', 'Goiânia', 'São Luís', 'Cuiabá', 'Campo Grande', 'Belo Horizonte',
      'Belém', 'João Pessoa', 'Curitiba', 'Recife', 'Teresina', 'Natal', 'Porto Alegre', 'Porto Velho', 'Boa Vista', 'Florianópolis', 'Aracaju', 'Palmas',
      // cidades
      'Chuí', 'Oiapoque', 'Botucatu', 'Cafelândia', 'Ouro Preto', 'Sorriso', 'Uruguaiana', 'Itu', 'Campinas', 'Santos', 'Guarulhos', 'Osasco', 'Sorocaba',
      'Ribeirão Preto', 'São José dos Campos', 'Jundiaí', 'Piracicaba', 'Bauru', 'Marília', 'Presidente Prudente', 'Araraquara', 'São Carlos', 'Franca', 'Limeira',
      'Americana', 'Taubaté', 'Guarujá', 'Barueri', 'Cajamar', 'Louveira', 'Extrema', 'Indaiatuba', 'Atibaia', 'Bragança Paulista', 'Campos do Jordão', 'Ubatuba',
      'Caraguatatuba', 'Ilhabela', 'Bertioga', 'Itanhaém', 'Avaré', 'Assis', 'Ourinhos', 'Jaú', 'Birigui', 'Araçatuba', 'São José do Rio Preto', 'Barretos',
      'Catanduva', 'Votuporanga', 'Fernandópolis', 'Jales', 'Andradina', 'Tupã', 'Adamantina', 'Dracena', 'Mogi das Cruzes', 'Mogi Mirim', 'Mogi Guaçu', 'Suzano',
      'Diadema', 'Mauá', 'Santo André', 'São Bernardo', 'São Caetano', 'Cotia', 'Itapevi', 'Carapicuíba', 'Itapetininga', 'Itapeva', 'Tatuí', 'Valinhos', 'Vinhedo',
      'Hortolândia', 'Sumaré', 'Paulínia', 'Rio Claro', 'Pirassununga', 'São João da Boa Vista', 'Holambra', 'Aparecida', 'Guaratinguetá', 'Lorena', 'Pindamonhangaba',
      'Jacareí', 'Caçapava', 'Niterói', 'Petrópolis', 'Teresópolis', 'Nova Friburgo', 'Angra dos Reis', 'Paraty', 'Búzios', 'Cabo Frio', 'Arraial do Cabo', 'Macaé',
      'Campos dos Goytacazes', 'Volta Redonda', 'Resende', 'Duque de Caxias', 'Nova Iguaçu', 'São Gonçalo', 'Juiz de Fora', 'Uberlândia', 'Uberaba', 'Montes Claros',
      'Contagem', 'Betim', 'Ipatinga', 'Governador Valadares', 'Poços de Caldas', 'Varginha', 'Pouso Alegre', 'Diamantina', 'Tiradentes', 'São João del Rei', 'Mariana',
      'Sabará', 'Congonhas', 'Divinópolis', 'Sete Lagoas', 'Londrina', 'Maringá', 'Cascavel', 'Foz do Iguaçu', 'Ponta Grossa', 'Guarapuava', 'Paranaguá', 'Joinville',
      'Blumenau', 'Chapecó', 'Criciúma', 'Itajaí', 'Balneário Camboriú', 'Camboriú', 'Lages', 'Jaraguá do Sul', 'Gramado', 'Canela', 'Caxias do Sul', 'Pelotas', 'Santa Maria',
      'Passo Fundo', 'Bento Gonçalves', 'Bagé', 'Santana do Livramento', 'Tramandaí', 'Dourados', 'Corumbá', 'Três Lagoas', 'Ponta Porã', 'Rondonópolis', 'Sinop',
      'Lucas do Rio Verde', 'Primavera do Leste', 'Cáceres', 'Barra do Garças', 'Anápolis', 'Rio Verde', 'Caldas Novas', 'Pirenópolis', 'Luziânia', 'Feira de Santana',
      'Vitória da Conquista', 'Ilhéus', 'Itabuna', 'Porto Seguro', 'Trancoso', 'Juazeiro', 'Juazeiro do Norte', 'Barreiras', 'Camaçari', 'Lauro de Freitas', 'Petrolina', 'Caruaru',
      'Olinda', 'Garanhuns', 'Fernando de Noronha', 'Noronha', 'Jaboatão', 'Campina Grande', 'Mossoró', 'Caicó', 'Parnamirim', 'Sobral', 'Crato', 'Jericoacoara',
      'Canoa Quebrada', 'Parnaíba', 'Imperatriz', 'Barreirinhas', 'Arapiraca', 'Maragogi', 'Santarém', 'Marabá', 'Altamira', 'Parauapebas', 'Parintins', 'Tabatinga',
      'Araguaína', 'Gurupi', 'Ji-Paraná', 'Vilhena', 'Cruzeiro do Sul', 'Xapuri', 'Pacaraima', 'Vila Velha', 'Cariacica', 'Guarapari', 'Linhares', 'Colatina',
      'Cachoeiro de Itapemirim', 'Taguatinga', 'Ceilândia', 'Copacabana', 'Ipanema', 'Leblon', 'Paulista', 'Morumbi', 'Pinheiros', 'Moema', 'Osasco', 'Cajamar',
      // regiões e biomas
      'Amazônia', 'Pantanal', 'Cerrado', 'Caatinga', 'Pampa', 'Nordeste', 'Sudeste', 'Centro-Oeste', 'Patagônia', 'Caribe', 'Andes', 'Lençóis Maranhenses',
      'Chapada Diamantina', 'Chapada dos Veadeiros', 'Iguaçu', 'Iguaçu',
      // países, continentes e cidades do mundo
      'América', 'América do Sul', 'América do Norte', 'América Latina', 'Américas', 'Europa', 'África', 'Ásia', 'Oceania', 'Antártida', 'Brasil', 'Argentina',
      'Uruguai', 'Paraguai', 'Chile', 'Peru', 'Bolívia', 'Colômbia', 'Venezuela', 'Equador', 'México', 'Canadá', 'Estados Unidos', 'EUA', 'Cuba', 'Portugal',
      'Espanha', 'França', 'Itália', 'Alemanha', 'Inglaterra', 'Reino Unido', 'Irlanda', 'Holanda', 'Bélgica', 'Suíça', 'Áustria', 'Suécia', 'Noruega',
      'Finlândia', 'Dinamarca', 'Grécia', 'Turquia', 'Rússia', 'China', 'Japão', 'Coreia', 'Índia', 'Austrália', 'Nova Zelândia', 'Egito', 'Marrocos',
      'Angola', 'Moçambique', 'Cabo Verde', 'Israel', 'Buenos Aires', 'Montevidéu', 'Santiago', 'Lima', 'Bogotá', 'Caracas', 'Quito', 'La Paz', 'Assunção',
      'Cidade do México', 'Nova York', 'Nova Iorque', 'Miami', 'Orlando', 'Los Angeles', 'Las Vegas', 'Toronto', 'Londres', 'Paris', 'Madri', 'Lisboa', 'Roma',
      'Berlim', 'Tóquio', 'Pequim', 'Xangai', 'Dubai', 'Sydney'
    ];
    var ESPACOS = ['Mezanino', 'Camarim', 'Cobertura', 'Subsolo', 'Térreo', 'Deck', 'Rooftop', 'Terraço', 'Anexo', 'Auditório', 'Portaria', 'Guarita', 'Recepção',
      'Hall', 'Lobby', 'Academia', 'Restaurante', 'Refeitório', 'Cozinha', 'Copa', 'Vestiário', 'Enfermaria', 'Ambulatório', 'Casa de máquinas', 'Casa de bombas',
      'CAG', 'CPD', 'Sala de rack', 'Sala técnica', 'CCM', 'Estacionamento', 'Garagem', 'Doca', 'Expedição', 'Estoque', 'Almoxarifado', 'Depósito', 'Jardim',
      'Pátio', 'Shaft', 'Telhado', 'Meli Mall', 'Mellimall', 'Melimall', 'Composteira', 'Compostagem', 'Sala de resíduos', 'Posto bancário', 'Espaço mamãe',
      'Mindfulness', 'Sala de dança', 'Musculação'];
    function montarRx(lista) {
      var vistos = {}, itens = [];
      lista.forEach(function (n) { var k = norm(n).trim(); if (k && !vistos[k]) { vistos[k] = 1; itens.push({ k: k, n: n }); } });
      itens.sort(function (a, b) { return b.k.length - a.k.length; });
      var nome = {}; itens.forEach(function (i) { nome[i.k] = i.n; });
      var alt = itens.map(function (i) { return i.k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ -]/g, '[\\s-]+'); }).join('|');
      return { rx: new RegExp('(^|[^a-z0-9])(' + alt + ')(?=$|[^a-z0-9])', 'g'), nome: nome };
    }
    var RXL = montarRx(LUGARES), RXE = montarRx(ESPACOS);
    var LOCF = { lug: true, esp: true, termo: '' };
    function acharLoc(texto) {
      var t = norm(texto), achou = [];
      [[RXL, 'lug'], [RXE, 'esp']].forEach(function (par) {
        var m, rx = par[0].rx; rx.lastIndex = 0;
        while ((m = rx.exec(t))) { var k = m[2].replace(/[\s-]+/g, ' '); var n = par[0].nome[k] || par[0].nome[k.replace(/ /g, '-')] || m[2]; if (!achou.some(function (a) { return a.n === n; })) achou.push({ n: n, c: par[1] }); }
      });
      // "Pará" só com acento (sem acento é a preposição "para")
      if (/(^|[^a-zà-ú])pará(?=$|[^a-zà-ú])/i.test(String(texto || '')) && !achou.some(function (a) { return a.n === 'Pará'; })) achou.push({ n: 'Pará', c: 'lug' });
      return achou;
    }
    function linhasLoc() {
      var out = [];
      if (typeof ccData !== 'function') return out;
      var en = function (e) { try { return window.EN ? window.EN(e) : e; } catch (x) { return e; } };
      var lc = (typeof S !== 'undefined' && S && S.lc) || {};
      try {
        ccData(1).forEach(function (i) {
          i.pr.forEach(function (x) {
            var achou = acharLoc(i.area + ' | ' + i.eq + ' | ' + x.c);
            if (achou.length) out.push({ o: 'cc', ord: i.ord, p: i.p, area: i.area, eq: i.eq, tag: i.tag, v: i.v, c: x.c, e: x.e, quem: en(x.e), loc: achou, chave: (typeof ccKey === 'function' ? ccKey(i.tag, x.e, x.c) : i.tag + '|' + x.e + '|' + x.c) });
          });
        });
        var disc = function (e) { try { return typeof lcDisc === 'function' ? lcDisc(e) : e; } catch (x) { return e; } };
        ccData().forEach(function (i) {
          i.pr.forEach(function (x) {
            var d = disc(x.e), rk = 'R|' + i.tag + '|' + d + '|' + x.c, ov = function (k, f, def) { var o = lc[k]; return o && o[f] != null && String(o[f]).trim() ? o[f] : def; };
            var area = ov('A|' + i.p + '|' + i.area, 'v', i.area), eq = ov('E|' + i.tag, 'eq', i.eq), c = ov(rk, 'c', x.c), dd = ov(rk, 'd', d);
            var achou = acharLoc(area + ' | ' + eq + ' | ' + c);
            if (achou.length) out.push({ o: 'lc', ord: i.ord, p: i.p, area: area, eq: eq, tag: ov('E|' + i.tag, 'tag', i.tag), tagOrig: i.tag, v: i.v, c: c, e: x.e, quem: dd, loc: achou, chave: rk });
          });
        });
      } catch (err) { console.warn('[CTA] localidade', err); }
      return out;
    }
    var cssLoc = document.createElement('style');
    cssLoc.textContent = '.ctaLoc{background:#fff;border:2px solid #283890;border-radius:12px;margin:0 0 12px;box-shadow:0 4px 14px rgba(20,33,61,.12);overflow:hidden}' +
      '.ctaLoc .lh{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;background:#283890;color:#fff;padding:8px 12px}' +
      '.ctaLoc .lh b{font-size:15px}.ctaLoc .lh small{opacity:.85}.ctaLoc .lh button{background:#fff;color:#283890;border:0;border-radius:14px;padding:3px 10px;cursor:pointer}' +
      '.ctaLoc .lf{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-bottom:1px solid #dde3f3;align-items:center}' +
      '.ctaLoc .lf label{display:inline-flex;align-items:center;gap:4px;font-size:12px;margin-right:8px;white-space:nowrap;cursor:pointer}.ctaLoc .lf label input{width:auto !important;height:auto;margin:0;padding:0;flex:none}.ctaLoc .lf .sep{flex-basis:100%;height:0}.ctaLoc .chp{border:1px solid #b9c3e6;background:#f3f6fd;color:#283890;border-radius:14px;padding:2px 9px;font-size:12px;cursor:pointer}' +
      '.ctaLoc .chp.on{background:#ffce07;border-color:#e0b400;color:#14213d;font-weight:700}.ctaLoc .chp.e{background:#eef8f6;border-color:#9fd3c9;color:#00695c}' +
      '.ctaLoc .lt{max-height:55vh;overflow:auto}.ctaLoc table{width:100%;border-collapse:collapse;font-size:12.5px}' +
      '.ctaLoc th{position:sticky;top:0;background:#e8eefb;color:#283890;text-align:left;padding:6px 8px;z-index:1}.ctaLoc td{padding:5px 8px;border-top:1px solid #eef1f8;vertical-align:top}' +
      '.ctaLoc tbody tr{cursor:pointer}.ctaLoc tbody tr:hover{background:#fff8d6}.ctaLoc tr.ctaHitOn td{background:rgba(247,148,29,.25)}' +
      '.ctaLoc .og{display:inline-block;border-radius:10px;padding:1px 7px;font-size:11px;color:#fff;white-space:nowrap}.ctaLoc .og.cc{background:#283890}.ctaLoc .og.lc{background:#00897B}' +
      '.ctaLoc mark{background:#ffe680;padding:0 2px;border-radius:3px}.ctaLoc .st{font-size:11px;font-weight:700}.ctaLoc .st.R{color:#c62828}.ctaLoc .st.P{color:#e08a00}';
    document.head.appendChild(cssLoc);
    function marcar(txt, locs) {
      var h = escH(txt);
      locs.forEach(function (l) {
        var alvo = norm(l.n), base = String(txt || ''), nb = base.split('').map(function (c) { var x = norm(c); return x.length === 1 ? x : c; }).join(''), i = nb.replace(/-/g, ' ').indexOf(alvo.replace(/-/g, ' '));
        if (i >= 0) { var pedaco = base.substr(i, alvo.length); h = h.split(escH(pedaco)).join('<mark>' + escH(pedaco) + '</mark>'); }
      });
      return h;
    }
    function escH(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function locFechar(v) { var sec = document.getElementById(v), p = sec && sec.querySelector('.ctaLoc'); if (p) p.remove(); }
    function locPainel(v) {
      var sec = document.getElementById(v), bar = sec.querySelector('.ctaBusca'), n = bar.querySelector('.n');
      var todas = linhasLoc();
      var cont = {}; todas.forEach(function (r) { r.loc.forEach(function (l) { var k = l.c + '|' + l.n; cont[k] = (cont[k] || 0) + 1; }); });
      if (LOCF.termo && (!cont[LOCF.termo] || !LOCF[LOCF.termo.split('|')[0]])) LOCF.termo = '';
      var lin = todas.filter(function (r) {
        var ls = r.loc.filter(function (l) { return (l.c === 'lug' ? LOCF.lug : LOCF.esp); });
        if (!ls.length) return false;
        return !LOCF.termo || r.loc.some(function (l) { return l.c + '|' + l.n === LOCF.termo; });
      });
      lin.sort(function (a, b) { return ((a.ord < 0 ? 999 : a.ord) - (b.ord < 0 ? 999 : b.ord)) || a.p.localeCompare(b.p) || a.area.localeCompare(b.area) || a.eq.localeCompare(b.eq) || (a.o < b.o ? -1 : a.o > b.o ? 1 : 0); });
      var nCC = lin.filter(function (r) { return r.o === 'cc'; }).length, nLC = lin.length - nCC;
      var termos = Object.keys(cont).filter(function (k) { return k.indexOf('lug|') === 0 ? LOCF.lug : LOCF.esp; })
        .sort(function (a, b) { return (a.charAt(0) === b.charAt(0) ? 0 : a.charAt(0) === 'l' ? -1 : 1) || cont[b] - cont[a] || a.localeCompare(b); });
      var p = sec.querySelector('.ctaLoc');
      if (!p) { p = document.createElement('div'); p.className = 'ctaLoc'; bar.parentNode.insertBefore(p, bar.nextSibling); }
      p.innerHTML = '<div class="lh"><div><b>📍 Localidades</b> <small>— ' + lin.length + ' linha(s): Controle Consolidado ' + nCC + ' · Lista Consolidada ' + nLC + '</small></div><button type="button" data-locx>✕ Fechar</button></div>' +
        '<div class="lf"><label><input type="checkbox" data-locc="lug"' + (LOCF.lug ? ' checked' : '') + '> 🌎 Lugares (cidades, estados, países)</label>' +
        '<label><input type="checkbox" data-locc="esp"' + (LOCF.esp ? ' checked' : '') + '> 🏢 Espaços (mezanino, camarim, CAG…)</label><span class="sep"></span>' +
        '<span class="chp' + (LOCF.termo ? '' : ' on') + '" data-loct="">Todas</span>' +
        termos.map(function (k) { var c = k.split('|')[0], nm = k.slice(c.length + 1); return '<span class="chp' + (c === 'esp' ? ' e' : '') + (LOCF.termo === k ? ' on' : '') + '" data-loct="' + escH(k) + '">' + escH(nm) + ' ' + cont[k] + '</span>'; }).join('') + '</div>' +
        '<div class="lt">' + (lin.length ? '<table><thead><tr><th>Origem</th><th>Pavimento</th><th>Área</th><th>Equipamento</th><th>Status</th><th>Causa</th><th>Empresa / Disciplina</th><th>Localidade</th></tr></thead><tbody>' +
        lin.map(function (r, i) {
          var st = r.o === 'cc' ? (r.v === 'R' ? 'Reprovado' : 'Pendência') : (r.v === 'R' ? 'Não Atende' : 'Corrigir Pendência');
          return '<tr data-loci="' + i + '" title="Abrir esta linha na ' + (r.o === 'cc' ? 'aba Controle Consolidado' : 'aba Lista Consolidada') + '"><td><span class="og ' + r.o + '">' + (r.o === 'cc' ? 'Controle Consolidado' : 'Lista Consolidada') + '</span></td><td>' + escH(r.p) + '</td><td>' + marcar(r.area, r.loc) + '</td><td><b>' + marcar(r.eq, r.loc) + '</b><br><small>' + escH(r.tag) + '</small></td><td><span class="st ' + r.v + '">' + st + '</span></td><td>' + marcar(r.c, r.loc) + '</td><td>' + escH(r.quem) + '</td><td>' + r.loc.map(function (l) { return escH(l.n); }).join(', ') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p style="padding:10px 12px;margin:0">Nenhuma linha do Controle Consolidado ou da Lista Consolidada cita uma localidade com os filtros atuais.</p>') + '</div>';
      estado[v] = { hits: [], i: -1, loc: true, lin: lin, rows: [].slice.call(p.querySelectorAll('tbody tr')) };
      n.textContent = lin.length ? lin.length + ' linha(s) com localidade' : 'Nada encontrado';
    }
    function locIr(r) {
      var aba = r.o === 'cc' ? '9' : '10', btn = document.querySelector('nav button[data-v="' + aba + '"]');
      var achar = function () {
        var host = document.getElementById(r.o === 'cc' ? 'cch' : 'lch'); if (!host) return null;
        var sel = r.o === 'cc' ? '[data-cck="' + CSS.escape(r.chave) + '"]' : '[data-lck="' + CSS.escape(r.chave) + '"]';
        var el = host.querySelector(sel); return el && el.closest('tr');
      };
      if (btn) btn.click();
      setTimeout(function () {
        var tr = achar();
        if (!tr) { // linha escondida por um filtro da própria aba: limpa os filtros e redesenha
          try { if (r.o === 'cc' && typeof CCF !== 'undefined') { CCF.pav = CCF.emp = CCF.st = CCF.q = ''; ccv(); } if (r.o === 'lc' && typeof LCF !== 'undefined') { LCF.pav = LCF.d = LCF.st = LCF.q = ''; lcv(); } } catch (e) {}
          tr = achar();
        }
        if (!tr) return;
        document.querySelectorAll('.ctaHitOn').forEach(function (e) { e.classList.remove('ctaHitOn'); });
        tr.classList.add('ctaHitOn'); tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(function () { tr.classList.remove('ctaHitOn'); }, 6000);
      }, 120);
    }
    document.addEventListener('click', function (e) {
      var t = e.target, p = t.closest && t.closest('.ctaLoc'); if (!p) return;
      var sec = p.closest('section'), v = sec && sec.id, es = estado[v];
      if (t.closest('[data-locx]')) { var inp = sec.querySelector('.ctaBusca input'); inp.value = ''; buscar(v); return; }
      var ch = t.closest('[data-loct]'); if (ch) { LOCF.termo = ch.dataset.loct; locPainel(v); return; }
      var tr = t.closest('tr[data-loci]'); if (tr && es && es.lin) locIr(es.lin[+tr.dataset.loci]);
    });
    document.addEventListener('change', function (e) {
      var t = e.target; if (!t.dataset || !t.dataset.locc) return;
      LOCF[t.dataset.locc] = t.checked; var sec = t.closest('section'); if (sec) locPainel(sec.id);
    });

    function mover(v, passo) {
      var e = estado[v];
      if (e && e.loc) { // navegação ▲▼ / Enter dentro do painel de localidades
        if (!e.rows || !e.rows.length) return;
        if (e.rows[e.i]) e.rows[e.i].classList.remove('ctaHitOn');
        e.i = (e.i + passo + e.rows.length) % e.rows.length;
        var r = e.rows[e.i]; r.classList.add('ctaHitOn'); r.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        var nn = document.querySelector('#' + v + ' .ctaBusca .n'); if (nn) nn.textContent = (e.i + 1) + ' de ' + e.rows.length;
        return;
      }
      if (!e || !e.hits.length) return;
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
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var es = estado[v]; if (es && (es.hits.length || (es.loc && es.rows && es.rows.length))) mover(v, e.shiftKey ? -1 : 1); else buscar(v); } if (e.key === 'Escape') { inp.value = ''; buscar(v); } });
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
