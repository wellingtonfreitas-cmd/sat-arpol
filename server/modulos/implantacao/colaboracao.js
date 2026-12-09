/* CTA HUB · sincronização colaborativa do projeto de implantação.
   - cada alteração é enviada ao servidor em ~1,5 s (só o que mudou), e o servidor mescla com o que os outros fizeram;
   - a cada 15 s (e no botão "🔄 Sincronizar") o projeto busca as alterações dos outros usuários e atualiza a tela;
   - se a pessoa estiver digitando, a atualização da tela espera ela sair do campo.
   Usa window.__ctaSinc = { id, passe, rev } e window.CTA_MESCLA (mesclar.js). */
(function () {
  'use strict';
  var C = window.__ctaSinc || {}, M = window.CTA_MESCLA;
  if (!C.id || !C.passe || !M) return;
  var CHAVE = 'cta-impl-' + C.id;
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var base = clone(S);              // última versão confirmada pelo servidor
  var rev = C.rev || S.rev || 0;
  var enviando = false, deNovo = false, timer = 0, pendenteTela = null, ultimaOk = 0, erroSeguido = 0;

  // ---------- botão e status ----------
  var st = document.getElementById('sv');
  var btn = document.createElement('button');
  btn.id = 'ctaSync'; btn.type = 'button'; btn.title = 'Envia suas alterações e busca as dos outros usuários agora';
  btn.innerHTML = '🔄 Sincronizar';
  if (C.leitura) btn.title = 'Busca as atualizações mais recentes (somente visualização)';
  btn.style.cssText = 'margin-left:8px;background:#ffce07;color:#14213d;font-weight:700';
  if (st && st.parentNode) st.parentNode.insertBefore(btn, st.nextSibling);
  var status = function (t, erro) { if (st) { st.textContent = t; st.style.color = erro ? '#ff9b9b' : '#ffce07'; } };
  var hora = function () { return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  btn.addEventListener('click', function () { btn.disabled = true; btn.innerHTML = '⏳ Sincronizando…'; sincronizar(true).finally(function () { btn.disabled = false; btn.innerHTML = '🔄 Sincronizar'; }); });

  // ---------- edição em andamento? (não redesenha a tela enquanto a pessoa digita) ----------
  function editando() {
    var a = document.activeElement;
    return !!(a && a !== document.body && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable));
  }
  function redesenhar() {
    try { window.__ctaEmp = S.emp; } catch (e) {}
    try { if (typeof table === 'function') table(); } catch (e) { console.warn(e); }
    var on = document.querySelector('nav button.on');
    try { if (on && on.dataset.v !== '1') on.click(); } catch (e) {}
    try { if (typeof window.__ctaAposSinc === 'function') window.__ctaAposSinc(); } catch (e) {}
  }
  function aplicarServidor(dados) {
    // o que mudou aqui e ainda não foi enviado continua valendo por cima do que veio do servidor
    var meu = M.diff(base, S);
    var novo = clone(dados);
    base = clone(dados);
    if (meu) M.aplicar(novo, meu);
    var mudouTela = JSON.stringify(novo) !== JSON.stringify(S);
    Object.keys(S).forEach(function (k) { delete S[k]; });
    Object.assign(S, novo);
    try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch (e) {}
    if (meu) agendar();
    return mudouTela;
  }

  function sincronizar(manual) {
    if (enviando) { deNovo = true; return Promise.resolve(); }
    enviando = true; clearTimeout(timer);
    var patch = M.diff(base, S);
    if (patch && C.leitura) { // perfil Cliente: desfaz qualquer alteração local, nada é enviado
      Object.keys(S).forEach(function (k) { delete S[k]; }); Object.assign(S, clone(base));
      try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch (e) {}
      if (!editando()) redesenhar();
      status('👁️ Somente visualização', true);
      patch = null;
    }
    if (patch) status('Salvando…');
    var enviado = clone(S);
    return fetch('/implantacao/sinc', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-passe': C.passe },
      body: JSON.stringify({ id: C.id, rev: rev, patch: patch })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.erro || ('Falha ' + r.status)); return j; });
    }).then(function (j) {
      erroSeguido = 0;
      base = enviado; // o que já foi enviado passa a ser a base; o que mudou durante o envio segue pendente
      var outros = false;
      if (!j.igual && j.dados) outros = aplicarServidor(j.dados);
      rev = j.rev || rev;
      if (outros) { if (editando()) pendenteTela = true; else redesenhar(); }
      ultimaOk = Date.now();
      if (patch) backup(false);
      var quem = outros && j.por && j.por !== C.usuario ? ' · com alterações de ' + j.por : '';
      status('✓ Sincronizado ' + hora() + quem);
      if (manual && !outros && !patch) status('✓ Tudo sincronizado ' + hora() + ' — nenhuma alteração nova');
    }).catch(function (e) {
      erroSeguido++;
      if (patch) backup(true); // sem conexão: a cópia no aparelho guarda o que ainda não foi enviado
      status('⚠ ' + (e.message || 'Sem conexão') + ' — suas alterações ficam guardadas e serão enviadas', true);
      if (/expirad|passe/i.test(e.message || '')) status('⚠ Acesso expirado: volte ao painel e abra o projeto de novo (suas alterações não enviadas ficam guardadas neste aparelho).', true);
    }).finally(function () {
      enviando = false;
      if (deNovo) { deNovo = false; agendar(300); }
    });
  }
  // Backup no aparelho de quem alterou (o CTA grava na pasta Documentos › CTA › Backups)
  function backup(agora) {
    try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'cta-impl:backup', id: C.id, dados: clone(S), agora: !!agora }, '*'); } catch (e) {}
  }
  function agendar(ms) { clearTimeout(timer); timer = setTimeout(function () { sincronizar(false); }, ms == null ? 1500 : ms); }

  // toda gravação local do projeto agenda o envio
  window.__ctaMudou = function () { agendar(); };
  // ao sair do campo, aplica na tela o que chegou dos outros enquanto a pessoa digitava
  document.addEventListener('focusout', function () { setTimeout(function () { if (pendenteTela && !editando()) { pendenteTela = null; redesenhar(); } }, 50); });
  // busca alterações dos outros periodicamente (com a aba visível)
  setInterval(function () { if (!document.hidden && !enviando && Date.now() - ultimaOk > 12000) sincronizar(false); }, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sincronizar(false); });
  window.addEventListener('beforeunload', function () {
    var patch = M.diff(base, S);
    if (patch) try { fetch('/implantacao/sinc', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-passe': C.passe }, body: JSON.stringify({ id: C.id, rev: rev, patch: patch }) }); } catch (e) {}
  });
  window.addEventListener('message', function (ev) { var d = ev.data || {}; if (d.type === 'cta-impl:enviar-agora') sincronizar(false); });
  // O CyberBot pede para abrir uma aba do projeto ("abre a Lista Consolidada"): clica na aba de nome mais parecido
  window.addEventListener('message', function (ev) {
    var d = ev.data || {}; if (d.type !== 'cta-impl:aba') return;
    var sa = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); };
    var alvo = sa(d.nome).replace(/^(a |o )?(aba |tela )?(de |do |da )?/, ''), melhor = null, pts = 0;
    var bts = document.querySelectorAll('nav button, nav a, [data-v], .emp-aba, button');
    for (var i = 0; i < bts.length; i++) {
      var b = bts[i]; if (!b.offsetParent) continue; var tx = sa(b.textContent); if (!tx || tx.length > 40) continue;
      var p = tx === alvo ? 100 : tx.indexOf(alvo) === 0 ? 80 : (alvo && tx.indexOf(alvo) >= 0) ? 60 : 0;
      if (!p) { var ws = alvo.split(' ').filter(function (w) { return w.length > 2; }); var ok = ws.filter(function (w) { return tx.indexOf(w) >= 0; }).length; if (ws.length && ok === ws.length) p = 40; }
      if (b.closest && b.closest('nav')) p += 5;
      if (p > pts) { pts = p; melhor = b; }
    }
    if (melhor) { melhor.click(); try { melhor.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    try { ev.source.postMessage({ type: 'cta-impl:aba-ok', ok: !!melhor, aba: melhor ? melhor.textContent.trim() : '' }, '*'); } catch (e) {}
  });
  window.__ctaSincronizar = sincronizar;
  setTimeout(function () { sincronizar(false); }, 2500);
})();
