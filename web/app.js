/* CTA (Central Técnica Arpol) | app (mesmo código no Windows, Android e navegador) */
(() => {
  const CFG = window.SAT_CONFIG;
  const $ = s => document.querySelector(s);
  const cap = window.Capacitor;
  const NATIVO = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const ELECTRON = /Electron/i.test(navigator.userAgent);
  const VERSAO = window.SAT_VERSAO || '1';
  const LOJA = window.SAT_LOJA || '';
  const LINK_LOJA = { play: 'https://play.google.com/store/apps/details?id=br.com.arpol.sat', msstore: 'ms-windows-store://pdp/?ProductId=' };
  const historico = [];
  let fichaConversa = '';
  setTimeout(() => {
    const campos = { marca: '#eq-marca', modelo: '#eq-modelo', serie: '#eq-serie' };
    let salvo = {}; try { salvo = JSON.parse(localStorage.getItem('cta_equip') || '{}'); } catch {}
    for (const [k, sel] of Object.entries(campos)) {
      const el = document.querySelector(sel); if (!el) continue; el.value = salvo[k] || '';
      el.addEventListener('input', () => { const o = {}; for (const [k2, s2] of Object.entries(campos)) o[k2] = (document.querySelector(s2)?.value || '').trim(); try { localStorage.setItem('cta_equip', JSON.stringify(o)); } catch {} });
    }
  }, 0);
  // foto de etiqueta/display: reduz para 1280 px (JPEG) e vai junto com a próxima pergunta
  let fotoBot = null;
  setTimeout(() => {
    const bt = document.querySelector('#btn-foto'), arq = document.querySelector('#arq-foto'), campo = document.querySelector('#texto');
    if (!bt || !arq) return;
    bt.addEventListener('click', () => arq.click());
    arq.addEventListener('change', async () => {
      const f = arq.files[0]; arq.value = ''; if (!f) return;
      try {
        const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não consegui abrir esta imagem.')); i.src = URL.createObjectURL(f); });
        const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
        fotoBot = { tipo: 'image/jpeg', dados: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
        bt.classList.add('ativo'); bt.title = 'Foto anexada: será enviada com a próxima pergunta';
        if (campo && !campo.value.trim()) campo.value = 'Leia a etiqueta/display desta foto.';
        campo?.focus();
      } catch (e) { fotoBot = null; alert(e.message); }
    });
  }, 0);

  // foto da etiqueta: lê, cruza com contratos/base e mostra a ficha do equipamento (confirmação antes de gravar qualquer dado)
  setTimeout(() => {
    const be = document.querySelector('#btn-etiqueta'), ae = document.querySelector('#arq-etiqueta');
    if (!be || !ae) return;
    be.addEventListener('click', () => ae.click());
    ae.addEventListener('change', async () => {
      const f = ae.files[0]; ae.value = ''; if (!f) return;
      const msg = adicionar('sat', ''); msg.innerHTML = '<span class="digitando"><span></span><span></span><span></span></span> Lendo a etiqueta…';
      try {
        const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não consegui abrir esta imagem.')); i.src = URL.createObjectURL(f); });
        const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
        const imagem = { tipo: 'image/jpeg', dados: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
        desenharFichaEtiqueta(msg, await api('/api/etiqueta/ler', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ imagem, canal: 'chat' }) }));
      } catch (e) { msg.textContent = 'Não consegui ler a etiqueta: ' + e.message; }
    });
  }, 0);
  const ET_ROT = { marca: 'Marca', modelo: 'Modelo', serie: 'Série', capacidade: 'Capacidade', refrigerante: 'Refrigerante', carga: 'Carga', tensao_frequencia: 'Tensão / frequência', corrente_potencia: 'Corrente / potência', fabricacao: 'Fabricação' };
  const ET_EDIT = ['marca', 'modelo', 'serie', 'capacidade', 'refrigerante'];
  function desenharFichaEtiqueta(msg, r) {
    const lido = () => { const o = {}; msg.querySelectorAll('[data-et]').forEach(i => o[i.dataset.et] = i.value.trim()); o.eletrica = r.lido.eletrica || ''; return o; };
    const campos = Object.keys(ET_ROT).map(k => ET_EDIT.includes(k)
      ? `<label class="et-c"><span>${ET_ROT[k]}</span><input data-et="${k}" value="${esc(r.lido[k] || '')}" placeholder="não lido na foto"></label>`
      : `<div class="et-c"><span>${ET_ROT[k]}</span><b>${r.lido[k] ? esc(r.lido[k]) : '<i>não lido na foto</i>'}</b></div>`).join('');
    let h = `<div class="et-ficha"><b>🏷️ Etiqueta lida</b>`;
    if (r.status === 'ilegivel') { msg.innerHTML = h + `<p>${esc(r.dica)}</p>${r.faltou ? `<p class="mut">O que faltou: ${esc(r.faltou)}</p>` : ''}</div>`; return; }
    h += `<div class="et-grade">${campos}</div>${r.codigos.length ? `<p class="mut">Códigos/tags visíveis: ${r.codigos.map(esc).join(', ')}</p>` : ''}`;
    if (r.confirmar) h += `<p class="et-aviso">⚠️ ${r.variosNaFoto ? 'A foto parece ter mais de um equipamento. ' : ''}Confira os dados lidos (pode corrigir nos campos) antes de confirmar.</p>`;
    if (r.semAcesso) h += '<p class="mut">Você não tem acesso aos contratos, então não mostro cliente, local nem histórico.</p>';
    h += '<div id="et-corpo"></div></div>'; msg.innerHTML = h;
    const corpo = msg.querySelector('#et-corpo'), toast = t => { corpo.querySelector('.et-msg')?.remove(); corpo.insertAdjacentHTML('afterbegin', `<p class="et-msg">${esc(t)}</p>`); };
    const lista = (tit, itens) => itens.length ? `<h4>${tit}</h4><ul>${itens.join('')}</ul>` : '';
    const comum = () => (r.modeloBase ? `<h4>📦 Modelo na base HVAC</h4><p>${esc(r.modeloBase.marca)} ${esc(r.modeloBase.modelo)}${r.modeloBase.quantidade !== null && r.modeloBase.quantidade !== undefined && r.modeloBase.quantidade !== '' ? ' · ' + esc(r.modeloBase.quantidade) + ' ativo(s) nos contratos' : ''}${r.modeloBase.prioridade ? ' · prioridade de manual: ' + esc(r.modeloBase.prioridade) : ''}</p>` : '') + lista('📖 Manuais e normas do modelo', r.manuais.map(m => `<li>${esc(m.fonte)}${m.pagina ? ' · pág. ' + m.pagina : ''}</li>`))
      + lista('🛠️ Procedimentos do tipo de equipamento', (r.procedimentos || []).map(m => `<li>${esc(m.fonte)}${m.pagina ? ' · pág. ' + m.pagina : ''}</li>`))
      + lista('✅ Experiências de campo (casos aprovados)', r.experiencias.map(m => `<li>${esc(m.fonte)}</li>`))
      + lista('🧾 Últimas ocorrências do ativo', r.historico.map(o => `<li>#${o.numero} ${esc(o.titulo)} · ${esc(o.status)}</li>`));
    // seção do Thermal Twin na ficha do equipamento (só aparece para quem pode abrir o módulo)
    const fichaTermica = async c => {
      try {
        const f = await api('/api/hub/termico-ativo?cliente=' + encodeURIComponent(c.clienteId || '') + '&tag=' + encodeURIComponent(c.tag || ''));
        if (!f || !f.disponivel) return '';
        const t = f.tendencia, ico = { piorando: '📈', melhorando: '📉', estavel: '➖', 'sem-tendencia': '⚪' }[t.estado] || '';
        return `<h4>🌡️ Thermal Twin</h4><p>${ico} ${esc(t.texto)}</p>${f.andar ? `<p><b>${esc(f.andar.nome)}:</b> risco ${esc(f.andar.nivel === 'cinza' ? 'sem dado ainda' : f.andar.nivel)}${f.andar.nivel === 'cinza' ? '' : ' · confiança ' + esc(f.andar.confianca)}. ${esc(f.andar.motivo)}</p>` : f.andarNaoIdentificado ? '<p class="mut">Andar deste equipamento não identificado no cadastro (localização/unidade).</p>' : ''}${f.ultimos.length ? `<ul>${f.ultimos.map(x => `<li>${esc(x.quando.replace('T', ' '))} · ${esc(x.tipo)}${x.obs ? ' · ' + esc(x.obs) : ''}</li>`).join('')}</ul>` : ''}`;
      } catch { return ''; }
    };
    const ativo = c => {
      const sit = c.pmoc ? `PMOC ${c.pmoc.ref}: ${c.pmoc.status.replace('_', ' ')}` : 'sem PMOC gerado ainda';
      corpo.innerHTML = `<h4>Encontrado no contrato ${esc(c.cliente)}</h4><div class="et-grade"><div class="et-c"><span>Unidade / área</span><b>${esc(c.unidade) || '—'}</b></div><div class="et-c"><span>Localização</span><b>${esc(c.local) || '—'}</b></div><div class="et-c"><span>Tag</span><b>${esc(c.tag)}</b></div><div class="et-c"><span>Status no PMOC</span><b>${esc(sit)}</b></div><div class="et-c"><span>Encontrado por</span><b>${esc(c.encontradoPor)}</b></div></div>
        ${c.completar.length ? `<p class="mut">Campos vazios no cadastro que a etiqueta preenche: ${c.completar.map(f => ET_ROT[f] || (f === 'eletrica' ? 'Elétrica' : f)).join(', ')}.</p>` : ''}
        ${c.conflitos.length ? `<p class="et-aviso">⚠️ A etiqueta difere do cadastro em: ${c.conflitos.map(f => ET_ROT[f] || 'Elétrica').join(', ')}. Nada é trocado sem a sua decisão.</p>` : ''}${comum()}
        <div class="et-acoes">${r.podeEditar && (c.completar.length || c.conflitos.length) ? '<button type="button" data-a="atualizar">Atualizar cadastro com a etiqueta</button>' : ''}${r.podeVerContratos ? '<button type="button" data-a="planilha">Ver planilha do contrato</button>' : ''}${r.podeOcorrencia ? '<button type="button" data-a="ocorrencia">Abrir ocorrência</button>' : ''}<button type="button" data-a="experiencia">Registrar experiência de campo</button></div>`;
      fichaTermica(c).then(h => { if (h) corpo.querySelector('.et-acoes')?.insertAdjacentHTML('beforebegin', h); });
      corpo.onclick = async ev => {
        const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return;
        if (a === 'planilha') { await abrirPainel('contratos'); CT.sup = ''; await carregarContratosHub(); abrirPmocHub(c.clienteId); }
        else if (a === 'ocorrencia') { await irPara('CTA ARInspec', ''); }
        else if (a === 'experiencia') { abrirCaso(null); $('#cs-marca').value = r.lido.marca || ''; $('#cs-modelo').value = r.lido.modelo || ''; }
        else if (a === 'atualizar') {
          const campos = lido(), base = { registroId: r.registroId, clienteId: c.clienteId, ativoId: c.ativoId, campos };
          if (c.completar.length && !confirm(`Completar o cadastro de ${c.tag} com os dados da etiqueta (campos vazios): ${c.completar.map(f => (ET_ROT[f] || 'Elétrica') + ' = ' + (campos[f] || '')).join('; ')}?`)) return;
          try {
            let res = await api('/api/etiqueta/confirmar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...base, sobrescrever: [] }) });
            const ok = [];
            for (const x of res.conflitos) if (confirm(`${ET_ROT[x.campo] || 'Elétrica'}: o cadastro tem "${x.atual}" e a etiqueta diz "${x.etiqueta}". Substituir pelo da etiqueta?`)) ok.push(x.campo);
            if (ok.length) res = await api('/api/etiqueta/confirmar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...base, sobrescrever: ok }) });
            toast(res.aplicados.length || ok.length ? 'Cadastro atualizado. Ficou registrado quem confirmou e a foto de origem.' : 'Nada foi alterado no cadastro.');
          } catch (e) { toast(e.message); }
        }
      };
    };
    if (r.status === 'identificado') ativo(r.candidatos[0]);
    else if (r.status === 'varios') {
      corpo.innerHTML = `<h4>Vários ativos possíveis. Qual é este?</h4>${r.candidatos.map((c, i) => `<button type="button" class="et-cand" data-i="${i}"><b>${esc(c.cliente)}</b> · ${esc(c.unidade) || '—'} · ${esc(c.tag)}<br><span class="mut">${esc(c.marca)} ${esc(c.modelo)} · série ${esc(c.serie) || 'não cadastrada'}</span></button>`).join('')}${comum()}`;
      corpo.onclick = ev => { const b = ev.target.closest('[data-i]'); if (b) ativo(r.candidatos[+b.dataset.i]); };
    } else {
      corpo.innerHTML = `<p>Não encontrei este equipamento nos contratos.</p>${comum()}<div class="et-acoes">${r.podeEditar && !r.semAcesso ? '<button type="button" data-a="cadastrar">Cadastrar em um contrato</button>' : ''}<button type="button" data-a="experiencia">Registrar experiência de campo</button></div>`;
      corpo.onclick = async ev => {
        const a = ev.target.closest('[data-a]')?.dataset.a;
        if (a === 'experiencia') { abrirCaso(null); $('#cs-marca').value = r.lido.marca || ''; $('#cs-modelo').value = r.lido.modelo || ''; }
        if (a !== 'cadastrar') return;
        let cts; try { cts = (await api('/api/hub/pmoc-contratos')).contratos; } catch (e) { return toast(e.message); }
        corpo.querySelector('.et-acoes').insertAdjacentHTML('beforebegin', `<div class="et-form"><select id="et-ct">${cts.map(c => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select><input id="et-un" placeholder="Unidade / área"><input id="et-tag" placeholder="Tag do equipamento *"><button type="button" id="et-ok">Confirmar cadastro</button></div>`);
        corpo.querySelector('#et-ok').onclick = async () => {
          const tag = corpo.querySelector('#et-tag').value.trim(); if (!tag) return toast('Informe a tag.');
          if (!confirm(`Cadastrar ${tag} no contrato escolhido com os dados da etiqueta?`)) return;
          try { await api('/api/etiqueta/cadastrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ registroId: r.registroId, clienteId: corpo.querySelector('#et-ct').value, unidade: corpo.querySelector('#et-un').value, tag, campos: lido() }) }); toast('Equipamento cadastrado no contrato.'); } catch (e) { toast(e.message); }
        };
      };
    }
  }
  const lerEquip = () => { try { return JSON.parse(localStorage.getItem('cta_equip') || '{}'); } catch { return {}; } };
  let modoConversa = false, ocupado = false, iniciado = false;

  // ---------- sessão (login) ----------
  const guardar = {
    ler: k => { try { return localStorage.getItem(k); } catch { return null; } },
    salvar: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
  };
  let token = guardar.ler('sat_token');
  let VOZ = guardar.ler('sat_voz') === 'f' ? 'f' : 'm';
  // m = masculina (padrão), f = feminina
  let projetosHub = [];   // módulos do CTA HUB
  let moduloAberto = null; // módulo com app próprio aberto em tela cheia (ex.: screen)
  let NOME = '';   // primeiro nome de quem está usando
  if (!token || token === 'undefined' || token === 'null' || !token.includes('.')) token = null;
  // Endereço do servidor: o que o usuário configurou na tela de login, ou o padrão do config.js
  let API = (guardar.ler('sat_servidor') || CFG.servidor || '').trim().replace(/\/$/, '');
  if (/^https?:\/\/localhost$/i.test(API) && CFG.servidor) { API = CFG.servidor; guardar.salvar('sat_servidor', API); }
  // Endereço antigo do servidor → novo endereço oficial
  if (/\/\/sat-arpol\.onrender\.com$/i.test(API)) { API = 'https://cta-arpol.onrender.com'; guardar.salvar('sat_servidor', API); }

  // ---------- comunicação com o servidor ----------
  async function api(caminho, opcoes = {}) {
    const r = await fetch(API + caminho, {
      ...opcoes,
      headers: { ...(opcoes.headers || {}), ...(token ? { authorization: 'Bearer ' + token } : {}) },
    });
    const ehJson = (r.headers.get('content-type') || '').includes('application/json');
    if (!ehJson) throw new Error('O endereço do servidor está incorreto. Toque em ⚙ > Sair da conta e corrija em "Servidor".');
    const dados = await r.json().catch(() => ({}));
    if (r.status === 401 && dados.login) { sair(dados.erro); throw new Error(dados.erro); }
    if (r.status === 403 && dados.trocarSenha) { abrirSenha(true); throw new Error(dados.erro); }
    if (!r.ok) throw Object.assign(new Error(dados.erro || `Falha de conexão (${r.status})`), { status: r.status });
    return dados;
  }

  async function verificarServidor() {
    const st = $('#status');
    try {
      const d = await api('/api/status');
      if (d.nome !== 'S.A.T') throw new Error();
      st.className = 'status on'; st.title = 'Online';
    }
    catch { st.className = 'status off'; st.title = 'Sem conexão com o servidor'; }
    const sh = $('#status-hub'); sh.className = st.className; sh.title = st.title;
  }

  // Na versão web (navegador), a tela de login oferece os instaladores do Windows e do Android
  function prepararDownloads() {
    if (NATIVO || ELECTRON || !location.protocol.startsWith('http')) return;
    const base = location.origin; // o próprio servidor que entregou a página
    $('#baixar-windows').href = base + '/baixar/windows';
    $('#baixar-android').href = base + '/baixar/android';
    $('#baixar-apps').classList.remove('oculto');
    fetch(base + '/baixar/versao').then(r => r.json()).then(v => { if (v.rotulo) $('#baixar-versao').textContent = '· ' + v.rotulo; }).catch(() => {});
  }
  function mostrarLogin(msg = '') {
    prepararDownloads();
    document.body.classList.remove('iniciando');
    $('#tela-login').classList.remove('oculto');
    $('#login-servidor').value = API;
    if (!API && !NATIVO && location.protocol.startsWith('http')) API = location.origin; // aberto pelo navegador no próprio servidor
    if (!API) $('#campo-servidor').classList.remove('oculto');
    $('#login-erro').textContent = msg;
    setTimeout(() => $('#login-usuario').focus(), 100);
  }

  function sair(msg) {
    if (token) { try { fetch(API + '/api/ping?saindo=1', { headers: { authorization: 'Bearer ' + token }, keepalive: true }).catch(() => {}); } catch {} }
    alternarConversa(false);
    document.body.dataset.logado = 'nao'; if (DT.ativo) cancelarDitado(); fecharMic(); atualizarFab();
    if (RT.ativo) encerrarTempoReal();
    FLUT.ligado = false;
    token = null; guardar.salvar('sat_token', null);
    $('#modal-sobre').classList.add('oculto');
    $('#tela-hub').classList.add('oculto');
    $('#tela-modulo').classList.add('oculto'); $('#modulo-frame').src = 'about:blank'; moduloAberto = null;
    $('#tela-painel').classList.add('oculto'); $('#tela-supply').classList.add('oculto'); $('#tela-team').classList.add('oculto'); $('#tela-feedback').classList.add('oculto'); $('#tela-activemind').classList.add('oculto'); $('#tela-tst').classList.add('oculto'); $('#tst-conteudo').innerHTML = '';
    LAYOUT.editando = false; $('#hub-layout-barra').classList.add('oculto'); $('#hub-grade').classList.remove('editando');
    souCliente = false; document.body.classList.remove('perfil-cliente'); document.querySelectorAll('[data-versao]').forEach(el => { el.textContent = rotulo(VERSAO); });
    mostrarLogin(msg || '');
  }

  async function entrar(e) {
    e.preventDefault();
    const botao = e.submitter || $('#form-login button'); botao.disabled = true;
    $('#login-erro').textContent = '';
    const end = $('#login-servidor').value.trim().replace(/\/$/, '');
    if (end) { API = /^https?:\/\//i.test(end) ? end : 'https://' + end; guardar.salvar('sat_servidor', API); }
    try {
      const r = await fetch(API + '/api/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ usuario: $('#login-usuario').value, senha: $('#login-senha').value }),
      });
      if (!(r.headers.get('content-type') || '').includes('application/json'))
        throw new Error('Esse endereço não é um servidor do CTA. Confira o campo "Servidor".');
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro || 'Não foi possível entrar.');
      if (!d.token) throw new Error('Resposta inválida do servidor. Confira o campo "Servidor".');
      token = d.token; guardar.salvar('sat_token', token);
      $('#login-senha').value = '';
      $('#tela-login').classList.add('oculto');
      iniciar(d);
    } catch (err) {
      $('#login-erro').textContent = /fetch|network/i.test(err.message) ? 'Sem conexão com o servidor. Confira o endereço em "Servidor".' : err.message;
      $('#campo-servidor').classList.remove('oculto');
    } finally { botao.disabled = false; }
  }

  // ---------- mensagens ----------
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function formatar(texto) {
    // Markdown simples: negrito, listas e parágrafos
    const linhas = esc(texto).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split('\n');
    let html = '', lista = null;
    for (const l of linhas) {
      const num = l.match(/^\s*\d+[.)]\s+(.*)/), bul = l.match(/^\s*[-•*]\s+(.*)/);
      const tipo = num ? 'ol' : bul ? 'ul' : null;
      if (tipo !== lista) { if (lista) html += `</${lista}>`; if (tipo) html += `<${tipo}>`; lista = tipo; }
      if (tipo) html += `<li>${(num || bul)[1]}</li>`;
      else if (l.trim()) html += `<p>${l}</p>`;
    }
    return html + (lista ? `</${lista}>` : '');
  }

  function cardVideo(v) {
    const a = document.createElement('a');
    a.className = 'card-video';
    a.href = '#';
    const interno = v.tipo === 'interno';
    a.innerHTML = `<div class="play" ${v.miniatura ? `style="background-image:url('${esc(v.miniatura)}')"` : ''}>
        <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></div>
      <div><div class="t">${esc(v.titulo || 'Vídeo')}</div>
      <div class="d">${esc([v.marca, v.modelo, v.categoria].filter(Boolean).join(' · '))}</div>
      ${interno ? '<div class="cadeado">🔒 Exclusivo CTA</div>' : ''}</div>`;
    a.addEventListener('click', e => { e.preventDefault(); interno ? abrirVideo(v) : abrirLink(v.url); });
    return a;
  }

  async function abrirVideo(v) {
    try {
      pararFala();
      const { player } = await api('/api/videos/' + encodeURIComponent(v.id) + '/assistir');
      $('#video-titulo').textContent = v.titulo || 'Vídeo';
      $('#video-frame').src = API + player;
      $('#modal-video').classList.remove('oculto');
    } catch (e) { adicionar('sat', 'Não consegui abrir o vídeo: ' + e.message, { erro: true }); }
  }
  function fecharVideo() { $('#video-frame').src = 'about:blank'; $('#modal-video').classList.add('oculto'); }

  function abrirLink(url) {
    if (NATIVO && cap.Plugins.Browser) cap.Plugins.Browser.open({ url });
    else window.open(url, '_blank');
  }

  function adicionar(quem, texto, extras = {}) {
    const div = document.createElement('div');
    div.className = `msg ${quem}${extras.erro ? ' erro' : ''}`;
    texto = String(texto ?? '');
    div.innerHTML = quem === 'usuario' ? esc(texto) : formatar(texto);
    if (extras.fontes?.length) {
      const f = document.createElement('div'); f.className = 'fontes';
      const icone = { video: '🎬', audio: '🎙️', nota: '📝', caso: '✅', web: '🌐' };
      f.classList.add('oculto');
      f.innerHTML = extras.fontes.map((x, i) => {
        const onde = x.pagina ? ' · p.' + x.pagina : x.inicio_seg != null ? ` · ${Math.floor(x.inicio_seg / 60)}:${String(x.inicio_seg % 60).padStart(2, '0')}` : '';
        const rotulo = `${icone[x.tipo] || '📄'} ${esc(String(x.arquivo).replace(/\.(md|txt)$/i, ''))}${onde}`;
        return x.link ? `<span class="fonte link" data-i="${i}">${rotulo} · Abrir ↗</span>` : `<span class="fonte">${rotulo}</span>`;
      }).join('');
      f.querySelectorAll('.fonte.link').forEach(el => el.addEventListener('click', () => abrirLink(extras.fontes[el.dataset.i].link)));
      const ver = document.createElement('button');
      ver.className = 'fontes-toggle'; ver.textContent = 'ⓘ Ver fontes';
      ver.addEventListener('click', () => { const ab = f.classList.toggle('oculto'); ver.textContent = ab ? 'ⓘ Ver fontes' : 'ⓘ Ocultar fontes'; });
      div.appendChild(ver);
      div.appendChild(f);
    }
    if (extras.assistir?.length) {
      const a = document.createElement('div'); a.className = 'assistir-msg';
      extras.assistir.forEach(x => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-assistir';
        const min = x.inicio_seg != null ? ` · a partir de ${Math.floor(x.inicio_seg / 60)}:${String(x.inicio_seg % 60).padStart(2, '0')}` : '';
        b.textContent = `${x.tipo === 'audio' ? '🎧 Ouvir' : '▶️ Assistir'}: ${String(x.titulo || 'vídeo').replace(/\.(mp4|mov|m4v|webm|mkv|avi|mp3|m4a|wav)$/i, '')}${min}`;
        b.addEventListener('click', () => abrirLink(x.link));
        a.appendChild(b);
      });
      div.appendChild(a);
    }
    if (extras.videos?.length) {
      const v = document.createElement('div'); v.className = 'videos-msg';
      extras.videos.forEach(x => v.appendChild(cardVideo(x)));
      div.appendChild(v);
    }
    $('#mensagens').appendChild(div);
    div.scrollIntoView({ behavior: 'smooth', block: 'end' });
    return div;
  }

  // ---------- 📝 Editar arquivo de texto com a IA ----------
  // Abre o arquivo do aparelho, manda conteúdo + pedido para a OpenAI (pelo servidor) e substitui o original pelo texto editado.
  // Com a API de arquivos do navegador (Chrome, Edge, app do Windows) grava no próprio arquivo; sem ela, baixa um arquivo novo.
  const ARQ = { handle: null, nome: '', original: '', editado: '', substituido: false };
  const podeGravar = () => typeof window.showOpenFilePicker === 'function';
  function lerComoTexto(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\ufeff/, ''); }
    catch { return new TextDecoder('windows-1252').decode(buf); } // arquivos antigos do Bloco de Notas
  }
  // partes liberadas pelo CTA Administrador no cadastro (ia-arquivos, ia-impl, ia-conhec, ia-avisos, ia-cracha)
  const PARTES_IA = { arquivos: '📄 Arquivo do aparelho', impl: '🏗️ Projeto de implantação', conhec: '📚 Base de conhecimento', avisos: '📣 Reuniões e Ações', cracha: '🪪 Cartão de identificação' };
  const ALVO_IA = { impl: 'Projeto', conhec: 'Documento da base', avisos: 'Reunião ou ação / providência', cracha: 'Pessoa' };
  const EDIA = { partes: [], parte: 'arquivos', prev: null };
  async function carregarPartesIA() {
    try { EDIA.partes = (await api('/api/ia-editar/partes')).partes || []; } catch { EDIA.partes = []; }
    $('#btn-editar-arq').classList.toggle('oculto', !EDIA.partes.length);
    return EDIA.partes;
  }
  async function trocarParteIA(parte, alvoTexto = '') {
    EDIA.parte = parte; EDIA.prev = null;
    document.querySelectorAll('[data-parte-ia]').forEach(b => b.classList.toggle('ativo', b.dataset.parteIa === parte));
    const arq = parte === 'arquivos';
    $('#arq-escolha').classList.toggle('oculto', !arq); $('#arq-alvo-rot').classList.toggle('oculto', arq);
    $('#arq-resultado').classList.add('oculto'); $('#arq-campos-res').classList.add('oculto'); $('#arq-msg').textContent = ''; $('#arq-msg').classList.remove('erro');
    $('#arq-editar').textContent = arq ? '✨ Editar com IA' : '✨ Preparar alteração';
    $('#arq-pedido-rot').textContent = arq ? 'O que fazer no arquivo' : 'O que mudar';
    if (arq) { $('#arq-editar').disabled = !ARQ.original; return; }
    $('#arq-alvo-nome').textContent = ALVO_IA[parte]; $('#arq-alvo').innerHTML = '<option>Carregando…</option>'; $('#arq-editar').disabled = true;
    try {
      const lista = (await api('/api/ia-editar/alvos?parte=' + parte)).alvos || [];
      const t = semAcento(alvoTexto || '');
      const achado = t && lista.find(x => t.includes(semAcento(x.nome).replace(/\s*\(.*$/, '').replace(/^[^a-z0-9]+/, '').slice(0, 40)));
      $('#arq-alvo').innerHTML = lista.map(x => `<option value="${esc(x.id)}" ${achado && achado.id === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('') || '<option value="">Nada disponível</option>';
      $('#arq-editar').disabled = !lista.length;
    } catch (e) { $('#arq-msg').textContent = e.message; $('#arq-msg').classList.add('erro'); }
  }
  $('#arq-partes').addEventListener('click', e => { const b = e.target.closest('[data-parte-ia]'); if (b) trocarParteIA(b.dataset.parteIa); });
  $('#arq-alvo').addEventListener('change', () => { $('#arq-campos-res').classList.add('oculto'); });
  async function prepararCamposIA() {
    const msg = $('#arq-msg'), bt = $('#arq-editar'), pedido = $('#arq-pedido').value.trim();
    if (!pedido) { msg.textContent = 'Escreva o que mudar.'; msg.classList.add('erro'); return; }
    bt.disabled = true; msg.classList.remove('erro');
    const t0 = Date.now(), rel = setInterval(() => { msg.textContent = `✨ A IA está preparando… ${Math.round((Date.now() - t0) / 1000)} s`; }, 500);
    try {
      const r = await api('/api/ia-editar/preparar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ parte: EDIA.parte, id: $('#arq-alvo').value, pedido }) });
      EDIA.prev = r;
      $('#arq-campos-resumo').innerHTML = `<b>${esc(r.titulo)}</b> · ${esc(r.resumo || '')}${r.campos.length ? ` · ${r.campos.length} campo(s) mudam; confira e ajuste antes de salvar.` : ''}`;
      $('#arq-campos').innerHTML = r.campos.map((c, i) => `<div class="arq-campo"><label class="arq-campo-cab"><input type="checkbox" data-ci="${i}" checked> ${esc(c.rotulo)}</label>
        ${c.antes ? `<div class="arq-campo-antes">${esc(c.antes)}</div>` : '<div class="arq-campo-antes vazio">(vazio)</div>'}
        <textarea data-cv="${i}" rows="${Math.min(12, Math.max(2, Math.ceil(c.depois.length / 90)))}">${esc(c.depois)}</textarea></div>`).join('') || '<div class="vazio">A IA não propôs mudanças. Reformule o pedido.</div>';
      $('#arq-campos-salvar').disabled = !r.campos.length;
      $('#arq-campos-res').classList.remove('oculto'); msg.textContent = '';
    } catch (e) { msg.textContent = e.message; msg.classList.add('erro'); }
    finally { clearInterval(rel); bt.disabled = false; }
  }
  $('#arq-campos-salvar').addEventListener('click', async () => {
    const msg = $('#arq-msg'), r = EDIA.prev; if (!r) return;
    const campos = {};
    r.campos.forEach((c, i) => { if ($(`[data-ci="${i}"]`).checked) campos[c.chave] = $(`[data-cv="${i}"]`).value; });
    if (!Object.keys(campos).length) { msg.textContent = 'Marque pelo menos um campo.'; msg.classList.add('erro'); return; }
    try {
      const s = await api('/api/ia-editar/salvar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ parte: r.parte, id: r.id, campos }) });
      msg.classList.remove('erro'); msg.textContent = `✅ Salvo (${s.salvos} campo${s.salvos > 1 ? 's' : ''}).`; $('#arq-campos-salvar').disabled = true;
    } catch (e) { msg.textContent = e.message; msg.classList.add('erro'); }
  });
  $('#ia-testar').addEventListener('click', async () => {
    const out = $('#ia-prov-res'); out.textContent = 'Testando…';
    try {
      const r = await api('/api/ia/diagnostico'), g = r.google || {}, rx = r.reindexacao || {};
      out.innerHTML = `<b>IA em uso:</b> ${esc(r.provedor)}${g.tipo ? ` · ${esc(g.tipo)}` : ''}` +
        (g.modelos ? `<br>Texto: <code>${esc(g.modelos.texto)}</code> · Voz: <code>${esc(g.modelos.voz)}</code> · Fala: <code>${esc(g.modelos.fala)}</code> · Busca: <code>${esc(g.modelos.vetor)}</code>` : '') +
        (g.teste ? '<br>✅ A chave respondeu.' : '') + (g.erroTeste || r.erro ? `<br>⚠️ ${esc(g.erroTeste || r.erro)}` : '') +
        ((r.ultimosErros || []).length ? '<br><b>Últimos erros da IA:</b><br>' + r.ultimosErros.slice(0, 6).map(x => `• ${esc(new Date(x.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))} · ${esc(x.provedor)} ${esc(x.status || '')} ${esc(x.extra || '')}: ${esc(x.motivo)}`).join('<br>') : '<br>Nenhum erro da IA desde que o servidor iniciou.') +
        (rx.rodando ? `<br>⏳ Reindexando os manuais: ${rx.feitos} trechos…` : rx.erro ? `<br>⚠️ Reindexação: ${esc(rx.erro)}` : '');
    } catch (e) { out.textContent = e.message; }
  });
  async function abrirEditorArquivo(pedido = '', parte = '', alvo = '') {
    const partes = EDIA.partes.length ? EDIA.partes : await carregarPartesIA();
    if (!partes.length) { dialogo({ titulo: '📝 Editar com IA', texto: 'A edição com IA não está liberada no seu cadastro. Peça ao CTA Administrador.', botoes: [['ok', 'OK', 'primario']] }); return; }
    if (parte && !partes.includes(parte)) { dialogo({ titulo: '📝 Editar com IA', texto: `A edição com IA de <b>${esc(PARTES_IA[parte] || parte)}</b> não está liberada no seu cadastro. Peça ao CTA Administrador.`, botoes: [['ok', 'OK', 'primario']] }); return; }
    $('#arq-partes').innerHTML = partes.map(p => `<button type="button" data-parte-ia="${p}">${PARTES_IA[p]}</button>`).join('');
    $('#arq-partes').classList.toggle('oculto', partes.length < 2);
    trocarParteIA(parte || (partes.includes(EDIA.parte) ? EDIA.parte : partes[0]), alvo || pedido);
    if (pedido) $('#arq-pedido').value = pedido;
    $('#arq-resultado').classList.add('oculto'); $('#arq-msg').textContent = ''; $('#arq-msg').classList.remove('erro');
    $('#arq-substituir').textContent = podeGravar() ? '💾 Substituir o arquivo original' : '💾 Salvar arquivo editado';
    $('#modal-arq').classList.remove('oculto');
    setTimeout(() => (ARQ.original ? $('#arq-pedido') : $('#arq-escolher')).focus(), 50);
  }
  async function carregarArquivo(arquivo, handle) {
    if (arquivo.size > 1.5e6) throw new Error('Arquivo grande demais (máximo 1,5 MB de texto).');
    const texto = lerComoTexto(await arquivo.arrayBuffer());
    if (/\u0000/.test(texto.slice(0, 2000))) throw new Error('Este arquivo não é de texto (parece binário). Use .txt, .csv, .md…');
    Object.assign(ARQ, { handle: handle || null, nome: arquivo.name, original: texto, editado: '', substituido: false });
    $('#arq-nome').textContent = `${arquivo.name} · ${texto.length.toLocaleString('pt-BR')} caracteres`;
    $('#arq-editar').disabled = false; $('#arq-resultado').classList.add('oculto'); $('#arq-msg').textContent = '';
  }
  $('#btn-editar-arq').addEventListener('click', () => abrirEditorArquivo());
  $('#arq-escolher').addEventListener('click', async () => {
    try {
      if (podeGravar()) {
        const [h] = await window.showOpenFilePicker({ multiple: false, types: [{ description: 'Arquivos de texto', accept: { 'text/plain': ['.txt', '.md', '.csv', '.tsv', '.log', '.ini', '.cfg', '.srt', '.vtt'], 'application/json': ['.json'], 'text/html': ['.html', '.htm'], 'text/xml': ['.xml'] } }], excludeAcceptAllOption: false });
        await carregarArquivo(await h.getFile(), h);
      } else $('#arq-input').click();
    } catch (e) { if (e.name !== 'AbortError') { $('#arq-msg').textContent = e.message; $('#arq-msg').classList.add('erro'); } }
  });
  $('#arq-input').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { await carregarArquivo(f, null); } catch (er) { $('#arq-msg').textContent = er.message; $('#arq-msg').classList.add('erro'); } });
  $('#arq-editar').addEventListener('click', async () => {
    if (EDIA.parte !== 'arquivos') return prepararCamposIA();
    const msg = $('#arq-msg'), bt = $('#arq-editar'), pedido = $('#arq-pedido').value.trim();
    if (!pedido) { msg.textContent = 'Escreva o que fazer no arquivo.'; msg.classList.add('erro'); return; }
    bt.disabled = true; msg.classList.remove('erro');
    const t0 = Date.now(), rel = setInterval(() => { msg.textContent = `✨ A IA está editando… ${Math.round((Date.now() - t0) / 1000)} s`; }, 500);
    try {
      const r = await api('/api/editar-texto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: ARQ.nome, texto: ARQ.original, pedido }) });
      ARQ.editado = r.texto;
      $('#arq-antes').value = ARQ.original; $('#arq-depois').value = r.texto;
      const a = ARQ.original.split('\n'), b = r.texto.split('\n'), sa = new Set(a), sb = new Set(b);
      const mud = b.filter(l => !sa.has(l)).length, rem = a.filter(l => !sb.has(l)).length;
      $('#arq-resumo').innerHTML = r.texto === ARQ.original ? 'A IA não mudou nada no arquivo.' : `<b>${mud}</b> linha(s) nova(s) ou alterada(s) · <b>${rem}</b> linha(s) removida(s) ou trocada(s) · confira ao lado antes de substituir.`;
      $('#arq-resultado').classList.remove('oculto'); $('#arq-desfazer').disabled = true; msg.textContent = '';
    } catch (e) { msg.textContent = e.message; msg.classList.add('erro'); }
    finally { clearInterval(rel); bt.disabled = false; }
  });
  const baixarArquivo = (nome, texto) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' })); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); };
  async function gravarNoArquivo(texto) {
    if (ARQ.handle.queryPermission && (await ARQ.handle.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await ARQ.handle.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Sem permissão para gravar no arquivo.');
    const w = await ARQ.handle.createWritable(); await w.write(texto); await w.close();
  }
  $('#arq-substituir').addEventListener('click', async () => {
    const msg = $('#arq-msg'), texto = $('#arq-depois').value;
    try {
      if (ARQ.handle) { await gravarNoArquivo(texto); ARQ.substituido = true; $('#arq-desfazer').disabled = false; msg.classList.remove('erro'); msg.textContent = `✅ ${ARQ.nome} foi substituído pelo texto editado. Se precisar, use ↩️ Desfazer.`; }
      else { baixarArquivo(ARQ.nome, texto); msg.classList.remove('erro'); msg.textContent = `✅ Arquivo editado baixado como ${ARQ.nome}. Neste aparelho o navegador não deixa gravar no original: substitua o antigo pelo baixado.`; }
    } catch (e) { msg.textContent = 'Não consegui gravar: ' + e.message; msg.classList.add('erro'); }
  });
  $('#arq-desfazer').addEventListener('click', async () => {
    try { await gravarNoArquivo(ARQ.original); ARQ.substituido = false; $('#arq-desfazer').disabled = true; $('#arq-msg').textContent = `↩️ ${ARQ.nome} voltou ao texto original.`; }
    catch (e) { $('#arq-msg').textContent = 'Não consegui desfazer: ' + e.message; $('#arq-msg').classList.add('erro'); }
  });
  $('#arq-baixar').addEventListener('click', () => { const p = ARQ.nome.lastIndexOf('.'); baixarArquivo(p > 0 ? ARQ.nome.slice(0, p) + '_editado' + ARQ.nome.slice(p) : ARQ.nome + '_editado.txt', $('#arq-depois').value); });
  const RX_EDITAR_ARQ = /\b(edit|corrig|corrij|revis|reescrev|reformul|traduz|resum|ajust|melhor|format|padroniz|substitu|troqu|alter)\w*\b[^.?!]{0,80}\b(arquivo|documento|texto|txt)\b|\b(arquivo|documento)\b[^.?!]{0,40}\b(edit|corrig|corrij|revis|reescrev|traduz|resum|ajust)/i;

  // ----- Ligar para uma pessoa do CTA: acha pelo nome (lista do CTA Team › Crachás) e abre o WhatsApp dela -----
  const RX_LIGAR = /^(?:(?:ok|bot|cyberbot|one|ona|por favor|pode|poderia|consegue|quero|preciso|vou|gostaria de|queria)[,\s]+)*(?:(?:lig(?:ar|a|ue)|chama(?:r)?|chame|telefon(?:ar|a|e)|(?:fa(?:z|ça|zer|ca)|realiz(?:ar|e))\s+(?:uma\s+)?(?:liga[cç][aã]o|chamada))|(?:uma\s+)?(?:liga[cç][aã]o|chamada))\s+(?:de\s+voz\s+)?(?:para|pra|pro)\s+(?:o\s+|a\s+)?(.+?)(?:\s+(?:no|pelo|via|por)\s+(?:o\s+)?(?:whats?\s?app|zap|telefone|celular))?[.!?]*$/i;
  const RX_CHAMAR = /^(?:(?:ok|bot|cyberbot|one|ona|por favor|pode|poderia|consegue|quero|preciso|vou|gostaria de|queria)[,\s]+)*(?:chama(?:r)?|chame|telefon(?:ar|a|e))\s+(?:o\s+|a\s+)(.+?)(?:\s+(?:no|pelo|via|por)\s+(?:o\s+)?(?:whats?\s?app|zap|telefone|celular))?[.!?]*$/i;
  // tira o nome do bot da frase ("Cyber bot, liga para o João") e acha o pedido de ligação; devolve só o nome da pessoa
  function acharPedidoLigar(texto) {
    const limpo = semAcento(texto).replace(new RegExp(BOT_FALADO, 'g'), ' ').replace(/^[\s,.!?-]+/, '').trim();
    const m = RX_LIGAR.exec(limpo) || RX_CHAMAR.exec(limpo);
    return m ? m[1].trim() : null;
  }
  const LIG = { chave: '', em: 0 };   // evita abrir duas vezes o mesmo pedido (voz direta + ferramenta da IA)
  async function ligarPara(nome, voz) {
    const chave = semAcento(nome).trim();
    if (chave && chave === LIG.chave && Date.now() - LIG.em < 8000) return { ok: true, repetido: true, aberto: true };
    const lista = (await pessoasCracha()).filter(p => p.celular || p.nome);
    const achou = acharColaborador(nome, lista);
    let aviso = '', alvo = null;
    if (!lista.length) aviso = 'Não consegui consultar os colaboradores: sua conta precisa da aba Cartões de identificação liberada no CTA Team.';
    else if (!achou.melhor) aviso = `Não encontrei "${String(nome).trim()}" nos cadastros. Diga o nome como está no CTA.`;
    else if (achou.outros.length) aviso = `Achei mais de uma pessoa: ${[achou.melhor, ...achou.outros].map(p => p.nome).join(', ')}. Diga o nome completo.`;
    else if (!crLinkWa(achou.melhor.celular)) aviso = `${achou.melhor.nome} não tem celular (WhatsApp) cadastrado.`;
    else alvo = achou.melhor;
    if (!alvo) { adicionar('sat', aviso); if (voz) mostrarBalao(aviso); return { ok: false, aviso }; }
    LIG.chave = chave; LIG.em = Date.now();
    const link = crLinkWa(alvo.celular), fone = formatarCel(String(alvo.celular).replace(/\D/g, ''));
    let aberto = true;
    try { if (NATIVO && cap?.Plugins?.Browser) cap.Plugins.Browser.open({ url: link }); else aberto = !!window.open(link, '_blank'); } catch { aberto = false; }
    // sem toque na tela (voz) o navegador do celular bloqueia janela nova: nele, vai direto para o link do WhatsApp
    if (!aberto && /Android|iPhone|iPad/i.test(navigator.userAgent)) { aberto = true; setTimeout(() => { window.location.href = link; }, 400); }
    if (voz) mostrarBalao(aberto ? `Abrindo o WhatsApp de ${alvo.nome}…` : `Toque na conversa para ligar para ${alvo.nome}.`);
    const bolha = adicionar('sat', aberto ? `Abri o WhatsApp de ${alvo.nome}, ${fone}. Toque no ícone 📞 no topo da conversa para ligar.`
      : `O navegador bloqueou a abertura automática. Toque num botão abaixo para ligar para ${alvo.nome}, ${fone}.`);
    const caixa = document.createElement('div'); caixa.className = 'assistir-msg';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-assistir'; b.textContent = `📞 Ligar para ${alvo.nome} pelo WhatsApp`;
    b.addEventListener('click', () => abrirLink(link));
    const t = document.createElement('button'); t.type = 'button'; t.className = 'btn-assistir'; t.textContent = `📱 Ligar normal (telefone) para ${alvo.nome}`;
    t.addEventListener('click', () => { window.location.href = 'tel:+' + link.replace(/\D/g, ''); });
    caixa.appendChild(b); caixa.appendChild(t); bolha.appendChild(caixa);
    return { ok: true, pessoa: alvo.nome, aberto };
  }

  let veioDaVoz = false;
  async function perguntar(texto, daVoz = false) {
    veioDaVoz = daVoz;
    texto = texto.trim();
    if (!texto || ocupado) return;
    ocupado = true;
    pararFala();
    adicionar('usuario', texto);
    // "corrige meu arquivo de texto…": abre a janela para escolher o arquivo, já com o pedido
    const parteTexto = /\bcrach|\bcart[aã]o de identifica|\bmeu (celular|telefone|nome)\b/i.test(texto) ? 'cracha' : /\b(premissa|atividade|cronograma|projeto|implanta)/i.test(texto) ? 'impl'
      : /\b(reuni|a[cç][aã]o|provid[eê]ncia|aviso|pauta)/i.test(texto) ? 'avisos' : /\b(conhecimento|procedimento|nota da base|manual)/i.test(texto) ? 'conhec' : /arquivo|documento|\btxt\b/i.test(texto) ? 'arquivos' : '';
    if (parteTexto && /\b(edit|corrig|corrij|revis|reescrev|reformul|traduz|resum|ajust|melhor|format|padroniz|substitu|troqu|troc|alter|mud[ae]|atualiz|acrescent|inclu|adicion)\w*/i.test(texto)) {
      abrirEditorArquivo(texto, parteTexto, texto);
      adicionar('sat', 'Abri a janela de edição: escolha o arquivo, confira o pedido e toque em ✨ Editar com IA. Antes de substituir o original, você vê como ficou.');
      ocupado = false; return;
    }
    if (fecharCrachaSePedir(texto)) { adicionar('sat', 'Fechado.'); ocupado = false; return; }
    // "ligar para o João" (também "quero ligar pro João", "liga pra Maria no zap"): abre o WhatsApp da pessoa + botão de ligação normal
    const nomeLigar = acharPedidoLigar(texto);
    if (nomeLigar) { await ligarPara(nomeLigar, veioDaVoz); ocupado = false; return; }
    // "mostra a matriz de 15 dias", "primeiro quadrante", "quadro de 60 dias": quadrante ampliado na tela
    const tq = semAcento(texto);
    if (/eisenhower|aisenhower|\bmatriz\b|\bquadrante/.test(tq) || (/\bquadro\b/.test(tq) && eisQuadranteDe(texto) && /\b(dias|primeiro|segundo|terceiro|quarto|ultimo|superior|inferior|um|dois|tres|quatro|[1-4])\b/.test(tq) && !/eletric|comando|distribui|forca/.test(tq))) {
      const r = await mostrarQuadrante(texto);
      adicionar('sat', r.ok ? r.resumo : 'Não consegui: ' + r.motivo + '.');
      ocupado = false; return;
    }
    // "mostra o crachá do João" ou só o nome de um colaborador: crachá ampliado na tela
    // comandos do administrador ("teste ia", "diagnostico base"…) passam direto para o servidor, sem virar busca de colaborador ("Teste" também é sobrenome)
    const cmdAdmin = /^(?:teste|diagnostico)\s+(?:ia|base)$/.test(semAcento(texto).trim().replace(/[.!?\s]+$/, ''));
    if (!cmdAdmin && (/\b(?:crach[aá]|cart[aã]o de identifica)/i.test(texto) || texto.split(/\s+/).length <= 4 && !/[?]/.test(texto))) {
      const lista = await pessoasCracha();
      const pedeCracha = /\b(?:crach[aá]|cart[aã]o de identifica)/i.test(texto), achou = acharColaborador(texto, lista);
      if (pedeCracha || achou.melhor) {
        const r = await mostrarCrachaDe(texto);
        adicionar('sat', r.ok ? `Aqui está o cartão de identificação de ${r.nome} (${r.nivel}).` : 'Registro não localizado: não encontrei esse colaborador nos cadastros.');
        ocupado = false; return;
      }
    }
    // "abre os chamados do Team", "abre cadastros desativados": o bot abre a tela/aba (respeitando o acesso)
    const mAbrir = /^(?:(?:bot|cyberbot|one)[,\s]+)?(?:abr[ae]|abrir|mostr[ae]|vai para|ir para|entr[ae] (?:no|na|em))\s+(?:o |a |os |as |no |na )?(.+?)[.!?]*$/i.exec(texto);
    if (mAbrir) {
      const alvo = mAbrir[1].trim(), partes = alvo.split(/\s+(?:dentro d[oa]|d[oa]|n[oa])\s+(?:cta\s+)?/i);
      let r = partes.length === 2 ? await irPara(partes[1], '', partes[0]) : null;
      if (!r || !r.ok || r.aviso) { const r2 = await irPara(alvo, ''); if (r2.ok || !r) r = r2; }
      if (r.ok) { adicionar('sat', `Pronto, abri ${r.opcao ? r.aberto + ' › ' + r.opcao : r.aberto}.${r.aviso ? ' (' + r.aviso + ')' : ''}`); ocupado = false; return; }
      if (/acesso|administrador|liberar/.test(r.motivo || '')) { adicionar('sat', 'Não consegui: ' + r.motivo + '.'); ocupado = false; return; }
    }
    const aguarde = adicionar('sat', '');
    aguarde.innerHTML = '<span class="digitando"><span></span><span></span><span></span></span>';
    try {
      const r = await api('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mensagem: texto, historico, voz: VOZ, canal: veioDaVoz ? 'voz' : 'texto', plataforma: plataforma(), tela: (() => { try { return lerTela(); } catch { return null; } })(), ficha: fichaConversa, equipamento: lerEquip(), imagem: fotoBot }),
      });
      aguarde.remove(); if (fotoBot) { fotoBot = null; const b = document.querySelector('#btn-foto'); if (b) { b.classList.remove('ativo'); b.title = 'Enviar foto de etiqueta ou display'; } }
      if (typeof r.resposta !== 'string') throw new Error('o servidor não enviou resposta.');
      // o bot pode navegar: linhas CLICAR:/ABRIR: no fim da resposta viram cliques na tela
      if (/^\s*(CLICAR|ABRIR)\s*:/im.test(r.resposta)) { const a = await executarAcoesBot(r.resposta); r.resposta = a.texto || (a.feitas.length ? 'Pronto.' : r.resposta); if (a.feitas.length && !a.texto) r.resposta = 'Pronto, abri ' + a.feitas.join(' › ') + '.'; }
      if (typeof r.ficha === 'string') fichaConversa = r.ficha;
      const bolha = adicionar('sat', r.resposta, r);
      if (r.confianca) { const sel = document.createElement('div'); sel.className = 'confianca ' + r.confianca; sel.textContent = r.confianca === 'com-fonte' ? '✔ Com fonte' : '⚠ Orientação geral: confirmar em campo'; bolha.appendChild(sel); }
      if (r.idMensagem) adicionarAvaliacao(bolha, r.idMensagem);
      historico.push({ role: 'user', content: texto }, { role: 'assistant', content: r.resposta });
      if (falarAtivo()) await falar(r.resposta + (r.videos?.length || r.assistir?.length ? ' O vídeo está no botão abaixo da resposta.' : ''));
    } catch (e) {
      aguarde.remove();
      adicionar('sat', 'Não consegui responder agora: ' + e.message, { erro: true });
    } finally {
      ocupado = false;
    }
    if (modoConversa) cicloConversa();
  }

  function mostrarAviso(t) {
    mostrarOuvindo(true, t);
    $('#ouvindo .ondas').style.display = 'none';
    setTimeout(() => { $('#ouvindo .ondas').style.display = ''; if (!$('#btn-mic').classList.contains('ativo')) mostrarOuvindo(false); }, 2500);
    $('#btn-mic').classList.remove('ativo');
  }

  // ---------- avaliação das respostas e casos resolvidos ----------
  function adicionarAvaliacao(bolha, id) {
    const div = document.createElement('div');
    div.className = 'avaliar';
    div.innerHTML = '<button data-v="1">👍 Ajudou</button><button data-v="-1">👎 Não ajudou</button><button data-caso>✅ Resolvi um problema</button>';
    div.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', async () => {
      div.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('marcado', x === b));
      let comentario = '';
      if (b.dataset.v === '-1') comentario = (window.prompt ? (() => { try { return prompt('O que faltou ou estava errado? (opcional)') || ''; } catch { return ''; } })() : '');
      api('/api/avaliar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, avaliacao: Number(b.dataset.v), comentario }) }).catch(() => {});
    }));
    div.querySelector('[data-caso]').addEventListener('click', () => abrirCaso(id));
    bolha.appendChild(div);
  }

  let casoMensagemId = null;
  function abrirCaso(id) {
    casoMensagemId = id || null;
    $('#form-caso').reset(); $('#caso-msg').textContent = '';
    $('#modal-caso').classList.remove('oculto');
  }
  $('#form-caso').addEventListener('submit', async e => {
    e.preventDefault();
    const v = id => $(id).value.trim();
    try {
      await api('/api/casos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        mensagem_id: casoMensagemId, marca: v('#cs-marca'), modelo: v('#cs-modelo'), equipamento: v('#cs-equipamento'),
        problema: v('#cs-problema'), causa: v('#cs-causa'), solucao: v('#cs-solucao') }) });
      $('#caso-msg').textContent = 'Obrigado! O caso foi enviado para aprovação do moderador.';
      setTimeout(() => $('#modal-caso').classList.add('oculto'), 1800);
    } catch (err) { $('#caso-msg').textContent = err.message; }
  });

  // ---------- voz: falar (texto → voz) ----------
  const falarAtivo = () => $('#chk-falar').checked || modoConversa;

  function textoParaFala(t) {
    t = String(t).replace(/Она/g, 'Ona').replace(/Он/g, 'On');
    return t.replace(/\(Fonte:[^)]*\)/gi, '').replace(/[*#_`>|]/g, '').replace(/\n+/g, '. ').replace(/\s+/g, ' ').trim();
  }

  let avisouSemVoz = false;
  async function falar(texto) {
    const t = textoParaFala(texto);
    if (!t) return;
    // Sempre a voz natural gerada pelo servidor (web, Windows e Android). A voz do navegador/Android é robotizada e NÃO é usada:
    // se o servidor falhar, tenta mais uma vez e, se continuar, fica sem falar (o texto continua na tela).
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      try { await tocarFalaServidor(t); return; }
      catch (e) { console.warn('Voz do servidor indisponível:', e.message); if (falaInterrompida) return; await new Promise(r => setTimeout(r, 800)); }
    }
    if (!avisouSemVoz) { avisouSemVoz = true; try { adicionar('sat', 'A voz natural está indisponível agora; continuo respondendo por texto. Tente de novo em instantes.', { erro: true }); } catch {} }
  }
  let falaInterrompida = false, audioAtual = null;

  async function tocarFalaServidor(texto) {
    // Divide em blocos para começar a falar mais rápido em respostas longas
    const blocos = []; let atual = '';
    for (const frase of texto.match(/[^.!?]+[.!?]*/g) || [texto]) {
      if ((atual + frase).length > 600 && atual) { blocos.push(atual); atual = ''; }
      atual += frase;
    }
    if (atual.trim()) blocos.push(atual);
    const gerar = b => fetch(API + '/api/fala', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({ texto: b, voz: VOZ }),
    }).then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'falha na voz'); return r.blob(); });
    falaInterrompida = false;
    let proximo = gerar(blocos[0]);
    for (let i = 0; i < blocos.length; i++) {
      const mp3 = await proximo;
      if (i + 1 < blocos.length) proximo = gerar(blocos[i + 1]); // já prepara o próximo enquanto toca
      if (falaInterrompida) break;
      const url = URL.createObjectURL(mp3);
      audioAtual = new Audio(url);
      await new Promise(ok => { audioAtual.onended = audioAtual.onerror = ok; audioAtual.play().catch(ok); });
      URL.revokeObjectURL(url);
      if (falaInterrompida) break;
    }
    audioAtual = null; falaInterrompida = false;
  }

  function pararFala() {
    if (audioAtual) { falaInterrompida = true; audioAtual.pause(); audioAtual = null; }
    if (NATIVO && cap.Plugins.TextToSpeech) cap.Plugins.TextToSpeech.stop().catch(() => {});
    else if ('speechSynthesis' in window && speechSynthesis.speaking) { falaInterrompida = true; speechSynthesis.cancel(); }
  }
  if ('speechSynthesis' in window) speechSynthesis.getVoices(); // pré-carrega as vozes

  // ---------- voz: ouvir (voz → texto) ----------
  function mostrarOuvindo(sim, msg = 'Ouvindo…') {
    $('#ouvindo').classList.toggle('oculto', !sim);
    $('#ouvindo-texto').textContent = msg;
    $('#btn-mic').classList.toggle('ativo', sim);
  }

  async function ouvirAndroid() {
    const SR = cap.Plugins.SpeechRecognition;
    const perm = await SR.requestPermissions();
    if (perm.speechRecognition !== 'granted') throw new Error('Permissão do microfone negada');
    try {
      const r = await SR.start({ language: CFG.idioma, maxResults: 1, partialResults: false, popup: false });
      return r?.matches?.[0] || '';
    } catch (e) {
      // Fala não reconhecida ou silêncio: não é erro, apenas não ouviu nada
      if (/no match|no speech|didn.t understand|timeout|client side|busy/i.test(String(e?.message || e))) return '';
      throw e;
    }
  }

  function ouvirNavegador() {
    return new Promise((ok, erro) => {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = new R();
      rec.lang = CFG.idioma; rec.interimResults = false; rec.maxAlternatives = 1;
      let texto = '';
      rec.onresult = e => { texto = e.results[0][0].transcript; };
      rec.onerror = e => (e.error === 'no-speech' ? ok('') : erro(new Error('Microfone: ' + e.error)));
      rec.onend = () => ok(texto);
      rec.start();
    });
  }

  // Windows (Electron): grava até detectar silêncio e envia para o servidor transcrever
  async function ouvirGravando() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const ctx = new AudioContext();
    const analisador = ctx.createAnalyser(); analisador.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analisador);
    const buf = new Uint8Array(analisador.fftSize);
    const formato = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    const gravador = new MediaRecorder(stream, formato ? { mimeType: formato } : undefined);
    const partes = [];
    gravador.ondataavailable = e => e.data.size && partes.push(e.data);
    gravador.start(250);

    await new Promise(ok => {
      const inicio = Date.now(); let ultimaVoz = Date.now(), falou = false;
      const t = setInterval(() => {
        analisador.getByteTimeDomainData(buf);
        let soma = 0; for (const v of buf) soma += (v - 128) ** 2;
        const volume = Math.sqrt(soma / buf.length);
        if (volume > 6) { ultimaVoz = Date.now(); falou = true; }
        const agora = Date.now();
        if ((falou && agora - ultimaVoz > 1400) || (!falou && agora - inicio > 7000) || agora - inicio > 30000 || pararEscuta) {
          clearInterval(t); ok();
        }
      }, 100);
    });
    await new Promise(ok => { gravador.onstop = ok; gravador.stop(); });
    stream.getTracks().forEach(t => t.stop()); ctx.close();
    if (pararEscuta) return '';
    const tipoAudio = (gravador.mimeType || 'audio/webm').split(';')[0];
    const audio = new Blob(partes, { type: tipoAudio });
    if (audio.size < 3000) return '';
    mostrarOuvindo(true, 'Entendendo…');
    const r = await api('/api/voz', { method: 'POST', headers: { 'content-type': tipoAudio }, body: audio });
    return r.texto || '';
  }
  let pararEscuta = false;

  async function ouvir() {
    pararFala();
    pararEscuta = false;
    mostrarOuvindo(true);
    try {
      // Celular: usa o mesmo reconhecimento do PC (com vocabulário técnico); se falhar, o do Android
      if (NATIVO) {
        try { return await ouvirGravando(); }
        catch (e) { console.warn('Reconhecimento do servidor indisponível, usando o do Android:', e.message); return await ouvirAndroid(); }
      }
      if (!ELECTRON && (window.SpeechRecognition || window.webkitSpeechRecognition)) return await ouvirNavegador();
      return await ouvirGravando();
    } finally {
      mostrarOuvindo(false);
    }
  }

  async function cicloConversa() {
    if (!modoConversa || ocupado) return;
    try {
      const texto = await ouvir();
      if (!modoConversa) return;
      if (/^(encerrar|parar|tchau|obrigad[oa],? (é|e) só isso)\b/i.test(texto.trim())) {
        alternarConversa(false);
        await falar('Certo, encerrando o modo conversa. Até logo!');
        return;
      }
      if (texto.trim() && RX_DESATIVAR.test(semAcento(texto))) { desativarBot(); return; }
      if (texto.trim() && RX_REGISTRAR.test(semAcento(texto))) { if (await comandoDeVoz(texto, 'conversa')) { if (modoConversa && !DT.ativo) setTimeout(cicloConversa, 300); return; } }
      if (texto.trim()) return perguntar(texto, true);
      setTimeout(cicloConversa, 300); // não ouviu nada: continua escutando
    } catch (e) {
      alternarConversa(false);
      adicionar('sat', 'Voz: ' + e.message, { erro: true });
    }
  }

  function alternarConversa(ligar = !modoConversa) {
    modoConversa = ligar;
    $('#btn-conversa').classList.toggle('ativo', ligar);
    if (ligar) cicloConversa();
    else { pararEscuta = true; pararFala(); if (NATIVO) cap.Plugins.SpeechRecognition?.stop().catch(() => {}); }
  }

  // ---------- conversa em tempo real (OpenAI Realtime via WebRTC) ----------
  const RT = { pc: null, dc: null, mic: null, audio: null, ativo: false, mudo: false, inicio: 0, ultimaAtividade: 0, relogio: null, legendaSat: null };

  function estadoConversa(texto, classe) {
    $('#conversa-estado').textContent = texto;
    $('#orbe').className = 'orbe ' + (classe || '');
    const f = $('#fab-bot'); if (f) { f.dataset.estado = RT.flutuante ? (classe || '') : ''; }
  }
  function legenda(quem, texto) {
    if (!texto) return;
    const div = document.createElement('div');
    div.className = quem === 'usuario' ? 'fala-usuario' : 'fala-sat';
    div.textContent = texto;
    // botão flutuante: a conversa é só por voz, sem transcrever o que o CyberBot fala
    $('#conversa-legenda').appendChild(div);
    div.scrollIntoView({ block: 'end' });
    return div;
  }

  // ---------- Gemini Live (Google): áudio 16 kHz para o Google, voz 24 kHz de volta ----------
  // Traduz as mensagens do Google para os mesmos eventos que a conversa já entende (os da OpenAI),
  // e os comandos da conversa (resposta de ferramenta, texto, cancelar) para o formato do Google.
  const b64DePcm = f32 => { const i16 = new Int16Array(f32.length); for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); i16[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    let bin = ''; const u8 = new Uint8Array(i16.buffer); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(bin); };
  const pcmDeB64 = b64 => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const i16 = new Int16Array(u8.buffer, 0, u8.length >> 1), f = new Float32Array(i16.length); for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 0x8000; return f; };
  function conectarGeminiLive(sess) {
    return new Promise((ok, falha) => {
      const versoes = ['v1beta', 'v1alpha'];
      let tentativa = 0, pronto = false;
      const G = { nomes: new Map(), inTxt: '', outTxt: '', falando: false, fontes: [], fim: 0, descartar: false, ouvindo: false };
      // saída (voz do bot)
      const ctxSai = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
      const ganho = ctxSai.createGain(); ganho.connect(ctxSai.destination);
      const pararVoz = () => { G.fontes.forEach(f => { try { f.stop(); } catch {} }); G.fontes = []; G.fim = 0; };
      RT.audio = { pause: () => { pararVoz(); ctxSai.close().catch(() => {}); }, set muted(v) { ganho.gain.value = v ? 0 : 1; }, get muted() { return ganho.gain.value === 0; }, srcObject: null };
      const tocar = f32 => {
        if (G.descartar) return;
        const buf = ctxSai.createBuffer(1, f32.length, 24000); buf.copyToChannel(f32, 0);
        const fonte = ctxSai.createBufferSource(); fonte.buffer = buf; fonte.connect(ganho);
        const t = Math.max(ctxSai.currentTime + 0.03, G.fim); fonte.start(t); G.fim = t + buf.duration;
        G.fontes.push(fonte); fonte.onended = () => { G.fontes = G.fontes.filter(x => x !== fonte); };
        if (!G.falando) { G.falando = true; eventoTempoReal({ type: 'output_audio_buffer.started' }); }
      };
      const fimDaFala = () => { const falta = Math.max(0, (G.fim - ctxSai.currentTime) * 1000);
        setTimeout(() => { if (G.falando && !G.fontes.length) { G.falando = false; eventoTempoReal({ type: 'output_audio_buffer.stopped' }); } }, falta + 120); };
      const fecharFalaUsuario = () => { if (G.inTxt.trim()) eventoTempoReal({ type: 'conversation.item.input_audio_transcription.completed', transcript: G.inTxt.trim() }); G.inTxt = ''; G.ouvindo = false; };
      // entrada (microfone → 16 kHz)
      let ctxEnt = null, proc = null;
      const ligarMicrofone = ws => {
        ctxEnt = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
        const src = ctxEnt.createMediaStreamSource(RT.mic);
        proc = ctxEnt.createScriptProcessor(2048, 1, 1);
        proc.onaudioprocess = e => { if (RT.pausado || ws.readyState !== 1) return; ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64DePcm(e.inputBuffer.getChannelData(0)), mimeType: 'audio/pcm;rate=16000' } } })); };
        src.connect(proc); proc.connect(ctxEnt.destination);
      };
      const abrir = () => {
        const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${versoes[tentativa]}.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(sess.chave)}`);
        RT.dc = {
          readyState: 'connecting',
          close: () => { try { ws.close(); } catch {} },
          send(txt) {
            let m; try { m = JSON.parse(txt); } catch { return; }
            if (ws.readyState !== 1) return;
            if (m.type === 'conversation.item.create' && m.item?.type === 'function_call_output') {
              let resp; try { resp = JSON.parse(m.item.output); } catch { resp = { resultado: m.item.output }; }
              ws.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: m.item.call_id, name: G.nomes.get(m.item.call_id) || '', response: resp && typeof resp === 'object' && !Array.isArray(resp) ? resp : { resultado: resp } }] } }));
              // (o Gemini só aceita objeto aqui: uma lista solta, como os trechos dos manuais, derrubava a conversa)
            } else if (m.type === 'conversation.item.create' && m.item?.type === 'message') {
              const t = (m.item.content || []).map(c => c.text || '').join(' ');
              G.descartar = false; ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: t }] }], turnComplete: true } }));
            } else if (m.type === 'response.create' && m.response?.instructions && !/^N[aã]o diga nada/i.test(m.response.instructions)) {
              G.descartar = false; ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: `(Instrução do sistema, não leia em voz alta) ${m.response.instructions}` }] }], turnComplete: true } }));
            } else if (m.type === 'response.cancel' || m.type === 'output_audio_buffer.clear') {
              pararVoz(); G.descartar = true; if (G.falando) { G.falando = false; eventoTempoReal({ type: 'output_audio_buffer.cleared' }); }
            }
          },
        };
        RT.pc = { close: () => { try { ws.close(); } catch {} try { proc && proc.disconnect(); ctxEnt && ctxEnt.close(); } catch {} RT.audio?.pause(); }, connectionState: 'connecting' };
        ws.onopen = () => ws.send(JSON.stringify({ setup: sess.setup }));
        ws.onmessage = async e => {
          let msg; try { msg = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()); } catch { return; }
          if (msg.setupComplete) {
            pronto = true; RT.dc.readyState = 'open'; RT.pc.connectionState = 'connected';
            ligarMicrofone(ws); estadoConversa('Pode falar…', 'ouvindo');
            if (!RT.reconectando) RT.dc.send(JSON.stringify({ type: 'response.create', response: { instructions: `Cumprimente ${NOME ? 'chamando a pessoa pelo nome, ' + NOME + ',' : ''} em uma frase curta e pergunte como pode ajudar.` } }));
            RT.reconectando = false; ok(); return;
          }
          if (msg.toolCall) {
            fecharFalaUsuario();
            for (const fc of msg.toolCall.functionCalls || []) { G.nomes.set(fc.id, fc.name); eventoTempoReal({ type: 'response.function_call_arguments.done', name: fc.name, call_id: fc.id, arguments: JSON.stringify(fc.args || {}) }); }
            return;
          }
          const sc = msg.serverContent; if (!sc) return;
          if (sc.inputTranscription?.text) {
            if (!G.ouvindo) { G.ouvindo = true; G.descartar = false; eventoTempoReal({ type: 'input_audio_buffer.speech_started' }); }
            G.inTxt += sc.inputTranscription.text;
          }
          if (sc.interrupted) { pararVoz(); if (G.falando) { G.falando = false; eventoTempoReal({ type: 'output_audio_buffer.cleared' }); } }
          for (const part of sc.modelTurn?.parts || []) {
            if (part.inlineData?.data && /audio/.test(part.inlineData.mimeType || 'audio')) { if (G.ouvindo) { eventoTempoReal({ type: 'input_audio_buffer.speech_stopped' }); fecharFalaUsuario(); } tocar(pcmDeB64(part.inlineData.data)); }
          }
          if (sc.outputTranscription?.text && !G.descartar) { G.outTxt += sc.outputTranscription.text; eventoTempoReal({ type: 'response.output_audio_transcript.delta', delta: sc.outputTranscription.text }); }
          if (sc.turnComplete || sc.generationComplete) {
            fecharFalaUsuario();
            if (G.outTxt) { eventoTempoReal({ type: 'response.output_audio_transcript.done', transcript: G.outTxt }); G.outTxt = ''; }
            fimDaFala();
          }
        };
        ws.onerror = () => {};
        ws.onclose = ev => {
          RT.pc.connectionState = 'closed';
          if (!pronto) {
            if (++tentativa < versoes.length && RT.ativo) return abrir();
            return falha(new Error(`o Google recusou a conversa por voz (${ev.code}${ev.reason ? ': ' + ev.reason.slice(0, 120) : ''}).`));
          }
          // registra no servidor por que a conversa caiu (ajuda a diagnosticar)
          api('/api/conversa/caiu', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ codigo: ev.code, motivo: String(ev.reason || '').slice(0, 200), ativo: !!RT.ativo }) }).catch(() => {});
          if (RT.ativo) {
            if (RT.flutuante) { reconectarFlutuante(); return; }
            adicionar('sat', `A conversa por voz caiu${ev.reason ? ' (' + ev.reason.slice(0, 100) + ')' : ''}. Toque no botão laranja para conectar de novo.`, { erro: true });
            encerrarTempoReal();
          }
        };
      };
      abrir();
    });
  }

  function iniciarRelogioRT() {
    // Relógio e encerramento automático por inatividade (economia)
    RT.inicio = RT.ultimaAtividade = Date.now();
    RT.relogio = setInterval(() => {
      const s = Math.floor((Date.now() - RT.inicio) / 1000);
      $('#conversa-tempo').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
      if (RT.flutuante) return; // flutuante: só termina quando o técnico tocar de novo no botão
      if (RT.pausado) { if (Date.now() - RT.pausadoEm > 10 * 60_000) { encerrarTempoReal(); adicionar('sat', 'A conversa pausada foi encerrada depois de 10 minutos. Toque no botão laranja para conversar de novo.'); } return; }
      if (Date.now() - RT.ultimaAtividade > 90_000) { legenda('sat', 'Conversa encerrada por falta de atividade.'); encerrarTempoReal(); }
      if (s > 15 * 60) { legenda('sat', 'Conversa encerrada (limite de 15 minutos). Toque de novo para continuar.'); encerrarTempoReal(); }
    }, 1000);
  }

  async function iniciarTempoReal({ flutuante = false } = {}) {
    if (RT.ativo) return;
    pararFala();
    alternarConversa(false);
    RT.ativo = true; RT.pausado = false; RT.flutuante = flutuante;
    $('#conversa-legenda').innerHTML = ''; $('#conversa-videos').innerHTML = '';
    atualizarBotaoPausa();
    // Flutuante: a conversa acontece por cima da tela em que o técnico estiver (sem abrir a tela da conversa)
    if (!flutuante) $('#painel-conversa').classList.remove('oculto');
    atualizarFab?.();
    estadoConversa('Conectando…', 'pensando');
    try {
      // 1) Microfone com cancelamento de eco, supressão de ruído e ganho automático
      RT.mic = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_VOZ() });
      // No celular: voz pelo alto-falante durante a conversa
      if (NATIVO) await cap.Plugins.AudioModo?.chamada().catch(() => {});
      // 2) Chave temporária gerada pelo servidor
      const sess = await api('/api/conversa/sessao', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ambiente: ruidoso() ? 'ruidoso' : (NATIVO ? 'near_field' : 'far_field'), voz: VOZ }),
      });
      const { chave } = sess;
      if (!RT.ativo) return encerrarTempoReal();
      // Google (Gemini Live): conexão por WebSocket, com tradução para os mesmos eventos da conversa
      if (sess.provedor === 'google') { await conectarGeminiLive(sess); iniciarRelogioRT(); return; }
      // 3) Conexão WebRTC direta com a OpenAI
      const pc = RT.pc = new RTCPeerConnection();
      RT.audio = new Audio(); RT.audio.autoplay = true;
      pc.ontrack = e => { RT.audio.srcObject = e.streams[0]; RT.audio.play().catch(() => {}); };
      RT.mic.getTracks().forEach(t => pc.addTrack(t, RT.mic));
      const dc = RT.dc = pc.createDataChannel('oai-events');
      dc.onmessage = e => { try { eventoTempoReal(JSON.parse(e.data)); } catch (err) { console.warn(err); } };
      dc.onopen = () => {
        estadoConversa('Pode falar…', 'ouvindo');
        // Saudação curta para confirmar que está ouvindo
        dc.send(JSON.stringify({ type: 'response.create', response: { instructions: RT.reconectando
          ? 'Não diga nada.'
          : `Cumprimente ${NOME ? 'chamando a pessoa pelo nome, ' + NOME + ',' : ''} em uma frase curta e pergunte como pode ajudar.` } }));
        RT.reconectando = false;
      };
      pc.onconnectionstatechange = () => {
        if (['failed', 'disconnected', 'closed'].includes(pc.connectionState) && RT.ativo) {
          if (RT.flutuante) { reconectarFlutuante(); return; }
          adicionar('sat', 'A conversa por voz caiu (conexão instável). Toque no botão laranja para conectar de novo.', { erro: true });
          encerrarTempoReal();
        }
      };
      const oferta = await pc.createOffer();
      await pc.setLocalDescription(oferta);
      const r = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST', body: oferta.sdp,
        headers: { authorization: 'Bearer ' + chave, 'content-type': 'application/sdp' },
      });
      if (!r.ok) {
        let det = ''; try { det = await r.text(); } catch {}
        if (r.status === 429) throw new Error(/insufficient_quota|billing|credit/i.test(det)
          ? 'a conta da OpenAI (voz) está sem créditos. Adicione créditos em platform.openai.com → Billing.'
          : 'a OpenAI limitou a voz agora (429: muitas conversas seguidas ou limite da conta). Aguarde 1 minuto e tente de novo; se repetir, confira os créditos em platform.openai.com → Billing.');
        throw new Error('o serviço de voz recusou a conexão (' + r.status + ').');
      }
      await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
      iniciarRelogioRT();
    } catch (e) {
      const msg = /Permission|NotAllowed/i.test(e.name + e.message) ? 'permita o uso do microfone para conversar.' : e.message;
      if (RT.flutuante && FLUT.ligado && !/microfone/.test(msg)) { reconectarFlutuante(); return; }
      if (RT.flutuante) { FLUT.ligado = false; mostrarBalao('Não consegui conectar: ' + msg); }
      encerrarTempoReal();
      adicionar('sat', 'Conversa em tempo real: ' + msg, { erro: true });
    }
  }

  async function eventoTempoReal(ev) {
    switch (ev.type) {
      case 'input_audio_buffer.speech_started':
        if (RT.pausado) break;
        RT.ultimaAtividade = Date.now(); estadoConversa('Ouvindo…', 'ouvindo'); break;
      case 'input_audio_buffer.speech_stopped':
        estadoConversa('Pensando…', 'pensando'); break;
      case 'conversation.item.input_audio_transcription.completed': {
        const t = (ev.transcript || '').trim();
        // crachá ampliado na tela + "voltar"/"fechar": fecha na hora e o bot não navega para outra tela
        if (t && fecharCrachaSePedir(t)) { try { RT.dc?.readyState === 'open' && RT.dc.send(JSON.stringify({ type: 'response.cancel' })); } catch {} legenda('usuario', t); break; }
        if (t && RX_DESATIVAR.test(semAcento(t))) {
          try { RT.dc?.readyState === 'open' && RT.dc.send(JSON.stringify({ type: 'response.cancel' })); } catch {}
          desativarBot(); break;
        }
        // "ligar para o João": abre o WhatsApp direto, sem esperar a IA (cancela a resposta que ela já começou a dar)
        const nomeLig = t ? acharPedidoLigar(t) : null;
        if (nomeLig) {
          try { if (RT.dc?.readyState === 'open') { RT.dc.send(JSON.stringify({ type: 'response.cancel' })); RT.dc.send(JSON.stringify({ type: 'output_audio_buffer.clear' })); } } catch {}
          legenda('usuario', t); ligarPara(nomeLig, true); break;
        }
        // botão flutuante: conversa só por voz — o texto serve só para reconhecer comandos, não aparece nem é registrado
        if (t && !RT.flutuante) { legenda('usuario', t); adicionar('usuario', t); historico.push({ role: 'user', content: t }); registrarFala('user', t); }
        // Reserva: se o modelo não chamar a ferramenta, o próprio app reconhece "por favor, registrar dados"
        if (t && RX_REGISTRAR.test(semAcento(t)) && RX_POR_FAVOR.test(semAcento(t))) setTimeout(() => { if (!DT.ativo && RT.ativo) abrirDitado(); }, 1500);
        break;
      }
      case 'output_audio_buffer.started':
        if (RT.pausado) break;
        RT.ultimaAtividade = Date.now(); estadoConversa('Falando…', 'falando'); break;
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        if (RT.pausado) break;
        RT.ultimaAtividade = Date.now(); estadoConversa('Pode falar…', 'ouvindo'); break;
      case 'response.output_audio_transcript.delta':
      case 'response.audio_transcript.delta':
        if (RT.flutuante) break;
        if (!RT.legendaSat) RT.legendaSat = legenda('sat', ' ');
        RT.legendaSat.textContent += ev.delta || '';
        RT.legendaSat.scrollIntoView({ block: 'end' });
        break;
      case 'response.output_audio_transcript.done':
      case 'response.audio_transcript.done': {
        // Na tela, o nome do assistente aparece escrito em russo
        if (RT.flutuante) { RT.legendaSat = null; break; }
        const t = (ev.transcript || RT.legendaSat?.textContent || '').trim();
        if (RT.legendaSat) RT.legendaSat.textContent = t; else legenda('sat', t);
        RT.legendaSat = null;
        if (t) { adicionar('sat', t); historico.push({ role: 'assistant', content: t }); registrarFala('assistant', t); }
        break;
      }
      case 'response.function_call_arguments.done': {
        if (ev.name === 'abrir_aplicacao') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          // com o crachá ampliado aberto, "voltar"/"fechar" (destino principal) só fecha o crachá
          const fechaCrz = crachaAberto() && /^(principal|inicio|voltar|fechar|home|tela principal)?$/i.test(semAcento(args.destino || '').trim());
          if (fechaCrz) { $('#modal-crz').classList.add('oculto'); $('#modal-eisz').classList.add('oculto'); }
          const resultado = fechaCrz ? { ok: true, aberto: 'cartão de identificação fechado' } : await irPara(args.destino || '', args.nome || '', args.aba || '');
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id, output: JSON.stringify(resultado) } }));
            RT.dc.send(JSON.stringify({ type: 'response.create' }));
          }
          break;
        }
        if (ev.name === 'pedir_codigo_erro') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          abrirBalaoCodigo(args.equipamento || '');
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id,
              output: JSON.stringify({ ok: true, balao: 'aberto', instrucao: 'Diga em uma frase curta que é para digitar o código no balão, para evitar erro de entendimento e ir direto à análise. Depois aguarde.' }) } }));
            RT.dc.send(JSON.stringify({ type: 'response.create' }));
          }
          break;
        }
        if (ev.name === 'mostrar_matriz') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          let r; try { r = await mostrarQuadrante(String(args.quadrante || '') + ' ' + (args.pedido || '')); } catch (e) { r = { ok: false, motivo: e.message }; }
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id,
              output: JSON.stringify(r.ok ? { ...r, instrucao: 'Em UMA frase curta: diga que o quadrante está na tela e quantas ações há (e quantas vencidas, se houver). Não leia a lista.' } : { ok: false, motivo: r.motivo, instrucao: 'Explique o motivo em uma frase curta.' }) } }));
            RT.dc.send(JSON.stringify({ type: 'response.create' }));
          }
          break;
        }
        if (ev.name === 'mostrar_cracha') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          let r; try { r = await mostrarCrachaDe(args.nome || ''); } catch (e) { r = { ok: false, motivo: e.message }; }
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id,
              output: JSON.stringify(r.ok ? { ...r, instrucao: 'Diga só que o cartão de identificação de <nome> está na tela (uma frase curta).' } : { ok: false, instrucao: 'Diga exatamente: "Registro não localizado." e pergunte o nome completo.' }) } }));
            RT.dc.send(JSON.stringify({ type: 'response.create' }));
          }
          break;
        }
        if (ev.name === 'ligar_para') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          let saida; try { saida = await ligarPara(args.nome || ''); } catch (e) { saida = { ok: false, aviso: e.message }; }
          if (saida.ok) saida.instrucao = saida.aberto ? 'Diga em uma frase curta que abriu o WhatsApp dela e que é só tocar no ícone de chamada.' : 'Diga em uma frase curta que o navegador bloqueou e que os botões de ligar estão na conversa.';
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id, output: JSON.stringify(saida) } }));
            RT.dc.send(JSON.stringify({ type: 'response.create' }));
          }
          break;
        }
        if (ev.name === 'editar_arquivo') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          abrirEditorArquivo(args.pedido || '', args.parte || '', args.alvo || '');
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id,
              output: JSON.stringify({ ok: true, janela: 'aberta', instrucao: 'Diga em uma frase curta para escolher o arquivo na janela e tocar em Editar com IA; antes de substituir o original ele confere o resultado. Depois aguarde.' }) } }));
            RT.dc.send(JSON.stringify({ type: 'response.create' }));
          }
          break;
        }
        if (ev.name === 'ler_tela' || ev.name === 'clicar') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          let saida;
          if (ev.name === 'ler_tela') { try { saida = lerTela(); } catch (e) { saida = { erro: e.message }; } }
          else { const passos = String(args.texto || '').split(/\s*(?:>|›|→)\s*/).filter(Boolean), feitos = [];
            for (const p of passos) { const r = clicarOpcao(p); if (!r) break; feitos.push(r); await new Promise(x => setTimeout(x, 700)); }
            saida = feitos.length === passos.length && feitos.length ? { ok: true, clicado: feitos, tela_agora: lerTela() } : { ok: false, clicado: feitos, motivo: `não achei "${passos[feitos.length] || args.texto}" na tela`, opcoes_visiveis: lerTela().opcoes }; }
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id, output: JSON.stringify(saida).slice(0, 12000) } }));
            RT.dc.send(JSON.stringify({ type: 'response.create' }));
          }
          break;
        }
        if (ev.name === 'registrar_dados') {
          if (RT.dc?.readyState === 'open') RT.dc.send(JSON.stringify({ type: 'conversation.item.create',
            item: { type: 'function_call_output', call_id: ev.call_id, output: '{"ok":true}' } }));
          abrirDitado();
          break;
        }
        estadoConversa('Pensando…', 'pensando');
        let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
        let saida;
        try {
          saida = await api('/api/conversa/ferramenta', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ nome: ev.name, args }),
          });
        } catch (e) { saida = { resultado: 'Erro ao consultar: ' + e.message }; }
        if (saida.videos?.length) {
          saida.videos.forEach(v => $('#conversa-videos').appendChild(cardVideo(v)));
          adicionar('sat', 'Vídeos indicados na conversa:', { videos: saida.videos });
        }
        if (RT.dc?.readyState === 'open') {
          RT.dc.send(JSON.stringify({ type: 'conversation.item.create',
            item: { type: 'function_call_output', call_id: ev.call_id, output: JSON.stringify(saida.resultado) } }));
          RT.dc.send(JSON.stringify({ type: 'response.create' }));
        }
        break;
      }
      case 'error':
        console.warn('Realtime:', ev.error);
        if (ev.error?.code !== 'response_cancel_not_active') legenda('sat', 'Aviso: ' + (ev.error?.message || 'erro no serviço de voz'));
        break;
    }
  }

  // Balão "Digite o código de erro": durante a conversa por voz, o bot pede o código por escrito para não haver
  // erro de entendimento. "Não posso digitar agora" faz o bot pedir para falar pausadamente, letra por letra.
  function falarAoBot(texto) {
    if (RT.dc?.readyState !== 'open') return false;
    RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: texto }] } }));
    RT.dc.send(JSON.stringify({ type: 'response.create' }));
    return true;
  }
  function fecharBalaoCodigo() { $('#balao-codigo')?.remove(); }
  function abrirBalaoCodigo(equipamento) {
    fecharBalaoCodigo();
    const b = document.createElement('div'); b.id = 'balao-codigo'; b.className = 'balao-codigo'; b.setAttribute('role', 'dialog');
    b.innerHTML = `<button type="button" class="bc-fechar" aria-label="Fechar">×</button>
      <div class="bc-tit">⌨️ Digite o código de erro</div>
      <div class="bc-txt">Assim o bot não entende errado e vai direto para a análise${equipamento ? ` (<b>${esc(equipamento)}</b>)` : ''}.</div>
      <form class="bc-form"><input class="bc-campo" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ex.: U4-01, E7, A3">
        <button type="submit" class="bc-enviar">Enviar</button></form>
      <button type="button" class="bc-maos">🙌 Não posso digitar agora</button>`;
    document.body.appendChild(b);
    const campo = b.querySelector('.bc-campo');
    setTimeout(() => campo.focus(), 80);
    campo.addEventListener('input', () => { const p = campo.selectionStart; campo.value = campo.value.toUpperCase(); campo.setSelectionRange(p, p); });
    b.querySelector('.bc-form').addEventListener('submit', e => {
      e.preventDefault();
      const cod = campo.value.replace(/\s+/g, ' ').trim();
      if (!cod) { campo.focus(); return; }
      fecharBalaoCodigo();
      if (!RT.flutuante) adicionar('usuario', `Código de erro: ${cod}`);
      falarAoBot(`[Código de erro digitado: ${cod}]`);
    });
    b.querySelector('.bc-maos').addEventListener('click', () => { fecharBalaoCodigo(); falarAoBot('[O técnico não pode digitar agora]'); });
    b.querySelector('.bc-fechar').addEventListener('click', fecharBalaoCodigo);
  }

  function registrarFala(papel, texto) {
    api('/api/conversa/registrar', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ papel, texto, plataforma: plataforma() }) }).catch(() => {});
  }

  function encerrarTempoReal() {
    RT.ativo = false;
    fecharBalaoCodigo();
    clearInterval(RT.relogio);
    try { RT.dc?.close(); } catch {}
    try { RT.pc?.close(); } catch {}
    RT.mic?.getTracks().forEach(t => t.stop());
    if (RT.audio) { RT.audio.pause(); RT.audio.srcObject = null; }
    RT.pausado = false; atualizarBotaoPausa();
    // Celular: devolve o áudio ao modo normal (senão as respostas seguintes ficam sem som)
    if (NATIVO) cap.Plugins.AudioModo?.normal().catch(() => {});
    Object.assign(RT, { pc: null, dc: null, mic: null, audio: null, legendaSat: null, flutuante: false });
    $('#painel-conversa').classList.add('oculto');
    if ($('#fab-bot')) $('#fab-bot').dataset.estado = '';
    atualizarFab?.();
  }

  // Pausar: silencia o microfone e a voz do Cyber Bot sem encerrar a conversa
  function atualizarBotaoPausa() {
    const b = $('#btn-pausar');
    b.classList.toggle('pausado', !!RT.pausado);
    b.querySelector('span').textContent = RT.pausado ? 'Continuar' : 'Pausar';
    b.title = RT.pausado ? 'Continuar a conversa' : 'Pausar a conversa';
  }
  function alternarPausa() {
    if (!RT.ativo) return;
    RT.pausado = !RT.pausado;
    RT.mic?.getAudioTracks().forEach(t => { t.enabled = !RT.pausado; });
    if (RT.audio) RT.audio.muted = RT.pausado;
    if (RT.pausado) {
      RT.pausadoEm = Date.now();
      if (RT.dc?.readyState === 'open') {
        RT.dc.send(JSON.stringify({ type: 'response.cancel' }));
        RT.dc.send(JSON.stringify({ type: 'output_audio_buffer.clear' }));
      }
      estadoConversa('Conversa pausada', 'pausado');
    } else {
      RT.ultimaAtividade = Date.now();
      estadoConversa('Pode falar…', 'ouvindo');
    }
    atualizarBotaoPausa();
  }
  $('#btn-pausar').addEventListener('click', alternarPausa);
  $('#btn-voltar-conversa').addEventListener('click', encerrarTempoReal);

  // ---------- vídeos ----------
  let tempoBusca;
  async function carregarVideos(q = '') {
    const lista = $('#lista-videos');
    try {
      const { videos } = await api('/api/videos' + (q ? '?q=' + encodeURIComponent(q) : ''));
      lista.innerHTML = videos.length ? '' : '<div class="vazio">Nenhum vídeo encontrado.</div>';
      videos.forEach(v => lista.appendChild(cardVideo(v)));
    } catch (e) {
      lista.innerHTML = `<div class="vazio">${esc(e.message)}</div>`;
    }
  }

  // ---------- eventos ----------
  $('#form').addEventListener('submit', e => {
    e.preventDefault();
    const t = $('#texto').value; $('#texto').value = '';
    perguntar(t);
  });
  $('#btn-mic').addEventListener('click', async () => {
    if ($('#btn-mic').classList.contains('ativo')) { pararEscuta = true; return; }
    try {
      const t = await ouvir();
      if (t) perguntar(t, true);
      else mostrarAviso('Não entendi. Toque no microfone e fale novamente.');
    } catch (e) { adicionar('sat', 'Microfone: ' + e.message, { erro: true }); }
  });
  $('#btn-conversa').addEventListener('click', () => {
    if (window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia) iniciarTempoReal();
    else alternarConversa();
  });
  document.querySelectorAll('.aba').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.aba').forEach(x => x.classList.toggle('ativa', x === b));
    document.querySelectorAll('.painel').forEach(p => p.classList.toggle('ativo', p.id === 'aba-' + b.dataset.aba));
    if (b.dataset.aba === 'videos') carregarVideos($('#busca-videos').value);
  }));
  $('#busca-videos').addEventListener('input', e => {
    clearTimeout(tempoBusca);
    tempoBusca = setTimeout(() => carregarVideos(e.target.value), 350);
  });

  // ---------- senha: obrigatória no primeiro acesso, ou troca pelo ⚙ ----------
  let senhaObrigatoria = false;
  function abrirSenha(obrigatoria) {
    document.body.classList.remove('iniciando');
    senhaObrigatoria = !!obrigatoria;
    $('#form-senha').reset(); $('#senha-msg').textContent = '';
    $('#senha-titulo').textContent = obrigatoria ? (NOME ? `Bem-vindo(a), ${NOME}!` : 'Crie sua senha') : 'Trocar minha senha';
    $('#senha-texto').textContent = obrigatoria ? 'Este é o seu primeiro acesso. Para sua segurança, crie uma senha pessoal.' : 'Informe a senha atual e escolha uma nova.';
    $('#senha-atual').classList.toggle('oculto', obrigatoria);
    $('#senha-atual').required = !obrigatoria;
    $('#fechar-senha').classList.toggle('oculto', obrigatoria);
    $('#modal-sobre').classList.add('oculto');
    $('#modal-senha').classList.remove('oculto');
    setTimeout(() => (obrigatoria ? $('#senha-nova') : $('#senha-atual')).focus(), 100);
  }
  $('#form-senha').addEventListener('submit', async e => {
    e.preventDefault();
    const nova = $('#senha-nova').value, conf = $('#senha-confirma').value;
    if (nova !== conf) { $('#senha-msg').textContent = 'As senhas não são iguais.'; return; }
    try {
      const rs = await api('/api/minha-senha', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nova, atual: $('#senha-atual').value }) });
      if (rs.token) { token = rs.token; guardar.salvar('sat_token', token); } // os outros aparelhos saem da conta; este continua
      $('#senha-msg').textContent = 'Senha salva!';
      const eraObrigatoria = senhaObrigatoria; senhaObrigatoria = false;
      setTimeout(() => { $('#modal-senha').classList.add('oculto'); if (eraObrigatoria) api('/api/eu').then(iniciar).catch(() => {}); }, 900);
    } catch (err) { $('#senha-msg').textContent = err.message; }
  });
  $('#btn-trocar-senha').addEventListener('click', () => abrirSenha(false));

  // ---------- nome: o moderador informa como quer ser chamado ----------
  let nomeObrigatorio = false, usuarioAtual = null;
  function abrirNome(obrigatorio) {
    document.body.classList.remove('iniciando');
    nomeObrigatorio = !!obrigatorio;
    $('#form-nome').reset(); $('#nome-msg').textContent = '';
    $('#fechar-nome').classList.toggle('oculto', nomeObrigatorio);
    if (!nomeObrigatorio && usuarioAtual?.nome) $('#nome-novo').value = usuarioAtual.nome;
    $('#modal-sobre').classList.add('oculto');
    $('#modal-nome').classList.remove('oculto');
    setTimeout(() => $('#nome-novo').focus(), 100);
  }
  $('#form-nome').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const r = await api('/api/meu-nome', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: $('#nome-novo').value }) });
      $('#modal-nome').classList.add('oculto');
      const eraObrigatorio = nomeObrigatorio; nomeObrigatorio = false;
      const u = { ...(usuarioAtual || {}), nome: r.nome, pedirNome: false };
      if (eraObrigatorio) iniciar(u);
      else { NOME = r.nome.split(/\s+/)[0]; usuarioAtual = u; $('#hub-ola').textContent = `Olá, ${NOME}!`; $('#usuario-logado').textContent = `Conectado como ${r.nome} · ${niveisMod[meuNivel] || 'Técnico'}`; }
    } catch (err) { $('#nome-msg').textContent = err.message; }
  });
  $('#btn-meu-nome').addEventListener('click', () => abrirNome(false));

  // ---------- atualizações ----------
  const rotulo = v => `CTA V.${v}`;
  const maior = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  let novaVersao = null;

  function plataforma() { return NATIVO ? 'android' : window.satDesktop ? 'windows' : 'web'; }

  async function verificarAtualizacao(manual = false) {
    const msg = $('#atualizacao-msg');
    if (manual) { msg.textContent = 'Procurando atualizações…'; $('#btn-verificar').disabled = true; }
    try {
      const info = await api('/api/versao');
      const p = plataforma();
      const temArquivo = LOJA || p === 'web' || info[p];
      if (maior(info.versao, VERSAO) && temArquivo) {
        novaVersao = info;
        $('#selo-atualizacao').classList.remove('oculto'); $('#selo-atualizacao-hub').classList.remove('oculto');
        msg.innerHTML = `Nova versão disponível: <b>${esc(info.rotulo)}</b>`;
        $('#atualizacao-notas').textContent = info.notas || '';
        $('#atualizacao-notas').classList.toggle('oculto', !info.notas);
        $('#btn-atualizar').textContent = LOJA === 'play' ? 'Atualizar pela Play Store' : LOJA === 'msstore' ? 'Atualizar pela Microsoft Store' : 'Atualizar agora';
        $('#btn-atualizar').classList.remove('oculto');
        $('#btn-verificar').classList.add('oculto');
      } else if (manual) {
        msg.textContent = `Você já está na versão mais recente (${rotulo(VERSAO)}).`;
      }
    } catch (e) {
      if (manual) msg.textContent = 'Não foi possível verificar: ' + e.message;
    } finally { $('#btn-verificar').disabled = false; }
  }

  function progresso(pct) {
    $('#barra').classList.remove('oculto');
    $('#barra i').style.width = (pct < 0 ? 50 : pct) + '%';
    $('#atualizacao-msg').textContent = pct < 0 ? 'Baixando atualização…' : `Baixando atualização… ${pct}%`;
  }

  async function atualizar() {
    if (!novaVersao) return;
    const botao = $('#btn-atualizar'); botao.disabled = true;
    const p = plataforma();
    try {
      if (LOJA) {
        // Instalado pela loja: a atualização é feita pela própria loja
        $('#atualizacao-msg').textContent = LOJA === 'play'
          ? 'Abrindo a Play Store… toque em "Atualizar" lá.'
          : 'Abra a Microsoft Store > Biblioteca > Obter atualizações.';
        if (LOJA === 'play') abrirLink(LINK_LOJA.play);
        return;
      }
      if (p === 'windows') {
        window.satDesktop.aoProgredir(({ pct }) => progresso(pct));
        progresso(0);
        await window.satDesktop.atualizar(API + novaVersao.windows, token);
        $('#atualizacao-msg').textContent = 'Instalando… o CTA vai fechar e abrir de novo sozinho.';
      } else if (p === 'android') {
        const A = cap.Plugins.AtualizadorApk;
        const ouvinte = await A.addListener('progresso', d => progresso(d.pct));
        progresso(0);
        try {
          await A.baixarEInstalar({ url: API + novaVersao.android, token });
          $('#atualizacao-msg').textContent = 'Toque em "Instalar" na tela do Android para concluir.';
        } finally { ouvinte.remove(); }
      } else {
        location.reload();
      }
    } catch (e) {
      const m = String(e.message || e);
      $('#barra').classList.add('oculto');
      $('#atualizacao-msg').textContent = m.includes('PERMISSAO_INSTALAR')
        ? 'Permita "Instalar apps desconhecidos" para o CTA na tela que abriu, volte e toque em Atualizar novamente.'
        : 'Falha na atualização: ' + m;
    } finally { botao.disabled = false; }
  }

  // ---------- painel do moderador (cadastros: administrador, gerente e coordenador) ----------
  let souAdmin = false, souGerencia = false, souCliente = false, meuUsuario = '', meuNivel = 'tecnico';
  let usuariosMod = [], niveisMod = { admin: 'CTA Administrador', diretor: 'Diretor', gerente: 'Gerente', coordenador: 'Coordenador', supervisor: 'Supervisor', gestor: 'Gestor', 'gestor-tst': 'Gestor TST', lider: 'Líder', tecnico: 'Técnico',
    'mecanico-especialista': 'Mecânico Especialista', mecanico: 'Mecânico de Ref.', 'meio-oficial': '1/2 Oficial de Ref.', assistente: 'Assistente', auxiliar: 'Auxiliar', 'auxiliar-administrativo': 'Auxiliar administrativo', cliente: 'Cliente' };
  let projetosImplMod = null; // projetos de implantação para marcar acesso por projeto
  const ORDEM_NIVEL = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor', 'gestor', 'gestor-tst', 'lider', 'tecnico', 'mecanico-especialista', 'mecanico', 'meio-oficial', 'assistente', 'auxiliar', 'auxiliar-administrativo', 'cliente'];
  function msgMod(t, erro = false) {
    // a Base de conhecimento fica no CTA HUB: a mensagem aparece onde a pessoa está
    const noHub = !$('#tela-painel').classList.contains('oculto') && $('#pn-conhec').classList.contains('ativo');
    const m = $(noHub ? '#pn-msg' : '#mod-msg'); m.textContent = t; m.classList.toggle('erro', erro);
  }

  // Acessos: módulos + "Hub" (com as sub-abas Visão geral e Implantação e, dentro dela, os projetos)
  const ABAS_TEAM_CAD = [['estrutura', '🏢 Estrutura Operacional'], ['reunioes', '📅 Reuniões'], ['chamados', '🛠️ Ação / Providência'], ['crachas', '🪪 Cartões de identificação']];
  const NIVEIS_MATRIZ = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'];
  function normalizarAcessos(m) {
    const s = new Set(m || []);
    // Team: cadastro antigo (só o módulo) tinha todas as abas
    if (s.has('field') && ![...s].some(x => String(x).startsWith('team-'))) ABAS_TEAM_CAD.forEach(([v]) => s.add('team-' + v));
    s.delete('team-matriz-off');
    if (s.has('implantacao')) { s.delete('implantacao'); ['hub', 'hub-visao', 'hub-impl', 'impl-todos'].forEach(x => s.add(x)); }
    return s;
  }
  // Abas dos projetos de implantação (o nível Cliente pode ter só algumas)
  const ABAS_IMPL = [[0, 'Dashboard'], [1, 'Cronograma'], [3, 'Painel por marco'], [4, 'Ações'], [5, 'Lista de Ativos'], [6, 'Painel Req. Normativos'],
    [7, 'Dashboard Verificações'], [8, 'Dashboard por Pavimento'], [9, 'Controle Consolidado'], [10, 'Lista Consolidada'], [11, 'Spare Parts'], [2, 'Premissas'], [12, 'Empreendimento']];
  function chipsModulos(marcadosLista, aoMudar, opc = {}) {
    const marcados = normalizarAcessos(marcadosLista);
    const raiz = document.createElement('div'); raiz.className = 'acessos-arvore';
    const chip = (valor, nome, extra = '') => {
      const c = document.createElement('label');
      c.className = 'chip-mod ' + extra + (marcados.has(valor) ? ' marcado' : '');
      c.innerHTML = `<input type="checkbox" value="${esc(valor)}" ${marcados.has(valor) ? 'checked' : ''}> ${esc(nome)}`;
      return c;
    };
    const linha = document.createElement('div'); linha.className = 'acessos-linha';
    for (const p of projetosHub) linha.appendChild(chip(p.chave, p.nome.replace(/^CTA\s+/i, '')));
    const cHub = chip('hub', 'Hub', 'chip-hub'); linha.appendChild(cHub);
    raiz.appendChild(linha);
    // Feedback: gerente/administrador selecionam quem (abaixo deles) tem "Acesso ao Mural": ver todos, responder e liberar
    let subFb = null;
    if (opc.gestaoFb) {
      subFb = document.createElement('div'); subFb.className = 'acessos-sub';
      subFb.innerHTML = '<span class="rot-sub">Feedback:</span>';
      subFb.appendChild(chip('feedback-gestao', '📋 Acesso ao Mural (ver todos, responder e liberar)', 'chip-todos'));
      raiz.appendChild(subFb);
    }
    // Team: quais abas a pessoa pode abrir (o Dashboard acompanha)
    // Edição com IA pelo bot: só o CTA Administrador escolhe, por pessoa
    if (souAdmin && !opc.cliente) {
      const subIA = document.createElement('div'); subIA.className = 'acessos-sub acessos-ia';
      subIA.innerHTML = '<span class="rot-sub">✨ Editar com IA (pelo bot):</span>';
      for (const [v, nome] of Object.entries(PARTES_IA)) subIA.appendChild(chip('ia-' + v, nome));
      raiz.appendChild(subIA);
    }
    // TST: moderador do módulo (dashboard, relatórios e certificados de todos). Só o CTA Administrador escolhe.
    let subTst = null;
    if (souAdmin && !opc.cliente && linha.querySelector('input[value="tst"]')) {
      subTst = document.createElement('div'); subTst.className = 'acessos-sub';
      subTst.innerHTML = '<span class="rot-sub">🦺 TST:</span>';
      subTst.appendChild(chip('tst-treinamentos', '📚 Treinamentos (fazer os cursos liberados)'));
      subTst.appendChild(chip('tst-certificados', '🎓 Meus certificados'));
      subTst.appendChild(chip('tst-dashboard', '📊 Dashboard (ver todos)'));
      subTst.appendChild(chip('tst-relatorios', '📄 Relatórios e certificados de todos'));
      subTst.appendChild(chip('tst-liberar', '🔓 Liberar curso para pessoas'));
      subTst.appendChild(chip('tst-moderador', '⭐ Moderador do CTA TST (só neste módulo: tudo isso + avisos de conclusão)', 'chip-todos'));
      raiz.appendChild(subTst);
    }
    let subTeam = null;
    if (linha.querySelector('input[value="field"]')) {
      subTeam = document.createElement('div'); subTeam.className = 'acessos-sub';
      subTeam.innerHTML = '<span class="rot-sub">Abas do Team:</span>';
      for (const [v, nome] of ABAS_TEAM_CAD) subTeam.appendChild(chip('team-' + v, nome));
      // Matriz de Eisenhower: Supervisor ou acima já tem; abaixo, só o CTA Administrador libera
      if (NIVEIS_MATRIZ.includes(opc.nivel)) subTeam.insertAdjacentHTML('beforeend', '<label class="chip-mod marcado desligado" title="Supervisor ou acima já tem a sua matriz"><input type="checkbox" checked disabled> 🎯 Matriz de Eisenhower (automática)</label>');
      else if (souAdmin) subTeam.appendChild(chip('team-matriz', '🎯 Matriz de Eisenhower', 'chip-matriz'));
      raiz.appendChild(subTeam);
    }
    const sub = document.createElement('div'); sub.className = 'acessos-sub';
    sub.innerHTML = '<span class="rot-sub">Abas do Hub:</span>';
    const cVisao = chip('hub-visao', '📊 Visão geral'), cImpl = chip('hub-impl', '🏗️ Implantação');
    sub.append(cVisao, cImpl, chip('hub-contratos', '📑 Contratos'));
    // abaixo de Supervisor: só visualiza o Hub, a menos que o superior imediato libere a edição
    if (opc.hubEditar) sub.appendChild(chip('hub-editar', '✏️ Pode alterar arquivos', 'chip-todos'));
    const sub2 = document.createElement('div'); sub2.className = 'acessos-sub nivel2';
    sub2.innerHTML = '<span class="rot-sub">Projetos:</span>';
    sub2.appendChild(chip('impl-todos', 'Todos (inclusive novos)', 'chip-todos'));
    for (const pj of projetosImplMod || []) sub2.appendChild(chip(('impl-' + pj.id).slice(0, 40), pj.nome));
    raiz.append(sub, sub2);
    // Cliente: escolher as abas de cada projeto liberado (só as marcadas ficam visíveis)
    const subsAbas = [];
    if (opc.cliente) for (const pj of projetosImplMod || []) {
      const s3 = document.createElement('div'); s3.className = 'acessos-sub nivel3'; s3.dataset.proj = pj.id;
      s3.innerHTML = `<span class="rot-sub">Abas de ${esc(pj.nome)} <small>(só as marcadas ficam visíveis)</small>:</span>`;
      for (const [v, nome] of ABAS_IMPL) s3.appendChild(chip(`aba-${pj.id}-${v}`.slice(0, 40), nome, 'chip-aba'));
      subsAbas.push(s3); raiz.appendChild(s3);
    }
    const cb = v => raiz.querySelector(`input[value="${v}"]`);
    const atualizar = () => {
      raiz.querySelectorAll('.chip-mod').forEach(c => c.classList.toggle('marcado', c.querySelector('input').checked));
      sub.classList.toggle('oculto', !cb('hub').checked);
      if (subTeam) subTeam.classList.toggle('oculto', !cb('field').checked);
      if (subTst) { const t = cb('tst'); subTst.classList.toggle('oculto', !t.checked); if (!t.checked) ['moderador', 'treinamentos', 'certificados', 'dashboard', 'relatorios', 'liberar'].forEach(x => { cb('tst-' + x).checked = false; }); }
      if (subFb) { const fb = cb('feedback'); subFb.classList.toggle('oculto', !(fb && fb.checked)); if (fb && !fb.checked) cb('feedback-gestao').checked = false; }
      sub2.classList.toggle('oculto', !cb('hub').checked || !cb('hub-impl').checked);
      const todos = cb('impl-todos').checked;
      sub2.querySelectorAll('input:not([value="impl-todos"])').forEach(i => { i.disabled = todos; i.closest('.chip-mod').classList.toggle('desligado', todos); });
      for (const s3 of subsAbas) {
        const proj = cb(('impl-' + s3.dataset.proj).slice(0, 40));
        s3.classList.toggle('oculto', !cb('hub').checked || !cb('hub-impl').checked || !(todos || (proj && proj.checked)));
      }
    };
    raiz.addEventListener('change', ev => {
      const v = ev.target.value;
      if (subTeam && v === 'field') subTeam.querySelectorAll('input:not([value="team-matriz"])').forEach(i => { i.checked = ev.target.checked; });
      if (subTeam && v === 'field' && !ev.target.checked && cb('team-matriz')) cb('team-matriz').checked = false;
      if (v === 'hub' && ev.target.checked && !cb('hub-visao').checked && !cb('hub-impl').checked) { cb('hub-visao').checked = true; cb('hub-impl').checked = true; cb('impl-todos').checked = true; }
      if (v === 'hub' && !ev.target.checked) sub.querySelectorAll('input').forEach(i => { i.checked = false; });
      if (v === 'hub' && !ev.target.checked || v === 'hub-impl' && !ev.target.checked) sub2.querySelectorAll('input').forEach(i => { i.checked = false; });
      if (v === 'hub-impl' && ev.target.checked && ![...sub2.querySelectorAll('input')].some(i => i.checked)) cb('impl-todos').checked = true;
      atualizar(); aoMudar && aoMudar();
    });
    atualizar();
    return raiz;
  }
  const marcadosEm = el => [...el.querySelectorAll('.chip-mod input:checked')].filter(i => !i.disabled || i.value === 'impl-todos').map(i => i.value);
  // ---------- Fotos dos usuários (cadastro e crachá) ----------
  let FOTOS = {}; const fotosUrl = new Map();
  async function carregarIndiceFotos() { try { FOTOS = (await api('/api/usuarios/fotos')).fotos || {}; } catch { FOTOS = {}; } return FOTOS; }
  async function fotoDe(login) {
    const k = String(login || '').toLowerCase(); const v = FOTOS[k]; if (!v) return null;
    const ch = k + ':' + v; if (fotosUrl.has(ch)) return fotosUrl.get(ch);
    // a versão vai no endereço: foto trocada = endereço novo (o navegador não devolve a foto antiga do cache)
    try { const r = await fetch(API + '/api/usuarios/foto?u=' + encodeURIComponent(k) + '&v=' + encodeURIComponent(v), { headers: token ? { authorization: 'Bearer ' + token } : {}, cache: 'no-cache' });
      if (!r.ok) return null; const url = URL.createObjectURL(await r.blob()); fotosUrl.set(ch, url); return url; } catch { return null; }
  }
  // recorte quadrado no centro, 480 px, JPEG: leve para guardar e nítido no crachá
  function fotoParaDataUrl(arq, tam = 480) {
    return new Promise((ok, erro) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = tam; const x = c.getContext('2d');
        const lado = Math.min(img.naturalWidth, img.naturalHeight), sx = (img.naturalWidth - lado) / 2, sy = (img.naturalHeight - lado) / 2.6;
        x.imageSmoothingQuality = 'high'; x.drawImage(img, sx, Math.max(0, sy), lado, lado, 0, 0, tam, tam); ok(c.toDataURL('image/jpeg', 0.88)); URL.revokeObjectURL(img.src); };
      img.onerror = () => erro(new Error('Não consegui abrir esta imagem.'));
      img.src = URL.createObjectURL(arq);
    });
  }
  async function salvarFoto(login, img) {
    const r = await api('/api/usuarios/foto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario: login, img }) });
    const k = String(login).toLowerCase(); if (img) FOTOS[k] = r.versao; else delete FOTOS[k];
    return r;
  }
  let novaFoto = '';
  const mostrarNovaFoto = () => { $('#nu-foto-img').src = novaFoto || ''; $('#nu-foto-img').classList.toggle('oculto', !novaFoto); $('#nu-foto-vazia').classList.toggle('oculto', !!novaFoto); $('#nu-foto-tirar').classList.toggle('oculto', !novaFoto); };
  $('#nu-foto').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { novaFoto = await fotoParaDataUrl(f); mostrarNovaFoto(); } catch (er) { msgMod(er.message, true); } });
  $('#nu-foto-tirar').addEventListener('click', () => { novaFoto = ''; mostrarNovaFoto(); });
  function desenharChipsNovo() {
    const box = $('#nu-modulos'), antes = box.firstChild ? marcadosEm(box) : [];
    const nv = $('#nu-papel').value;
    box.innerHTML = ''; box.appendChild(chipsModulos(antes, null, { nivel: nv, cliente: nv === 'cliente', hubEditar: !['admin', 'diretor', 'gerente', 'coordenador', 'supervisor', 'cliente'].includes(nv) }));
  }
  $('#nu-papel').addEventListener('change', desenharChipsNovo);

  const nomeNivel = n => niveisMod[n] || n;
  // Hierarquia: cada um gerencia só quem está em nível ABAIXO do seu (o administrador gerencia todos)
  const RANK_NIVEL = { admin: 0, diretor: 1, gerente: 2, coordenador: 3, supervisor: 4 };
  const rankNivel = n => RANK_NIVEL[n] ?? 5;
  const podeMexer = u => souAdmin || rankNivel(meuNivel) < rankNivel(u.nivel);
  const RX_LOGIN = /^[a-z0-9]+(\.[a-z0-9]+)*$/;   // login novo: nome.sobrenome (minúsculas, números e ponto); quem já tem outro login continua entrando normalmente
  function opcoesNivel(atual) {
    return ORDEM_NIVEL.filter(n => souAdmin || rankNivel(meuNivel) < rankNivel(n)).map(n => `<option value="${n}" ${n === atual ? 'selected' : ''}>${esc(nomeNivel(n))}</option>`).join('');
  }
  function opcoesChefe(u) {
    const cand = usuariosMod.filter(x => x.usuario !== (u && u.usuario) && x.ativo);
    return `<option value="">— sem superior imediato —</option>` + cand.map(x => `<option value="${esc(x.usuario)}" ${u && x.usuario.toLowerCase() === String(u.superior || '').toLowerCase() ? 'selected' : ''}>${esc(x.nome || x.usuario)} · ${esc(nomeNivel(x.nivel))}</option>`).join('');
  }
  function preencherNovo() {
    const sel = $('#nu-papel'); const atual = sel.value;
    sel.innerHTML = opcoesNivel(atual || 'tecnico');
    $('#nu-superior').innerHTML = opcoesChefe(null).replace('— sem superior imediato —', 'Superior imediato');
  }


  // ----- Seleção em lote (Cadastros ativos, desativados e bloqueados): caixinha à esquerda + barra de ações
  const SEL = { ativos: new Set(), desativados: new Set(), bloqueados: new Set() };
  const LOTE_ACOES = {
    ativos: [['desativar', 'Desativar'], ['bloquear', '🔒 Bloquear'], ['excluir', 'Excluir', 'perigo']],
    desativados: [['ativar', 'Reativar', 'destaque'], ['excluir', 'Excluir', 'perigo']],
    bloqueados: [['desbloquear', 'Reativar acesso', 'destaque'], ['restaurar', 'Reenviar senha padrão'], ['excluir', 'Excluir', 'perigo']] };
  const caixaSel = (tipo, u) => `<label class="cad-sel" title="Selecionar"><input type="checkbox" data-sel="${tipo}" value="${esc(u.usuario)}" ${SEL[tipo].has(u.usuario) ? 'checked' : ''}></label>`;
  function montarLote(box, tipo, logins) {
    SEL[tipo].forEach(x => { if (!logins.includes(x)) SEL[tipo].delete(x); });
    const barra = document.createElement('div'); barra.className = 'lote-barra oculto';
    const marcar = () => { const n = SEL[tipo].size; barra.classList.toggle('oculto', !logins.length);
      barra.querySelector('.lote-n').textContent = n ? `${n} selecionado${n > 1 ? 's' : ''}` : 'Selecionar vários';
      barra.querySelector('[data-todos]').checked = n > 0 && n === logins.length; barra.querySelector('[data-todos]').indeterminate = n > 0 && n < logins.length;
      barra.querySelectorAll('[data-lote]').forEach(b => b.disabled = !n); };
    barra.innerHTML = `<label class="cad-sel"><input type="checkbox" data-todos title="Marcar todos"></label><span class="lote-n"></span>` + LOTE_ACOES[tipo].map(([a, r, c]) => `<button type="button" data-lote="${a}" class="${c || ''}">${r}</button>`).join('');
    box.prepend(barra); marcar();
    barra.querySelector('[data-todos]').onchange = e => { logins.forEach(x => e.target.checked ? SEL[tipo].add(x) : SEL[tipo].delete(x)); box.querySelectorAll(`input[data-sel="${tipo}"]`).forEach(i => i.checked = e.target.checked); marcar(); };
    box.querySelectorAll(`input[data-sel="${tipo}"]`).forEach(i => i.onchange = () => { i.checked ? SEL[tipo].add(i.value) : SEL[tipo].delete(i.value); marcar(); });
    barra.querySelectorAll('[data-lote]').forEach(b => b.onclick = () => executarLote(tipo, b.dataset.lote));
  }
  async function executarLote(tipo, acao) {
    const alvo = [...SEL[tipo]].map(l => usuariosMod.find(u => u.usuario === l)).filter(u => u && u.usuario !== meuUsuario && podeMexer(u));
    if (!alvo.length) { msgMod('Nenhum cadastro selecionado que você possa alterar.', true); return; }
    const lista = alvo.map(u => esc(u.nome || u.usuario)).join(', '), n = alvo.length;
    const TXT = { desativar: `Desativar <b>${n}</b> cadastro(s)? Eles saem do CTA e vão para Cadastros desativados.`, bloquear: `Bloquear <b>${n}</b> cadastro(s)? Eles saem do CTA na hora.`,
      excluir: `Excluir <b>${n}</b> cadastro(s)? <b>Esta ação não pode ser desfeita.</b>`, ativar: `Reativar <b>${n}</b> cadastro(s)?`, desbloquear: `Reativar o acesso de <b>${n}</b> cadastro(s)?`,
      restaurar: `Restaurar a senha padrão <b>${SENHA_PADRAO}</b> de <b>${n}</b> cadastro(s)? Cada pessoa cria uma nova no próximo acesso.` };
    let just = '';
    if (acao === 'desativar') { just = await pedirJustificativa('Desativar cadastros', `${TXT[acao]}<br><small>${lista}</small>`, '', 'Sim, desativar'); if (just === null) return; }
    else if (await dialogo({ titulo: 'Confirmar ação em lote', texto: `${TXT[acao]}<br><small>${lista}</small>`, botoes: [['nao', 'Cancelar'], ['sim', 'Confirmar', ['excluir', 'bloquear'].includes(acao) ? 'perigo' : 'primario']] }) !== 'sim') return;
    let ok = 0, falhas = [], ultimo = null;
    for (const u of alvo) {
      try { ultimo = await api('/api/moderador/usuarios', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao, usuario: u.usuario, ...(just ? { justificativa: just } : {}) }) }); ok++; SEL[tipo].delete(u.usuario); }
      catch (e) { falhas.push(`${u.nome || u.usuario}: ${e.message}`); }
    }
    if (ultimo && ultimo.usuarios) desenharUsuarios(ultimo.usuarios); else desenharUsuarios();
    msgMod(`${ok} de ${n} concluído(s).${falhas.length ? ' Não deu: ' + falhas.join(' · ') : ''}`, !!falhas.length);
  }

  const CAD_ABERTOS = new Set();
  // Números do topo do Painel do CTA Administrador (clicáveis: levam à aba)
  function desenharKpisMod() {
    const vis = usuariosMod.filter(u => souAdmin || u.usuario === meuUsuario || podeMexer(u));
    const k = [['cadastros', '👥', vis.filter(u => u.ativo && !u.bloqueado).length, 'Ativos'],
      ['cadastros', '🟢', vis.filter(u => u.ativo && u.online).length, 'Online agora'],
      ['cadastros', '✅', vis.filter(u => u.ativo && u.acessou).length, 'Cadastro validado'],
      ['desativados', '⏸️', vis.filter(u => !u.ativo).length, 'Desativados'],
      ['bloqueados', '🔒', vis.filter(u => u.bloqueado || u.pedido).length, 'Bloqueados / senha'],
      ['cadastros', '🏢', new Set(vis.filter(u => u.ativo).map(u => u.nivel)).size, 'Níveis em uso']];
    $('#mod-kpis').innerHTML = k.map(([aba, ic, v, r]) => `<button type="button" class="mod-kpi" data-ir="${aba}"><span class="mod-kpi-ic">${ic}</span><b>${v}</b><small>${r}</small></button>`).join('');
    $('#mod-kpis').querySelectorAll('[data-ir]').forEach(b => b.onclick = () => document.querySelector(`.aba-mod[data-mod="${b.dataset.ir}"]`).click());
  }
  function desenharUsuarios(lista) {
    if (lista) usuariosMod = lista;
    try { desenharKpisMod(); } catch {}
    const q = semAcentoMod($('#cad-busca').value);
    const box = $('#lista-usuarios'); box.innerHTML = '';
    const ordem = [...usuariosMod].sort((a, b) => String(a.nome || a.usuario).localeCompare(String(b.nome || b.usuario), 'pt-BR', { sensitivity: 'base' }) || String(a.usuario).localeCompare(String(b.usuario), 'pt-BR'));
    let n = 0, totalAtivos = 0;
    for (const u of ordem) {
      if (u.ativo && !u.bloqueado && (souAdmin || podeMexer(u) || u.usuario === meuUsuario)) totalAtivos++;
    }
    // um cadastro com problema não pode esconder os outros: cada linha é montada à parte
    for (const u of ordem) try {
      // Cadastros ativos: sem os desativados e sem os bloqueados (cada um tem a sua aba)
      if (!u.ativo || u.bloqueado) continue;
      if (!souAdmin && !podeMexer(u) && u.usuario !== meuUsuario) continue;
      if (q && !semAcentoMod(`${u.nome} ${u.usuario} ${nomeNivel(u.nivel)}`).includes(q)) continue;
      n++;
      const mexe = podeMexer(u), eu = u.usuario === meuUsuario;
      const l = document.createElement('div');
      l.className = 'linha-usuario cad' + (u.ativo ? '' : ' inativo') + (u.bloqueado ? ' bloq' : '');
      const chefe = u.superior ? usuariosMod.find(x => x.usuario.toLowerCase() === u.superior.toLowerCase()) : null;
      const ponto = seloAcesso(u);
      l.innerHTML = `${mexe && !eu ? caixaSel('ativos', u) : ''}<div class="info"><b>${ponto}</b>
        <span class="papel ${u.nivel === 'admin' ? 'admin' : ''}">${esc(u.usuario)} · ${esc(nomeNivel(u.nivel))} · ${contaAcessos(u)}${u.ativo ? '' : ' · desativado'}${u.bloqueado ? ' · 🔒 bloqueado' : ''}${u.pedido ? ' · pediu nova senha' : ''}${chefe ? ' · gestor: ' + esc(chefe.nome || chefe.usuario) : ''}</span></div>
        ${mexe ? `<button data-a="senha">Senha</button><button data-a="restaurar" title="Volta para a senha padrão e pede uma nova no próximo acesso">Restaurar senha</button>` : ''}
        ${mexe && !eu ? `<button data-a="desativar">Desativar</button><button data-a="bloquear">🔒 Bloquear</button><button data-a="excluir" class="perigo">Excluir</button>` : ''}
        ${mexe && !eu ? `<div class="cad-campos"><label>Nível <select data-c="nivel">${opcoesNivel(u.nivel)}</select></label><label>Superior imediato <select data-c="superior">${opcoesChefe(u)}</select></label></div>` : ''}
        ${mexe ? `<div class="cad-campos cad-contato"><label>📱 Celular (WhatsApp) <input data-k="celular" type="tel" inputmode="tel" maxlength="16" value="${esc(formatarCel(u.celular))}" placeholder="(11) 98765-4321"></label>
          <label>✉️ E-mail <input data-k="email" type="email" maxlength="120" value="${esc(u.email || '')}" placeholder="nome@empresa.com.br"></label>
          <button type="button" data-a="contato">Salvar contato</button>${u.celular || u.email ? '<button type="button" data-a="reenviar" title="Abre o WhatsApp ou o e-mail com os dados de acesso">📲 Enviar acesso</button>' : ''}</div>` : ''}
        <div class="acessos"><span class="rot">Acesso:</span></div>`;
      const acessos = l.querySelector('.acessos');
      // Abaixo de Supervisor, o acesso é definido pelo SUPERIOR IMEDIATO (ou pelo CTA Administrador)
      const abaixoSup = !['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'].includes(u.nivel);
      const souChefe = !!(u.superior && u.superior.toLowerCase() === String(meuUsuario).toLowerCase());
      const defineAcesso = mexe && (souAdmin || !abaixoSup || !u.superior || souChefe);
      if (u.nivel === 'admin') acessos.insertAdjacentHTML('beforeend', '<span class="todos">todos os módulos (CTA Administrador)</span>');
      else if (!mexe) acessos.insertAdjacentHTML('beforeend', '<span class="todos">—</span>');
      else if (!defineAcesso) acessos.insertAdjacentHTML('beforeend', `<span class="todos">definido pelo superior imediato${chefe ? ' (' + esc(chefe.nome || chefe.usuario) + ')' : ''}</span>`);
      else {
        let espera;
        acessos.appendChild(chipsModulos(u.modulos || [], () => {
          clearTimeout(espera);
          espera = setTimeout(async () => {
            try {
              const r = await api('/api/moderador/usuarios', { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ acao: 'modulos', usuario: u.usuario, modulos: marcadosEm(acessos) }) });
              usuariosMod = r.usuarios; msgMod(`Acessos de ${u.nome || u.usuario} salvos.`);
            } catch (e) { msgMod(e.message, true); }
          }, 500);
        }, { nivel: u.nivel, cliente: u.nivel === 'cliente', hubEditar: abaixoSup && u.nivel !== 'cliente', gestaoFb: (souAdmin || ['diretor', 'gerente'].includes(meuNivel)) && u.nivel !== 'cliente' }));
      }
      l.querySelectorAll('select[data-c]').forEach(sel => sel.addEventListener('change', () => {
        const c = sel.dataset.c;
        acaoUsuario(c === 'nivel' ? { acao: 'nivel', usuario: u.usuario, nivel: sel.value } : { acao: 'superior', usuario: u.usuario, superior: sel.value },
          c === 'nivel' ? `Nível de ${u.nome || u.usuario}: ${nomeNivel(sel.value)}.` : 'Superior imediato salvo.');
      }));
      l.querySelectorAll('input[data-k="celular"]').forEach(mascararCel);
      l.querySelectorAll('button[data-a]').forEach(b => b.addEventListener('click', async () => {
        const acao = b.dataset.a, quem = u.nome || u.usuario;
        if (acao === 'contato') {
          const cel = l.querySelector('input[data-k="celular"]').value.trim(), mail = l.querySelector('input[data-k="email"]').value.trim();
          if (cel && celularDigitos(cel).length < 12) { msgMod('Celular incompleto: use DDD + número.', true); return; }
          acaoUsuario({ acao: 'contato', usuario: u.usuario, celular: cel, email: mail }, `Contato de ${quem} salvo.`);
          return;
        }
        if (acao === 'reenviar') { cartaoAcesso({ usuario: u.usuario, nome: u.nome, celular: u.celular, email: u.email, acessou: u.acessou, titulo: '📲 Enviar acesso' }); return; }
        if (acao === 'restaurar') {
          if (await dialogo({ titulo: 'Restaurar senha', texto: `A senha de <b>${esc(quem)}</b> volta a ser a padrão <b>${SENHA_PADRAO}</b> e ele(a) cria uma nova no próximo acesso. Os aparelhos conectados saem da conta. Continuar?`, botoes: [['nao', 'Não'], ['sim', 'Sim, restaurar', 'primario']] }) === 'sim')
            { if (await acaoUsuario({ acao: 'restaurar', usuario: u.usuario }, `Senha de ${quem} restaurada para ${SENHA_PADRAO}.`)) cartaoAcesso({ usuario: u.usuario, nome: u.nome, titulo: '🔑 Senha restaurada' }); }
          return;
        }
        if (acao === 'excluir') {
          if (await dialogo({ titulo: 'Excluir cadastro', texto: `Tem certeza que quer excluir o cadastro de <b>${esc(quem)}</b> (${esc(u.usuario)})? Esta ação não pode ser desfeita.`, botoes: [['nao', 'Não'], ['sim', 'Sim, excluir', 'perigo']] }) === 'sim')
            acaoUsuario({ acao: 'excluir', usuario: u.usuario }, `Cadastro de ${quem} excluído.`);
          return;
        }
        if (acao === 'desativar' || acao === 'bloquear') {
          const txt = acao === 'desativar' ? `Desativar o cadastro de <b>${esc(quem)}</b>? Ele(a) sai do CTA e vai para <b>Cadastros desativados</b>, com o registro de quem desativou.`
            : `Bloquear o acesso de <b>${esc(quem)}</b>? Ele(a) sai do CTA na hora e vai para <b>Cadastros bloqueados</b> até ser desbloqueado(a).`;
          if (acao === 'desativar') {
            const just = await pedirJustificativa('Desativar cadastro', txt, '', 'Sim, desativar');
            if (just !== null) acaoUsuario({ acao, usuario: u.usuario, justificativa: just }, `${quem} foi desativado(a).`);
            return;
          }
          if (await dialogo({ titulo: 'Bloquear cadastro', texto: txt, botoes: [['nao', 'Não'], ['sim', 'Sim, bloquear', 'perigo']] }) === 'sim')
            acaoUsuario({ acao, usuario: u.usuario }, `${quem} foi bloqueado(a).`);
          return;
        }
        if (acao !== 'senha') return acaoUsuario({ acao, usuario: u.usuario }, 'Usuário atualizado.');
        // Troca de senha inline (o Windows/Electron não tem janela "prompt")
        const campo = document.createElement('input');
        campo.placeholder = 'Nova senha'; campo.className = 'campo-inline';
        const ok = document.createElement('button'); ok.textContent = 'OK';
        b.replaceWith(campo); campo.after(ok); campo.focus();
        const enviarSenha = () => acaoUsuario({ acao: 'senha', usuario: u.usuario, senha: campo.value }, `Senha de ${u.usuario} alterada.`);
        ok.addEventListener('click', enviarSenha);
        campo.addEventListener('keydown', ev => { if (ev.key === 'Enter') enviarSenha(); });
      }));
      // só o nome aparece; as opções ficam recolhidas e abrem no canto da linha
      { const cab = document.createElement('div'), det = document.createElement('div'), tg = document.createElement('button');
        cab.className = 'cad-cab'; det.className = 'cad-det';
        const nome = l.querySelector('.info > b'), selEl = l.querySelector(':scope > .cad-sel'); if (selEl) selEl.remove(); while (l.firstChild) det.appendChild(l.firstChild); cab.appendChild(nome);
        tg.type = 'button'; tg.className = 'cad-tg'; tg.title = 'Mostrar opções'; tg.setAttribute('aria-label', 'Mostrar opções de ' + (u.nome || u.usuario)); tg.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
        // foto do cadastro: miniatura no cabeçalho e "trocar foto" nas opções
        const av = document.createElement('span'); av.className = 'cad-av nv-' + u.nivel; av.textContent = String(u.nome || u.usuario).trim().charAt(0).toUpperCase();
        cab.insertBefore(av, nome); if (selEl) { selEl.addEventListener('click', ev => ev.stopPropagation()); cab.prepend(selEl); }
        fotoDe(u.usuario).then(url => { if (url) { av.style.backgroundImage = `url(${url})`; av.textContent = ''; av.classList.add('com-foto'); } });
        {
          const podeFoto = mexe || u.usuario === meuUsuario;
          const fb = document.createElement('div'); fb.className = 'cad-foto-linha';
          fb.innerHTML = (podeFoto ? `<label class="btn-mini">📷 ${FOTOS[u.usuario.toLowerCase()] ? 'Trocar foto' : 'Incluir foto'}<input type="file" accept="image/*" hidden></label>${FOTOS[u.usuario.toLowerCase()] ? '<button type="button" class="btn-mini" data-tirar-foto>Remover foto</button>' : ''}` : '')
            + '<button type="button" class="btn-mini" data-ver-cartao>🪪 Visualizar cartão</button>';
          fb.querySelector('input')?.addEventListener('change', async ev => { const f = ev.target.files[0]; if (!f) return;
            try { await salvarFoto(u.usuario, await fotoParaDataUrl(f)); msgMod(`Foto de ${u.nome || u.usuario} salva.`); desenharUsuarios(); } catch (er) { msgMod(er.message, true); } });
          fb.querySelector('[data-tirar-foto]')?.addEventListener('click', async () => { try { await salvarFoto(u.usuario, ''); msgMod('Foto removida.'); desenharUsuarios(); } catch (er) { msgMod(er.message, true); } });
          fb.querySelector('[data-ver-cartao]').addEventListener('click', () => exibirCracha({ usuario: u.usuario, nome: u.nome, nivel: u.nivel, celular: u.celular }).catch(er => msgMod(er.message, true)));
          det.prepend(fb);
        }
        const meta = document.createElement('span'); meta.className = 'cad-meta';
        meta.innerHTML = `<span class="cad-nivel nv-${esc(u.nivel)}">${esc(nomeNivel(u.nivel))}</span>${chefe ? `<span class="cad-chefe">Gestor: ${esc(chefe.nome || chefe.usuario)}</span>` : ''}`;
        cab.append(meta, tg); l.append(cab, det);
        const abrir = on => { l.classList.toggle('aberto', on); tg.title = on ? 'Recolher opções' : 'Mostrar opções'; if (on) CAD_ABERTOS.add(u.usuario); else CAD_ABERTOS.delete(u.usuario); const rb = $('#cad-recolher'); if (rb) rb.disabled = !CAD_ABERTOS.size; };
        abrir(CAD_ABERTOS.has(u.usuario));
        cab.addEventListener('click', () => abrir(!l.classList.contains('aberto'))); }
      box.appendChild(l);
    } catch (er) { console.error('Cadastro de ' + u.usuario + ' não pôde ser mostrado:', er); }
    if (!n) box.innerHTML = '<div class="vazio">Nenhum cadastro encontrado.</div>';
    else montarLote(box, 'ativos', [...box.querySelectorAll('input[data-sel="ativos"]')].map(i => i.value));
    // aviso claro quando um filtro está escondendo cadastros
    const info = $('#cad-filtro-info');
    if (info) {
      info.classList.toggle('oculto', !q);
      if (q) { info.innerHTML = `Mostrando ${n} de ${totalAtivos} cadastros ativos · filtro “${esc($('#cad-busca').value)}” <button type="button">Limpar filtro</button>`;
        info.querySelector('button').onclick = () => { $('#cad-busca').value = ''; desenharUsuarios(); }; }
    }
    { const ct = $('#cad-contagem'); if (ct) ct.textContent = `${n} cadastro${n === 1 ? '' : 's'} · ordem alfabética`; const rb = $('#cad-recolher'); if (rb) rb.disabled = !CAD_ABERTOS.size; }
    desenharDesativados();
    desenharBloqueados();
    preencherNovo();
  }
  // Cadastros: bolinha online/offline, nome, ✓ verificado (já fez o primeiro acesso) e contador de acessos
  function seloAcesso(u) {
    const on = `<span class="ponto-online ${u.online ? 'on' : ''}" title="${u.online ? 'Online agora' : 'Offline' + (u.ultimoAcesso ? ' · último acesso ' + fmtDataMod(u.ultimoAcesso) : '')}"></span>`;
    const ver = u.acessou ? `<span class="selo-verificado" title="Verificado: já fez o primeiro acesso${u.primeiroAcesso ? ' em ' + fmtDataMod(u.primeiroAcesso) : ''}">✓</span>` : '';
    return `${on}${esc(u.nome || u.usuario)}${ver}`;
  }
  const contaAcessos = u => { const n = u.acessos || 0; const ult = u.ultimoAcesso ? fmtDataMod(u.ultimoAcesso) : ''; return `<span class="n-acessos" title="${ult ? 'Último acesso: ' + ult : 'Nenhum acesso ainda'}">${n} acesso${n === 1 ? '' : 's'}</span> <span class="ult-acesso">${ult ? '(último: ' + ult.replace(',', ' às') + ')' : '(nunca acessou)'}</span>`; };
  // com o painel aberto, atualiza online/acessos a cada 30 s
  setInterval(async () => {
    if ($('#modal-moderador').classList.contains('oculto') || !souGerencia || document.hidden) return;
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#modal-moderador input, #modal-moderador select')) return;
    try { const r = await api('/api/moderador/usuarios'); usuariosMod = r.usuarios; desenharUsuarios(); } catch {}
  }, 30_000);
  const semAcentoMod = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  $('#cad-busca').addEventListener('input', () => desenharUsuarios());
  $('#cad-recolher').addEventListener('click', () => { CAD_ABERTOS.clear(); desenharUsuarios(); });

  // Aba "Bloqueados": contas bloqueadas por senha errada e pedidos de "Esqueci minha senha"
  function desenharBloqueados() {
    const box = $('#lista-bloqueados'); box.innerHTML = '';
    const lista = usuariosMod.filter(u => u.ativo && (u.bloqueado || u.pedido) && podeMexer(u));
    const selo = $('#selo-bloq'); selo.textContent = lista.length; selo.classList.toggle('oculto', !lista.length);
    if (!lista.length) { box.innerHTML = '<div class="vazio">Nenhuma conta bloqueada e nenhum pedido de senha. 👍</div>'; return; }
    for (const u of lista) {
      const l = document.createElement('div'); l.className = 'linha-usuario bloq';
      const quando = u.bloqueado ? (u.bloqueadoEm ? ' em ' + fmtDataMod(u.bloqueadoEm) : '') : '';
      const ponto = seloAcesso(u);
      l.innerHTML = `${caixaSel('bloqueados', u)}<div class="info"><b>${ponto}</b><span class="papel">${esc(u.usuario)} · ${esc(nomeNivel(u.nivel))} · ${u.bloqueado ? (u.bloqueadoPor ? '🔒 bloqueado por ' + esc(nomeDe(u.bloqueadoPor)) : '🔒 bloqueado após 10 tentativas') + quando : '🔑 pediu nova senha em ' + fmtDataMod(u.pedido)}</span></div>
        ${u.bloqueado ? '<button data-a="desbloquear">Desbloquear usuário</button>' : '<button data-a="dispensar">Dispensar pedido</button>'}
        <button data-a="restaurar" class="destaque">Restaurar senha padrão</button>`;
      l.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        const a = b.dataset.a, quem = u.nome || u.usuario;
        acaoUsuario({ acao: a, usuario: u.usuario }, a === 'restaurar' ? `Senha de ${quem} restaurada para ${SENHA_PADRAO} (conta desbloqueada).` : a === 'desbloquear' ? `${quem} desbloqueado(a).` : 'Pedido dispensado.')
          .then(ok => { if (ok && a === 'restaurar') cartaoAcesso({ usuario: u.usuario, nome: u.nome, titulo: '🔑 Senha restaurada' }); });
      }));
      box.appendChild(l);
    }
    montarLote(box, 'bloqueados', lista.map(u => u.usuario));
  }
  const nomeDe = login => { const x = usuariosMod.find(y => y.usuario.toLowerCase() === String(login).toLowerCase()); return x ? (x.nome || x.usuario) : login; };
  // Pede a breve justificativa (obrigatória) num diálogo; devolve o texto ou null se cancelar
  async function pedirJustificativa(titulo, texto, atual, rotuloSim, cls = 'perigo') {
    let campo = null, valor = null;
    while (true) {
      const r = await dialogo({ titulo, texto, extra: `<label class="just-rot">Breve justificativa <small>(obrigatória)</small></label>
          <textarea class="just-campo" style="min-width:min(420px,100%)" maxlength="300" rows="3" placeholder="Ex.: desligado da empresa, fim do contrato, afastamento…">${esc(atual || '')}</textarea>
          <div class="mod-msg just-msg"></div>`,
        botoes: [['nao', 'Cancelar'], ['sim', rotuloSim, cls]],
        aoAbrir: () => { campo = $('#dlg-extra .just-campo'); setTimeout(() => campo?.focus(), 50); if (valor !== null) $('#dlg-extra .just-msg').textContent = 'Escreva pelo menos 3 letras.'; } });
      if (r !== 'sim') return null;
      valor = String(campo?.value || '').trim();
      if (valor.length >= 3) return valor;
    }
  }
  // Aba "Cadastros desativados": quem desativou e quando; reativar ou excluir
  function desenharDesativados() {
    const box = $('#lista-desativados'); box.innerHTML = '';
    const lista = usuariosMod.filter(u => !u.ativo && podeMexer(u)).sort((a, b) => String(b.desativadoEm || '').localeCompare(String(a.desativadoEm || '')));
    const selo = $('#selo-desat'); selo.textContent = lista.length; selo.classList.toggle('oculto', !lista.length);
    if (!lista.length) { box.innerHTML = '<div class="vazio">Nenhum cadastro desativado.</div>'; return; }
    for (const u of lista) {
      const l = document.createElement('div'); l.className = 'linha-usuario desat';
      const por = u.desativadoPor ? `desativado por <b>${esc(nomeDe(u.desativadoPor))}</b>${u.desativadoEm ? ' em ' + fmtDataMod(u.desativadoEm) : ''}` : 'desativado (antes do registro de quem desativou)';
      l.innerHTML = `${caixaSel('desativados', u)}<div class="info"><b>${esc(u.nome || u.usuario)}</b><span class="papel">${esc(u.usuario)} · ${esc(nomeNivel(u.nivel))} · ${por}</span>
          <div class="desat-just"><span>Justificativa</span>${u.justificativa ? esc(u.justificativa) : '<i>sem justificativa registrada</i>'}</div></div>
        <button data-a="just">✏️ Justificativa</button><button data-a="ativar" class="destaque">Reativar</button><button data-a="excluir" class="perigo">Excluir</button>`;
      l.querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
        const quem = u.nome || u.usuario;
        if (b.dataset.a === 'excluir') {
          if (await dialogo({ titulo: 'Excluir cadastro', texto: `Tem certeza que quer excluir o cadastro de <b>${esc(quem)}</b> (${esc(u.usuario)})? Esta ação não pode ser desfeita.`, botoes: [['nao', 'Não'], ['sim', 'Sim, excluir', 'perigo']] }) === 'sim')
            acaoUsuario({ acao: 'excluir', usuario: u.usuario }, `Cadastro de ${quem} excluído.`);
          return;
        }
        if (b.dataset.a === 'just') {
          const just = await pedirJustificativa('Justificativa da desativação', `Cadastro de <b>${esc(quem)}</b>.`, u.justificativa, 'Salvar', 'primario');
          if (just !== null) acaoUsuario({ acao: 'justificativa', usuario: u.usuario, justificativa: just }, 'Justificativa salva.');
          return;
        }
        acaoUsuario({ acao: 'ativar', usuario: u.usuario }, `${quem} foi reativado(a).`);
      }));
      box.appendChild(l);
    }
    montarLote(box, 'desativados', lista.map(u => u.usuario));
  }
  const fmtDataMod = s => { try { return new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return ''; } };

  async function acaoUsuario(dados, ok) {
    try {
      const r = await api('/api/moderador/usuarios', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dados) });
      desenharUsuarios(r.usuarios); msgMod(ok); return r;
    } catch (e) { msgMod(e.message, true); return false; }
  }

  async function abrirModerador(aba) {
    $('#modal-sobre').classList.add('oculto');
    $('#modal-moderador').classList.remove('oculto');
    carregarIndiceFotos().then(() => { if (!$('#modal-moderador').classList.contains('oculto')) desenharUsuarios(); });
    document.querySelectorAll('#modal-moderador .so-admin').forEach(el => el.classList.toggle('oculto', !souAdmin));
    $('#modal-moderador .titulo-mod').textContent = souAdmin ? 'Painel do CTA Administrador' : 'Cadastros de usuários';
    $('#modal-moderador .mod-cab-sub').textContent = souAdmin ? 'Cadastros e acessos da Central Técnica Arpol' : 'Cadastros e acessos da sua equipe';
    const atual = document.querySelector('.aba-mod.ativa');
    if (aba || (atual && atual.classList.contains('oculto'))) document.querySelector(`.aba-mod[data-mod="${aba || 'usuarios'}"]`).click();
    msgMod('Carregando…');
    // o filtro sempre começa vazio (o navegador preenchia sozinho com o login salvo e escondia os cadastros)
    $('#cad-busca').value = '';
    try {
      if (!projetosHub.length || projetosHub.some(p => p.liberado === undefined)) projetosHub = (await api('/api/hub/projetos')).projetos || projetosHub;
      if (!projetosImplMod) { try { projetosImplMod = (await api('/api/implantacoes')).projetos || []; } catch { projetosImplMod = []; } }
      const r = await api('/api/moderador/usuarios');
      if (r.niveis) niveisMod = r.niveis;
      usuariosMod = r.usuarios;
      desenharChipsNovo(); desenharUsuarios(); msgMod('');
    }
    catch (e) { msgMod(e.message, true); }
  }


  document.querySelectorAll('.aba-mod').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.aba-mod').forEach(x => x.classList.toggle('ativa', x === b));
    document.querySelectorAll('.painel-mod').forEach(p => p.classList.toggle('ativo', p.id === 'mod-' + b.dataset.mod));
    msgMod('');
  }));
  // CTA HUB › Conhecimento: Base, Casos e Resumo (só CTA Administrador)
  function trocarConhec(k) {
    document.querySelectorAll('.conh-aba').forEach(x => x.classList.toggle('ativa', x.dataset.conh === k));
    document.querySelectorAll('.conh-pn').forEach(p => p.classList.toggle('ativo', p.dataset.conh === k));
    msgMod('');
    if (k === 'conteudos') { carregarConteudos(); carregarNuvens(); }
    if (k === 'casos') carregarCasos();
    if (k === 'resumo') carregarResumo();
  }
  document.querySelectorAll('.conh-aba').forEach(b => b.addEventListener('click', () => trocarConhec(b.dataset.conh)));
  $('#btn-moderador').addEventListener('click', () => abrirModerador());

  const ICONE = { manual: '📄', video: '🎬', audio: '🎙️', nota: '📝', caso: '✅' };
  const STATUS = { pronto: 'pronto', processando: 'processando…', erro: 'erro' };
  async function carregarConteudos() {
    const box = $('#lista-conteudos'); box.innerHTML = '<div class="vazio">Carregando…</div>';
    try {
      const { conteudos } = await api('/api/moderador/conteudos');
      box.innerHTML = conteudos.length ? '' : '<div class="vazio">Nenhum conteúdo ainda. Envie o primeiro manual!</div>';
      for (const c of conteudos) {
        const l = document.createElement('div'); l.className = 'linha-usuario';
        const det = [c.marca, c.modelo, c.paginas ? c.paginas + ' pág.' : '', c.duracao_seg ? Math.round(c.duracao_seg / 60) + ' min' : '',
          c.andamento ? `lendo: ${c.andamento.feitos} de ${c.andamento.total} trechos` : c.status === 'processando' ? 'na fila' : ''].filter(Boolean).join(' · ');
        l.innerHTML = `<div class="info"><b>${ICONE[c.tipo] || ''} ${esc(c.titulo)}</b><span class="papel">${esc(det)}${c.erro ? ' · ⚠ ' + esc(c.erro) : ''}</span></div>
          <span class="status-ct ${c.status}">${STATUS[c.status] || c.status}</span><button data-apagar>Apagar</button>`;
        l.querySelector('[data-apagar]').addEventListener('click', async () => {
          if (!confirmarAcao(`Apagar "${c.titulo}" da base?`)) return;
          try { await api('/api/moderador/conteudo/apagar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: c.id }) }); carregarConteudos(); }
          catch (e) { msgMod(e.message, true); }
        });
        box.appendChild(l);
      }
      if (conteudos.some(c => c.status === 'processando')) setTimeout(() => { if (!$('#mod-conteudos').classList.contains('ativo') || $('#tela-painel').classList.contains('oculto')) return; carregarConteudos(); }, 8000);
    } catch (e) { box.innerHTML = ''; msgMod(e.message, true); }
  }
  async function carregarNuvens() {
    const box = $('#status-nuvens');
    try {
      const st = await api('/api/moderador/nuvens');
      const chip = (ok, texto) => `<span class="chip ${ok ? 'ok' : ''}">${ok ? '✅' : '⚪'} ${texto}</span>`;
      box.innerHTML = 'Pastas e arquivos restritos: ' +
        chip(st.google.configurado, 'Google Drive') + chip(st.microsoft.configurado, 'OneDrive/SharePoint') +
        chip(st.dropbox.conectado, 'Dropbox') +
        (st.dropbox.configurado && !st.dropbox.conectado ? ' <button id="btn-conectar-dropbox" class="btn-mini">Conectar Dropbox</button>' : '') +
        (st.google.email ? `<div style="width:100%">Google: compartilhe as pastas com <b>${esc(st.google.email)}</b> (leitor).</div>` : '');
      $('#btn-conectar-dropbox')?.addEventListener('click', async () => {
        try { const { url } = await api('/api/moderador/conectar/dropbox', { method: 'POST' }); abrirLink(url);
          msgMod('Autorize no Dropbox e depois volte aqui e toque em ↻ Atualizar.'); }
        catch (e) { msgMod(e.message, true); }
      });
    } catch { box.innerHTML = ''; }
  }

  function confirmarAcao(texto) { try { return window.confirm(texto); } catch { return true; } }
  $('#btn-atualizar-base').addEventListener('click', () => { carregarConteudos(); carregarNuvens(); });

  // ---------- Importação em lote: vários PDF/TXT ou um .zip (cada arquivo vira um conteúdo; o servidor lê um por vez) ----------
  const tituloDoArquivo = n => String(n).split('/').pop().replace(/#U([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\.(pdf|txt|md)$/i, '').replace(/[_]+/g, ' ').trim();
  async function importarLote(arquivos, base, botao) {
    const itens = [];
    for (const f of arquivos) {
      if (/\.zip$/i.test(f.name)) {
        if (!window.JSZip) { msgMod('Carregando o leitor de .zip…'); await carregarScript(['https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js']); }
        const z = await JSZip.loadAsync(f);
        for (const ent of Object.values(z.files)) {
          if (ent.dir || /(^|\/)(__MACOSX|\.)/.test(ent.name) || !/\.(pdf|txt|md)$/i.test(ent.name)) continue;
          itens.push({ nome: ent.name.split('/').pop(), obter: async () => new Blob([await ent.async('arraybuffer')], { type: /\.pdf$/i.test(ent.name) ? 'application/pdf' : 'text/plain' }) });
        }
      } else if (/\.(pdf|txt|md)$/i.test(f.name)) itens.push({ nome: f.name, obter: async () => f });
    }
    if (!itens.length) return msgMod('Nenhum PDF, TXT ou MD encontrado. Vídeo e áudio: envie um por vez.', true);
    const r = { novos: 0, repetidos: 0, falhas: [] };
    botao.disabled = true; $('#ct-barra').classList.remove('oculto');
    try {
      for (const [i, it] of itens.entries()) {
        msgMod(`📦 Enviando ${i + 1} de ${itens.length}: ${it.nome}`);
        $('#ct-barra i').style.width = Math.round(i / itens.length * 100) + '%';
        try {
          const blob = await it.obter();
          if (blob.size > 50 * 1024 * 1024) { r.falhas.push(`${it.nome} (maior que 50 MB)`); continue; }
          const meta = { ...base, tipo: base.tipo === 'nota' ? 'nota' : 'manual', titulo: tituloDoArquivo(it.nome), arquivo: it.nome, link: '', texto: '', lote: true };
          const resp = await fetch(API + '/api/moderador/conteudo', { method: 'POST', body: blob,
            headers: { authorization: 'Bearer ' + token, 'content-type': blob.type || 'application/octet-stream', 'x-meta': btoa(unescape(encodeURIComponent(JSON.stringify(meta)))) } });
          const d = await resp.json().catch(() => ({}));
          if (!resp.ok) r.falhas.push(`${it.nome} (${d.erro || resp.status})`); else if (d.repetido) r.repetidos++; else r.novos++;
        } catch (er) { r.falhas.push(`${it.nome} (${er.message})`); }
      }
    } finally { botao.disabled = false; $('#ct-barra').classList.add('oculto'); $('#ct-barra i').style.width = '0'; }
    msgMod(`📦 ${r.novos} enviado(s) para a base${r.repetidos ? `, ${r.repetidos} já estavam lá` : ''}${r.falhas.length ? `. Não foram: ${r.falhas.join('; ')}` : ''}. O CTA lê um por vez em segundo plano; acompanhe abaixo (pode fechar esta tela).`, !!r.falhas.length && !r.novos);
    $('#form-conteudo').reset(); carregarConteudos();
  }

  $('#form-conteudo').addEventListener('submit', e => {
    e.preventDefault();
    const todos = [...$('#ct-arquivo').files];
    if (todos.length > 1 || (todos[0] && /\.zip$/i.test(todos[0].name))) {
      const base = { tipo: $('#ct-tipo').value, marca: $('#ct-marca').value.trim(), modelo: $('#ct-modelo').value.trim(),
        equipamento: $('#ct-equipamento').value.trim(), assunto: $('#ct-assunto').value.trim() };
      importarLote(todos, base, e.submitter || $('#form-conteudo button[type=submit]')).catch(er => msgMod(er.message, true));
      return;
    }
    const arq = todos[0];
    const meta = { tipo: $('#ct-tipo').value, titulo: $('#ct-titulo').value.trim(), marca: $('#ct-marca').value.trim(),
      modelo: $('#ct-modelo').value.trim(), equipamento: $('#ct-equipamento').value.trim(), assunto: $('#ct-assunto').value.trim(),
      link: $('#ct-link').value.trim(), texto: $('#ct-texto').value.trim(), arquivo: arq?.name };
    if (meta.tipo === 'pasta' && !meta.link) return msgMod('Cole o link da pasta da nuvem.', true);
    if (meta.tipo !== 'pasta' && !meta.titulo) return msgMod('Informe o título.', true);
    if (!arq && !meta.texto && !meta.link) return msgMod('Escolha um arquivo, cole um link ou escreva o texto.', true);
    const botao = e.submitter || $('#form-conteudo button[type=submit]');
    // vídeo/áudio: o aparelho tira o áudio e manda em partes (buffer); o arquivo original não é enviado nem guardado
    const ehMidia = arq && (['audio', 'video'].includes(meta.tipo) || /^(audio|video)\//.test(arq.type) || /\.(mp4|mov|m4v|webm|mkv|avi|3gp|mp3|m4a|wav|ogg|opus|aac|flac)$/i.test(arq.name));
    if (ehMidia) {
      if (!['audio', 'video'].includes(meta.tipo)) meta.tipo = /^audio\//.test(arq.type) || /\.(mp3|m4a|wav|ogg|opus|aac|flac)$/i.test(arq.name) ? 'audio' : 'video';
      botao.disabled = true;
      enviarMidiaEmPartes(arq, meta).then(ok => { if (ok) { e.target.reset(); carregarConteudos(); } }).finally(() => { botao.disabled = false; });
      return;
    }
    if (arq && arq.size > 50 * 1024 * 1024) return msgMod('Arquivo maior que 50 MB. Divida em partes ou comprima.', true);
    botao.disabled = true;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', API + '/api/moderador/conteudo');
    xhr.setRequestHeader('authorization', 'Bearer ' + token);
    xhr.setRequestHeader('x-meta', btoa(unescape(encodeURIComponent(JSON.stringify(meta)))));
    if (arq) xhr.setRequestHeader('content-type', arq.type || 'application/octet-stream');
    $('#ct-barra').classList.remove('oculto');
    xhr.upload.onprogress = ev => { if (ev.lengthComputable) $('#ct-barra i').style.width = Math.round(ev.loaded / ev.total * 100) + '%'; };
    xhr.onload = () => {
      botao.disabled = false; $('#ct-barra').classList.add('oculto'); $('#ct-barra i').style.width = '0';
      let d = {}; try { d = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 200) {
        msgMod(d.total != null ? (d.quantidade ? `Pasta sincronizada: ${d.quantidade} arquivo(s) novo(s) entrando na base${d.jaNaBase ? ` (${d.jaNaBase} já estavam lá)` : ''}. O CTA lê um por vez em segundo plano.` : `Nada novo: os ${d.total} arquivo(s) da pasta já estão na base.`)
          : 'Enviado! O CTA está lendo o conteúdo. Arquivos grandes podem levar alguns minutos.');
        e.target.reset(); carregarConteudos();
      } else msgMod(d.erro || 'Falha no envio (' + xhr.status + ').', true);
    };
    xhr.onerror = () => { botao.disabled = false; $('#ct-barra').classList.add('oculto'); msgMod('Falha de conexão no envio.', true); };
    xhr.send(arq || null);
  });

  // ---------- Vídeo/áudio em buffer: transcrição grátis, sem guardar o arquivo ----------
  // 1) decodifica o áudio no próprio aparelho já em 16 kHz; 2) junta os canais (mono); 3) manda partes de 5 min (WAV)
  // 4) o servidor transcreve cada parte (Google) e grava os blocos de texto no Supabase; o vídeo nunca sai do aparelho.
  const MIDIA_PARTE_SEG = 300;
  function wav16(amostras, taxa) {
    const n = amostras.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    txt(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); txt(8, 'WAVE'); txt(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, taxa, true); v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, amostras[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([buf], { type: 'audio/wav' });
  }
  async function decodificarAudio(arq) {
    let dados = await arq.arrayBuffer();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    let ctx; try { ctx = new Ctx({ sampleRate: 16000 }); } catch { ctx = new Ctx(); }
    try { return await new Promise((ok, erro) => { const p = ctx.decodeAudioData(dados, ok, erro); if (p && p.then) p.then(ok, erro); }); }
    finally { dados = null; try { ctx.close(); } catch {} }
  }
  function parteMono(audio, ini, fim) {
    // mistura os canais e (se o aparelho não decodificou em 16 kHz) reduz a taxa para 16 kHz
    const taxa = audio.sampleRate, alvo = 16000, passo = taxa / alvo, can = [];
    for (let c = 0; c < audio.numberOfChannels; c++) can.push(audio.getChannelData(c));
    const a0 = Math.floor(ini * taxa), a1 = Math.min(audio.length, Math.floor(fim * taxa)), n = Math.floor((a1 - a0) / passo), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const k = a0 + Math.floor(i * passo); let s = 0; for (const ch of can) s += ch[k]; out[i] = s / can.length; }
    return wav16(out, alvo);
  }
  async function enviarMidiaEmPartes(arq, meta) {
    const barra = $('#ct-barra'), fio = $('#ct-barra i');
    const pausaMs = ms => new Promise(r => setTimeout(r, ms));
    barra.classList.remove('oculto'); fio.style.width = '2%';
    msgMod('🎧 Tirando o áudio do arquivo neste aparelho (o vídeo não é enviado)…');
    let audio;
    try { audio = await decodificarAudio(arq); }
    catch { barra.classList.add('oculto'); msgMod('Não consegui tirar o áudio deste arquivo neste aparelho (formato não suportado ou vídeo longo demais para a memória). Tente no computador ou divida o vídeo.', true); return false; }
    const duracao = audio.duration, partes = Math.max(1, Math.ceil(duracao / MIDIA_PARTE_SEG));
    let id;
    try { ({ id } = await api('/api/moderador/midia/iniciar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...meta, partes, duracao }) })); }
    catch (e) { barra.classList.add('oculto'); msgMod(e.message, true); return false; }
    let erroFinal = '';
    for (let i = 0; i < partes; i++) {
      const ini = i * MIDIA_PARTE_SEG, fim = Math.min(duracao, ini + MIDIA_PARTE_SEG);
      const corpo = parteMono(audio, ini, fim);
      let feito = false;
      for (let tent = 1; tent <= 5 && !feito; tent++) {
        msgMod(`📝 Transcrevendo parte ${i + 1} de ${partes} (${fmtTempo(ini)}–${fmtTempo(fim)})${tent > 1 ? ` · tentativa ${tent}` : ''}…`);
        try {
          const r = await fetch(`${API}/api/moderador/midia/parte?id=${encodeURIComponent(id)}&i=${i}&inicio=${Math.floor(ini)}`, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'audio/wav' }, body: corpo });
          const d = await r.json().catch(() => ({}));
          if (r.ok) { feito = true; break; }
          if (r.status === 429 && d.diaria) { erroFinal = `Transcrito até ${fmtTempo(ini)}: ${d.erro}`; break; }
          if (r.status === 429 || r.status >= 500) { await pausaMs(Math.min(60000, 15000 * tent)); continue; }   // limite por minuto: espera e tenta de novo
          erroFinal = d.erro || `Falha na parte ${i + 1} (${r.status}).`; break;
        } catch { await pausaMs(5000 * tent); }
      }
      if (!feito && !erroFinal) erroFinal = `A parte ${i + 1} não pôde ser transcrita agora.`;
      if (erroFinal && /cota gratuita diária/.test(erroFinal)) break;
      fio.style.width = Math.round((i + 1) / partes * 100) + '%';
    }
    audio = null;
    try { await api('/api/moderador/midia/concluir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, duracao, erro: erroFinal }) }); } catch {}
    barra.classList.add('oculto'); fio.style.width = '0';
    msgMod(erroFinal ? '⚠️ ' + erroFinal : `✅ Pronto! ${partes} parte(s) transcritas e gravadas na base. O vídeo não foi guardado, só o texto.`, !!erroFinal);
    return !erroFinal;
  }
  const fmtTempo = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };

  async function carregarCasos() {
    const box = $('#lista-casos'); box.innerHTML = '<div class="vazio">Carregando…</div>';
    try {
      const { casos, automaticos = [] } = await api('/api/moderador/casos');
      $('#selo-casos').textContent = casos.length; $('#selo-casos').classList.toggle('oculto', !casos.length);
      box.innerHTML = casos.length ? '' : '<div class="vazio">Nenhum caso aguardando aprovação.</div>';
      for (const c of casos) {
        const d = document.createElement('div'); d.className = 'caso-card';
        d.innerHTML = `<div><b>${esc([c.marca, c.modelo, c.equipamento].filter(Boolean).join(' · ') || 'Equipamento não informado')}</b> — por ${esc(c.usuario || '')}</div>
          <div><b>Problema:</b> ${esc(c.problema)}</div><div><b>Causa:</b> ${esc(c.causa || '—')}</div><div><b>Solução:</b> ${esc(c.solucao)}</div>
          <div class="acoes"><button class="btn-mini" data-a="aprovar">✅ Aprovar</button><button class="btn-mini" data-a="rejeitar">✖ Rejeitar</button></div>`;
        d.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', async () => {
          b.disabled = true;
          try { await api('/api/moderador/casos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: c.id, acao: b.dataset.a }) });
            msgMod(b.dataset.a === 'aprovar' ? 'Caso aprovado: já faz parte da base.' : 'Caso rejeitado.'); carregarCasos(); }
          catch (e) { b.disabled = false; msgMod(e.message, true); }
        }));
        box.appendChild(d);
      }
      if (automaticos.length) {
        const t = document.createElement('div'); t.className = 'vazio'; t.innerHTML = '<b>🤖 Gravados sozinhos pelo bot (últimos 20)</b> — já valem na base; revogue o que estiver errado.'; box.appendChild(t);
        for (const c of automaticos) {
          const d = document.createElement('div'); d.className = 'caso-card';
          d.innerHTML = `<div><b>${esc([c.marca, c.modelo, c.equipamento].filter(Boolean).join(' · ') || 'Equipamento não informado')}</b> — relato de ${esc(c.usuario || '')}</div>
            <div><b>Problema:</b> ${esc(c.problema)}</div><div><b>Causa:</b> ${esc(c.causa || '—')}</div><div><b>Solução:</b> ${esc(c.solucao)}</div>
            <div class="acoes"><button class="btn-mini">↩ Revogar</button></div>`;
          d.querySelector('button').addEventListener('click', async ev => {
            ev.target.disabled = true;
            try { await api('/api/moderador/casos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: c.id, acao: 'revogar' }) }); msgMod('Caso revogado: saiu da base.'); carregarCasos(); }
            catch (e) { ev.target.disabled = false; msgMod(e.message, true); }
          });
          box.appendChild(d);
        }
      }
    } catch (e) { box.innerHTML = ''; msgMod(e.message, true); }
  }

  async function carregarRevisao() {
    const box = $('#resumo-revisao'); if (!box) return;
    try {
      const { itens } = await api('/api/moderador/revisao');
      box.innerHTML = '';
      if (!itens.length) { box.innerHTML = '<div>Nada para revisar.</div>'; return; }
      for (const it of itens) {
        const d = document.createElement('div'); d.className = 'rev-item';
        d.innerHTML = `<div><b>Pergunta:</b> ${esc(it.pergunta || '(não localizada)')}</div><div><b>Resposta do bot:</b> ${esc(it.resposta.slice(0, 500))}${it.resposta.length > 500 ? '…' : ''}</div>
          ${it.comentario ? `<div><b>Comentário do técnico:</b> <i>${esc(it.comentario)}</i></div>` : ''}${it.fontes.length ? `<div><b>Fontes usadas:</b> ${it.fontes.map(esc).join('; ')}</div>` : '<div><b>Fontes usadas:</b> nenhuma</div>'}
          <textarea rows="3" placeholder="Resposta correta (cite o manual e a página, se houver)"></textarea><input placeholder="Fonte (opcional): manual, página">
          <div class="rev-bt"><button data-a="corrigir">Salvar correção na base</button><button data-a="descartar">Descartar</button></div>`;
        d.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', async () => {
          const correcao = d.querySelector('textarea').value, fonte = d.querySelector('input').value;
          if (b.dataset.a === 'corrigir' && correcao.trim().length < 10) { msgMod('Escreva a resposta correta (mínimo de 10 letras).', true); return; }
          b.disabled = true;
          try { await api('/api/moderador/revisao', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: it.id, acao: b.dataset.a, pergunta: it.pergunta, correcao, fonte }) });
            msgMod(b.dataset.a === 'corrigir' ? 'Correção salva: o bot já pode usá-la.' : 'Descartado.'); d.remove(); }
          catch (e) { b.disabled = false; msgMod(e.message, true); }
        }));
        box.appendChild(d);
      }
    } catch (e) { box.innerHTML = ''; msgMod(e.message, true); }
  }

  async function carregarResumo() {
    try {
      const r = await api('/api/moderador/resumo');
      if (!r.banco) { $('#resumo-numeros').innerHTML = '<div style="grid-column:1/-1">Banco de dados ainda não configurado no servidor.</div>'; return; }
      const n = r.resumo || {};
      const itens = [['Conteúdos', n.conteudos], ['Manuais', n.manuais], ['Áudios/vídeos', n.midias], ['Casos aprovados', n.casos_aprovados],
        ['Casos pendentes', n.casos_pendentes], ['Perguntas', n.perguntas], ['👍', n.avaliacoes_positivas], ['👎', n.avaliacoes_negativas], ['Sem resposta', n.perguntas_sem_resposta]];
      $('#resumo-numeros').innerHTML = itens.map(([t, v]) => `<div><b>${v ?? 0}</b>${t}</div>`).join('');
      $('#resumo-lacunas').innerHTML = (r.lacunas || []).map(l => `<div>${esc(l.pergunta)}</div>`).join('') || '<div>Nenhuma ainda.</div>';
      carregarRevisao();
      $('#resumo-negativas').innerHTML = (r.negativas || []).map(l => `<div>${esc(l.texto.slice(0, 160))}…${l.comentario ? '<br><i>' + esc(l.comentario) + '</i>' : ''}</div>`).join('') || '<div>Nenhuma ainda.</div>';
    } catch (e) { msgMod(e.message, true); }
  }
  // login sugerido (nome.sobrenome) enquanto digita o nome; se o administrador ajustar o login à mão, o sistema para de sobrescrever
  { let tempo = 0; const nomeEl = $('#nu-nome'), loginEl = $('#nu-usuario'), dica = $('#nu-login-dica');
    loginEl.addEventListener('input', () => { loginEl.dataset.manual = loginEl.value ? '1' : ''; });
    nomeEl.addEventListener('input', () => { clearTimeout(tempo); tempo = setTimeout(async () => { if (loginEl.dataset.manual === '1') return; try { const r = await api('/api/moderador/sugerir-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: nomeEl.value }) }); if (loginEl.dataset.manual !== '1') { loginEl.value = r.login || ''; dica.textContent = r.login ? `Login gerado: ${r.login}. Você pode ajustar antes de salvar.` : 'O login é gerado pelo nome completo (nome.sobrenome).'; } } catch {} }, 300); });
    $('#form-novo-usuario').addEventListener('reset', () => { loginEl.dataset.manual = ''; dica.textContent = 'O login é gerado pelo nome completo (nome.sobrenome) e você pode ajustar antes de salvar.'; }); }
  $('#form-novo-usuario').addEventListener('submit', async e => {
    e.preventDefault();
    const novo = { usuario: $('#nu-usuario').value.trim(), nome: $('#nu-nome').value.trim() };
    if (!novo.usuario && !novo.nome) { msgMod('Informe o nome completo: o login é gerado a partir dele.', true); $('#nu-nome').focus(); return; }
    if (novo.usuario && (!RX_LOGIN.test(novo.usuario) || novo.usuario.length < 3)) { msgMod('Login inválido: use só letras minúsculas, números e ponto, sem espaço nem acento, sem ponto no começo, no fim ou repetido (ex.: maria.souza).', true); $('#nu-usuario').focus(); return; }
    const celular = $('#nu-celular').value.trim(), email = $('#nu-email').value.trim();
    if (celular && celularDigitos(celular).length < 12) { msgMod('Celular incompleto: use DDD + número, ex.: (11) 98765-4321.', true); $('#nu-celular').focus(); return; }
    const feito = await acaoUsuario({ acao: 'adicionar', ...novo, celular, email, nivel: $('#nu-papel').value, superior: $('#nu-superior').value, modulos: marcadosEm($('#nu-modulos')) }, `Usuário adicionado com a senha padrão ${SENHA_PADRAO}.`);
    if (feito) {
      novo.usuario = feito.login || novo.usuario;   // login que o servidor realmente criou (gerado ou ajustado)
      if (novaFoto) { try { await salvarFoto(novo.usuario, novaFoto); desenharUsuarios(); } catch (er) { msgMod('Usuário criado, mas a foto não foi salva: ' + er.message, true); } }
      novaFoto = ''; mostrarNovaFoto();
      e.target.reset(); desenharChipsNovo(); preencherNovo();
      cartaoAcesso({ ...novo, celular: celularDigitos(celular), email, envio: feito.envio, novo: true, titulo: '✅ Cadastro concluído' });
    }
  });
  $('#btn-recarregar').addEventListener('click', async () => {
    try { const r = await api('/api/moderador/recarregar', { method: 'POST' });
      msgMod(`Base recarregada: ${r.base.documentos} manuais, ${r.base.videos} vídeos.`); }
    catch (e) { msgMod(e.message, true); }
  });

  // ---------- voz masculina / feminina (troca também as imagens) ----------
  function aplicarVoz(v, avisar = false) {
    VOZ = v === 'f' ? 'f' : 'm';
    guardar.salvar('sat_voz', VOZ);
    document.querySelectorAll('[data-avatar]').forEach(img => { img.src = VOZ === 'f' ? 'assets/avatar-f.png' : 'assets/avatar.png'; });
    document.querySelectorAll('[data-capa]').forEach(img => { img.src = VOZ === 'f' ? 'assets/capa-f.jpg' : 'assets/capa.jpg'; });
    document.body.classList.toggle('tema-f', VOZ === 'f');
    document.querySelectorAll('.opcao-voz[data-voz]').forEach(b => b.classList.toggle('ativa', b.dataset.voz === VOZ));
    document.querySelectorAll('.conversa-titulo').forEach(el => { el.textContent = VOZ === 'f' ? 'Conversa com a Ona' : 'Conversa com o On'; });
    if (projetosHub.length) desenharHub();
    if (avisar) falar(VOZ === 'f' ? 'Olá! Eu sou a Ona. A partir de agora eu te acompanho.' : 'Olá! Eu sou o On. A partir de agora eu te acompanho.');
  }
  document.querySelectorAll('.opcao-voz[data-voz]').forEach(b => b.addEventListener('click', () => { pararFala(); aplicarVoz(b.dataset.voz, true); }));
  aplicarVoz(VOZ);

  // ---------- eventos extras ----------
  $('#form-login').addEventListener('submit', entrar);
  // "Esqueci minha senha": pede ao administrador a restauração (aparece na aba Bloqueados do painel)
  $('#link-esqueci').addEventListener('click', async e => {
    e.preventDefault();
    const usuario = $('#login-usuario').value.trim(), msg = $('#login-erro');
    msg.classList.remove('ok');
    if (!usuario) { msg.textContent = 'Digite o seu usuário (login) acima e toque de novo em "Esqueci minha senha".'; $('#login-usuario').focus(); return; }
    const end = $('#login-servidor').value.trim().replace(/\/$/, '');
    if (end) { API = /^https?:\/\//i.test(end) ? end : 'https://' + end; guardar.salvar('sat_servidor', API); }
    try {
      const r = await fetch(API + '/api/esqueci-senha', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro || 'Não foi possível enviar o pedido.');
      msg.textContent = '✅ ' + d.msg; msg.classList.add('ok');
    } catch (err) { msg.textContent = /fetch|network/i.test(err.message) ? 'Sem conexão com o servidor.' : err.message; }
  });
  $('#link-privacidade').addEventListener('click', e => { e.preventDefault(); abrirLink((API || location.origin) + '/privacidade.html'); });
  $('#link-servidor').addEventListener('click', e => { e.preventDefault(); $('#campo-servidor').classList.toggle('oculto'); });
  // "Painel do moderador" só aparece nas configurações abertas a partir da tela principal do CTA
  function ajustarBotaoModerador() {
    const naPrincipal = !$('#tela-hub').classList.contains('oculto')
      && ['#tela-painel', '#tela-supply', '#tela-modulo', '#tela-team', '#tela-feedback', '#tela-activemind', '#tela-tst'].every(id => $(id).classList.contains('oculto'));
    $('#btn-moderador').classList.toggle('oculto', !(souGerencia && naPrincipal));
  }
  $('#btn-menu').addEventListener('click', () => { ajustarBotaoModerador(); $('#modal-sobre').classList.remove('oculto'); abaCfg('conta'); if (!novaVersao) verificarAtualizacao(true); });
  $('#btn-verificar').addEventListener('click', () => verificarAtualizacao(true));
  $('#btn-atualizar').addEventListener('click', atualizar);
  $('#btn-sair').addEventListener('click', () => sair());
  document.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', () => {
    if (b.closest('#modal-video')) fecharVideo(); else b.closest('.modal').classList.add('oculto');
  }));
  document.querySelectorAll('[data-versao]').forEach(el => { el.textContent = rotulo(VERSAO); });

  // ---------- CTA HUB: tela inicial com os módulos ----------
  let projetoAberto = null;
  const ROTULO_STATUS = { ativo: 'Ativo', desenvolvimento: 'Em desenvolvimento', oculto: 'Oculto' };
  const imagemDe = p => {
    const i = p.chave === 'cyberbot' && !p.imagem ? 'assets/projeto-cyberbot.jpg' : p.imagem;
    // imagens do próprio app levam a versão, para o aparelho trocar a arte quando ela mudar
    return /^assets\//.test(i || '') ? i + '?v=' + (window.SAT_VERSAO || '') : i;
  };

  function capaHtml(p) {
    const img = imagemDe(p);
    return img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<span>${esc(p.icone || '📁')}</span>`;
  }

  // ---------- Favoritos (faixa em destaque acima dos módulos) ----------
  // Guardados por pessoa neste aparelho. Supervisor ou acima começa com o CTA Team favoritado (pode tirar ou mover).
  const chaveFav = () => 'cta_favoritos_' + (meuUsuario || '').toLowerCase();
  function favoritos() {
    const salvo = guardar.ler(chaveFav());
    if (salvo !== null && salvo !== undefined) { try { return JSON.parse(salvo); } catch { return []; } }
    return rankNivel(meuNivel) <= 4 ? ['field'] : [];
  }
  const salvarFav = l => guardar.salvar(chaveFav(), JSON.stringify(l));
  const ehFav = ch => favoritos().includes(ch);
  function alternarFav(ch) { const l = favoritos(); salvarFav(l.includes(ch) ? l.filter(x => x !== ch) : [...l, ch]); desenharFavoritos(); }
  function moverFav(ch, dir) { const l = favoritos(), i = l.indexOf(ch), j = i + dir; if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; salvarFav(l); desenharFavoritos(); }
  function dadosCartao(ch) {
    if (ch === 'hub') return { chave: 'hub', nome: 'CTA HUB', descricao: 'Painel: dashboard e aplicações da Central Técnica Arpol.', imagem: 'assets/hub.jpg', liberado: HUB.ok, status: 'ativo' };
    if (ch === 'admin') return souAdmin ? { chave: 'admin', nome: 'CTA ADMIN', descricao: 'Mensagens para os administradores e anotações de trabalho.', imagem: 'assets/admin.jpg', liberado: true, status: 'ativo' } : null;
    return projetosHub.find(p => p.chave === ch);
  }
  function abrirCartao(ch) { if (ch === 'admin') return abrirAdmin(); if (ch === 'hub') { if (HUB.ok) abrirPainel(); else abrirProjeto(dadosCartao('hub')); return; } const p = projetosHub.find(x => x.chave === ch); if (p) abrirProjeto(p); }
  // Dica ao passar o mouse em QUALQUER cartão de módulo (inclusive bloqueados): nome + descrição
  const DICA = document.createElement('div'); DICA.className = 'dica-mod oculto'; DICA.setAttribute('role', 'tooltip'); document.body.appendChild(DICA);
  let dicaAlvo = null;
  document.addEventListener('mouseover', ev => {
    const c = ev.target.closest && ev.target.closest('[data-dica-nome]');
    if (!c || ev.target.closest('.card-canto, .fav-acoes')) { DICA.classList.add('oculto'); dicaAlvo = null; return; }
    if (c === dicaAlvo) return;
    dicaAlvo = c;
    const d = c.dataset;
    DICA.innerHTML = `<div class="dica-t">${esc(d.dicaNome)}${d.dicaBloq ? ' <span class="dica-bloq">🔒 sem acesso</span>' : ''}</div>`
      + (d.dicaDesc ? `<div class="dica-d">${esc(d.dicaDesc)}</div>` : '') + (d.dicaExtra ? `<div class="dica-x">${esc(d.dicaExtra)}</div>` : '')
      + (d.dicaBloq ? '<div class="dica-x">Peça a liberação ao seu superior imediato.</div>' : '');
    DICA.classList.remove('oculto');
    const r = c.getBoundingClientRect(), w = DICA.offsetWidth, h = DICA.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8;
    if (y + h > innerHeight - 8) y = r.top - h - 8;
    DICA.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'; DICA.style.top = Math.max(8, y) + 'px';
  });
  document.addEventListener('scroll', ev => { if (dicaAlvo && (ev.target === document || (ev.target.contains && ev.target.contains(dicaAlvo)))) { DICA.classList.add('oculto'); dicaAlvo = null; } }, true);
  document.addEventListener('pointerdown', () => { DICA.classList.add('oculto'); dicaAlvo = null; });
  function desenharFavoritos() {
    const lista = favoritos().map(dadosCartao).filter(p => p && p.liberado !== false);
    const box = $('#hub-fav-grade');
    $('#hub-favoritos').classList.toggle('oculto', !lista.length);
    box.innerHTML = lista.map((p, i) => `<div class="fav-card${p.aviso ? ' aviso-' + p.aviso.nivel : ''}${p.alerta ? ' alerta-novo' : ''}" data-fav="${esc(p.chave)}" data-dica-nome="${esc(p.nome)}" data-dica-desc="${esc(p.descricao || '')}" role="button" tabindex="0">
        <div class="fav-capa">${capaHtml(p)}</div>
        <div class="fav-corpo"><div class="fav-t">${esc(p.nome)}</div><div class="fav-d">${esc(p.descricao || '')}</div>
          ${p.aviso ? `<span class="selo-aviso ${p.aviso.nivel} estatico">${ROTULO_AVISO[p.aviso.nivel]} · ${p.aviso.total}</span>` : '<span class="fav-abrir">Abrir →</span>'}</div>
        <div class="fav-acoes">
          <button type="button" data-fav-mover="-1" title="Mover para a esquerda" ${i === 0 ? 'disabled' : ''}>‹</button>
          <button type="button" data-fav-tirar title="Tirar dos favoritos">★</button>
          <button type="button" data-fav-mover="1" title="Mover para a direita" ${i === lista.length - 1 ? 'disabled' : ''}>›</button>
        </div></div>`).join('');
  }
  $('#hub-fav-grade').addEventListener('click', e => {
    const c = e.target.closest('[data-fav]'); if (!c) return;
    const ch = c.dataset.fav;
    if (e.target.closest('[data-fav-tirar]')) return alternarFav(ch);
    const m = e.target.closest('[data-fav-mover]'); if (m) return moverFav(ch, Number(m.dataset.favMover));
    abrirCartao(ch);
  });
  $('#hub-fav-grade').addEventListener('keydown', e => { if (e.key === 'Enter') { const c = e.target.closest('[data-fav]'); if (c) abrirCartao(c.dataset.fav); } });
  // menu do canto do cartão: favoritar / mudar de lugar
  function menuCanto(ch, ancora) {
    const m = $('#canto-menu'), r = ancora.getBoundingClientRect();
    m.innerHTML = `<button type="button" data-cm="fav">${ehFav(ch) ? '☆ Tirar dos favoritos' : '★ Favoritar (destaque no topo)'}</button>
      <button type="button" data-cm="mover">✋ Mudar de lugar</button>${(projetosHub.find(p => p.chave === ch) || {}).podeExcluir ? `<button type="button" data-cm="ocultar">${(projetosHub.find(p => p.chave === ch) || {}).status === 'oculto' ? '👁️ Reexibir módulo' : '🙈 Ocultar módulo'}</button><button type="button" data-cm="excluir" class="perigo">🗑️ Excluir módulo</button>` : ''}`;
    m.style.top = Math.min(window.innerHeight - 190, r.bottom + 6) + 'px';
    m.style.left = Math.max(8, Math.min(window.innerWidth - 250, r.right - 240)) + 'px';
    m.dataset.ch = ch; m.classList.remove('oculto');
  }
  $('#canto-menu').addEventListener('click', e => {
    const b = e.target.closest('[data-cm]'); const m = $('#canto-menu'); if (!b) return;
    m.classList.add('oculto');
    if (b.dataset.cm === 'fav') alternarFav(m.dataset.ch); else if (b.dataset.cm === 'excluir') excluirModulo(m.dataset.ch); else if (b.dataset.cm === 'ocultar') ocultarModulo(m.dataset.ch); else alternarLayout();
  });
  async function ocultarModulo(ch) {
    const p = projetosHub.find(x => x.chave === ch); if (!p || !p.podeExcluir) return;
    const ocultar = p.status !== 'oculto';
    try { await api('/api/moderador/projetos/ocultar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chave: ch, ocultar }) });
      $('#hub-msg').textContent = ocultar ? `Módulo "${p.nome}" oculto: só você vê o cartão.` : `Módulo "${p.nome}" visível de novo.`; carregarHub(); }
    catch (err) { $('#hub-msg').textContent = err.message; }
  }
  async function excluirModulo(ch) {
    const p = projetosHub.find(x => x.chave === ch); if (!p || !p.podeExcluir) return;
    if (!confirm(`Excluir o módulo "${p.nome}" do CTA HUB?\n\nO cartão some para todos. Os dados do módulo não são apagados.`)) return;
    try { await api('/api/moderador/projetos/apagar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chave: ch }) }); $('#hub-msg').textContent = `Módulo "${p.nome}" excluído.`; carregarHub(); }
    catch (err) { $('#hub-msg').textContent = err.message; }
  }
  document.addEventListener('click', e => { if (!e.target.closest('#canto-menu') && !e.target.closest('.card-canto')) $('#canto-menu').classList.add('oculto'); });

  // ---------- Alerta sonoro de avisos novos (com o CTA aberto, mesmo em segundo plano) ----------
  // Som padrão: dois toques. Diretoria (ou Extrema urgência): sirene, som diferente e mais longo.
  const SOM = { ctx: null };
  function audioCtx() { try { SOM.ctx = SOM.ctx || new (window.AudioContext || window.webkitAudioContext)(); if (SOM.ctx.state === 'suspended') SOM.ctx.resume(); } catch {} return SOM.ctx; }
  document.addEventListener('pointerdown', () => { audioCtx(); if (window.Notification && Notification.permission === 'default' && token) Notification.requestPermission().catch(() => {}); }, { once: true });
  function tom(ctx, f0, f1, ini, dur, vol = .25, tipo = 'sine') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = tipo; o.frequency.setValueAtTime(f0, ctx.currentTime + ini); if (f1 !== f0) o.frequency.linearRampToValueAtTime(f1, ctx.currentTime + ini + dur);
    g.gain.setValueAtTime(0, ctx.currentTime + ini); g.gain.linearRampToValueAtTime(vol, ctx.currentTime + ini + .02); g.gain.setValueAtTime(vol, ctx.currentTime + ini + dur - .05); g.gain.linearRampToValueAtTime(0, ctx.currentTime + ini + dur);
    o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + ini); o.stop(ctx.currentTime + ini + dur + .02);
  }
  function tocarAlerta(diretoria) {
    const ctx = audioCtx(); if (!ctx) return;
    if (diretoria) { for (let i = 0; i < 4; i++) { tom(ctx, 620, 1350, i * .9, .45, .3, 'sawtooth'); tom(ctx, 1350, 620, i * .9 + .45, .45, .3, 'sawtooth'); } }
    else { tom(ctx, 880, 880, 0, .16, .22); tom(ctx, 1320, 1320, .2, .28, .22); tom(ctx, 880, 880, .9, .16, .18); tom(ctx, 1320, 1320, 1.1, .28, .18); }
    try { navigator.vibrate?.(diretoria ? [600, 200, 600, 200, 600, 200, 900] : [250, 120, 250]); } catch {}
  }
  const chaveVistos = () => 'cta_avisos_tocados_' + (meuUsuario || '').toLowerCase();
  async function checarAvisosNovos() {
    if (!token || document.body.classList.contains('perfil-cliente')) return;
    let r; try { r = await api('/api/avisos/novos'); } catch { return; }
    let vistos = []; try { vistos = JSON.parse(guardar.ler(chaveVistos()) || '[]'); } catch {}
    const novos = (r.itens || []).filter(a => !vistos.includes(a.id));
    if (!novos.length) return;
    guardar.salvar(chaveVistos(), JSON.stringify([...vistos, ...novos.map(a => a.id)].slice(-300)));
    const dir = novos.some(a => a.diretoria);
    tocarAlerta(dir);
    if (window.Notification && Notification.permission === 'granted' && document.hidden) {
      for (const a of novos.slice(0, 3)) { try { new Notification(a.diretoria ? '🔴 CTA · Diretoria' : '🔔 CTA · Novo aviso', { body: a.titulo, tag: a.id, requireInteraction: a.diretoria }); } catch {} }
    }
    if (!$('#tela-hub').classList.contains('oculto')) carregarHub();
  }
  setInterval(checarAvisosNovos, 30_000);
  setTimeout(checarAvisosNovos, 6000);

  // ---------- Central de avisos: reuniões, chamados e cursos pela Arpol ----------
  const AVISOS = { itens: [] };
  const ROTULO_AVISO = { verde: '🟢 Aviso', amarelo: '🟡 Aviso', vermelho: '🔴 Urgente', extremo: '🚨 EXTREMA URGÊNCIA' };
  const ICONE_TIPO = { reuniao: '📅 Reunião', chamado: '🛠️ Ação / Providência', curso: '🎓 Curso pela Arpol', thermal: '🌡️ Alerta térmico' };
  const quandoTxt = iso => iso ? new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  function htmlAviso(a) {
    return `<div class="av-item ${a.nivel}" data-av="${esc(a.id)}">
      <div class="av-tipo">${ICONE_TIPO[a.tipo] || '🔔'}${a.tipo === 'chamado' ? ` · <b>${a.criticidade === 'extremo' ? 'Extrema urgência' : a.criticidade + ' · ' + esc(a.criticidadeNome)}</b>` : ''}${a.lembrete ? ' · <b>⏰ é amanhã</b>' : ''}</div>
      <div class="av-tit">${esc(a.titulo)}</div>
      ${a.texto ? `<div class="av-txt">${esc(a.texto)}</div>` : ''}
      <div class="av-meta">${a.quando ? '🕒 ' + quandoTxt(a.quando) + ' · ' : ''}${a.local ? '📍 ' + esc(a.local) + ' · ' : ''}${a.organizador ? 'Organizador: ' + esc(a.organizador) + ' · ' : ''}de ${esc(a.de?.nome || '')}</div>
      <button type="button" class="btn-ciente" data-ciente="${esc(a.id)}">✅ Ciente</button></div>`;
  }
  function desenharAvisos() {
    const l = AVISOS.itens || [], box = $('#hub-avisos');
    box.classList.toggle('oculto', !l.length);
    if (l.length) box.innerHTML = `<div class="av-cab"><span class="av-sino">🔔</span><b>${l.length === 1 ? 'Você tem 1 aviso' : `Você tem ${l.length} avisos`}</b><span>Marque "Ciente" para confirmar que viu.</span></div>
      <div class="av-lista">${l.map(htmlAviso).join('')}</div>`;
    const ext = l.find(a => a.nivel === 'extremo');
    const sir = $('#sirene');
    if (ext && !$('#tela-hub').classList.contains('oculto')) {
      sir.innerHTML = `<div class="sir-caixa"><div class="sir-icone" aria-hidden="true">🚨</div><div class="sir-tit">EXTREMA URGÊNCIA</div>
        <div class="sir-sub">Atenção máxima · intervenção imediata</div>${htmlAviso(ext)}</div>`;
      sir.classList.remove('oculto');
    } else sir.classList.add('oculto');
  }
  async function cienteAviso(id) {
    try {
      await api('/api/avisos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'ciente', id }) });
      AVISOS.itens = AVISOS.itens.filter(a => a.id !== id);
      if (!$('#tela-team').classList.contains('oculto')) carregarTeam(); else if (!$('#tela-activemind').classList.contains('oculto')) recarregarAM(); else carregarHub();
    } catch (e) { $('#hub-msg').textContent = e.message; }
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-ciente]'); if (b) { b.disabled = true; cienteAviso(b.dataset.ciente); } });

  // Aviso de curso novo no Active Mind (aparece uma vez por curso neste aparelho)
  function avisarCursoNovo() {
    const am = projetosHub.find(p => p.chave === 'activemind' && p.alerta);
    // sem aviso se a pessoa já está no Active Mind ou fora da tela principal
    if (!am || $('#tela-hub').classList.contains('oculto') || !$('#tela-activemind').classList.contains('oculto')) return;
    const chave = 'cta_am_aviso_' + (meuUsuario || '').toLowerCase();
    if (guardar.ler(chave) === am.alerta.em) return;
    guardar.salvar(chave, am.alerta.em);
    dialogo({ titulo: '🔔 Novo curso no Active Mind', texto: `<b>${esc(am.alerta.curso)}</b> acabou de ser publicado.`,
      botoes: [['nao', 'Depois'], ['sim', 'Abrir o Active Mind', 'primario']] }).then(r => { if (r === 'sim') abrirActiveMind(); });
  }
  function desenharHub() {
    setTimeout(avisarCursoNovo, 400);
    const grade = $('#hub-grade');
    // conta todos os cartões de módulo, inclusive o CTA HUB (o "Novo projeto" não entra)
    const total = projetosHub.length + 1;
    const nLib = projetosHub.filter(p => p.liberado !== false).length + (HUB.ok ? 1 : 0);
    $('#hub-cont').textContent = `${nLib} de ${total} liberado${nLib === 1 ? '' : 's'}`;
    grade.innerHTML = '';
    // CTA HUB (Painel) é sempre o primeiro cartão
    const hubCard = document.createElement('button');
    hubCard.type = 'button'; hubCard.className = 'card-hub card-painel' + (HUB.ok ? '' : ' bloqueado');
    hubCard.dataset.chave = 'hub';
    hubCard.dataset.dicaNome = 'CTA HUB'; hubCard.dataset.dicaDesc = 'Painel: dashboard e aplicações da Central Técnica Arpol.'; hubCard.dataset.dicaBloq = HUB.ok ? '' : '1';
    hubCard.style.setProperty('--cor', '#5ae1ff');
    hubCard.innerHTML = `<div class="capa"><img src="assets/hub.jpg" alt="" loading="lazy"></div>
      ${HUB.ok ? '' : '<span class="cadeado">🔒</span>'}
      <div class="t-linha"><div class="t">CTA HUB</div><span class="selo-arpol" title="Arpol"><img src="assets/arpol-selo.webp" alt="Arpol"></span></div><div class="d">${HUB.ok ? 'Painel: dashboard e aplicações da Central Técnica Arpol.' : 'Acesso não liberado'}</div>`;
    hubCard.addEventListener('click', () => { if (LAYOUT.editando) return; if (!HUB.ok) return abrirProjeto(dadosCartao('hub')); abrirPainel(); });
    grade.appendChild(hubCard);
    // CTA ADMIN: só para o CTA Administrador (já vem nos favoritos)
    if (souAdmin) {
      const ad = document.createElement('button');
      ad.type = 'button'; ad.className = 'card-hub card-admin'; ad.dataset.chave = 'admin';
      ad.dataset.dicaNome = 'CTA ADMIN'; ad.dataset.dicaDesc = 'Mensagens para os administradores e anotações de trabalho.';
      ad.style.setProperty('--cor', '#f3c316');
      ad.innerHTML = `<div class="capa"><img src="assets/admin.jpg" alt="" loading="lazy"></div><span class="selo-aviso amarelo oculto" id="adm-selo-card"></span>
        <div class="t-linha"><div class="t">CTA ADMIN</div><span class="selo-arpol" title="Arpol"><img src="assets/arpol-selo.webp" alt="Arpol"></span></div><div class="d">Mensagens para os administradores e anotações de trabalho.</div>`;
      ad.addEventListener('click', () => { if (!LAYOUT.editando) abrirAdmin(); });
      grade.appendChild(ad);
      try { if (!guardar.ler(chaveFav() + ':admin-ok')) { const l = favoritos(); if (!l.includes('admin')) salvarFav(['admin', ...l]); guardar.salvar(chaveFav() + ':admin-ok', '1'); } } catch {}
      admContar();
    }
    for (const p of projetosHub) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'card-hub' + (p.liberado === false ? ' bloqueado' : p.status === 'desenvolvimento' ? ' dev' : '') + (p.status === 'oculto' ? ' oculto-mod' : '');
      if (p.alerta) { b.classList.add('alerta-novo'); b.title = `Novo curso: ${p.alerta.curso}`; }
      if (p.aviso) { b.classList.add('aviso-' + p.aviso.nivel); b.title = `${p.aviso.total} aviso(s): ${p.aviso.titulo}`; }
      b.style.setProperty('--cor', p.cor || '#5ae1ff');
      b.innerHTML = `<div class="capa">${capaHtml(p)}</div>
        ${p.status !== 'ativo' ? `<span class="selo-status ${p.status}">${ROTULO_STATUS[p.status]}</span>` : ''}
        ${p.aviso ? `<span class="selo-aviso ${p.aviso.nivel}">${ROTULO_AVISO[p.aviso.nivel]} · ${p.aviso.total}</span>` : p.alerta ? '<span class="selo-novo">🔔 NOVO CURSO</span>' : ''}
        ${p.liberado === false ? '<span class="cadeado">🔒</span>' : ''}
        <div class="t-linha"><div class="t">${esc(p.nome)}</div><span class="selo-arpol" title="Arpol"><img src="assets/arpol-selo.webp" alt="Arpol"></span></div><div class="d">${p.liberado === false ? 'Acesso não liberado' : esc(p.descricao || '')}</div>`;
      b.dataset.chave = p.chave;
      b.dataset.dicaNome = p.nome; b.dataset.dicaDesc = p.descricao || ''; b.dataset.dicaBloq = p.liberado === false ? '1' : '';
      b.dataset.dicaExtra = p.aviso ? `${p.aviso.total} aviso(s): ${p.aviso.titulo}` : p.alerta ? `Novo curso: ${p.alerta.curso}` : (p.status !== 'ativo' ? ROTULO_STATUS[p.status] || '' : '');
      b.removeAttribute('title');
      b.addEventListener('click', () => { if (!LAYOUT.editando) abrirProjeto(p); });
      grade.appendChild(b);
    }
    // cantinho de cada cartão: liga/desliga a edição do layout
    grade.querySelectorAll('.card-hub[data-chave]').forEach(c => {
      const k = document.createElement('span');
      k.className = 'card-canto'; k.title = 'Editar layout: arrastar os cartões'; k.setAttribute('role', 'button'); k.setAttribute('aria-label', 'Editar layout');
      k.title = 'Favoritar ou mudar de lugar'; k.setAttribute('aria-label', 'Opções do cartão');
      k.addEventListener('click', ev => { ev.stopPropagation(); if (LAYOUT.editando) return alternarLayout(); menuCanto(c.dataset.chave, k); });
      c.appendChild(k);
    });
    aplicarOrdemCartoes(grade);
    aplicarFiltroHub();
    desenharFavoritos();
    desenharAvisos();
    if (projetosHub.some(p => p.chave === 'field' && p.liberado !== false)) mzCarregarAlertas(); else mzMarcarCartaoHub();
    $('#btn-hub-usuarios').classList.toggle('oculto', !souGerencia);
    if (souAdmin) {
      const n = document.createElement('button');
      n.type = 'button'; n.className = 'card-hub card-novo';
      n.innerHTML = '<div class="mais">+</div><div class="t">Novo projeto</div><div class="d">Criar um módulo no CTA</div>';
      n.addEventListener('click', () => editarProjeto(null));
      grade.appendChild(n);
    }
  }

  async function carregarHub() {
    try {
      const rh = await api('/api/hub/projetos');
      projetosHub = rh.projetos || []; AVISOS.itens = rh.avisos || [];
      HUB.ok = rh.hub !== false; HUB.abas = rh.abasHub || { geral: HUB.ok, impl: HUB.ok };
      $('#hub-msg').textContent = '';
    } catch (e) {
      if (!projetosHub.length) projetosHub = [{ chave: 'cyberbot', nome: 'CTA CyberBot', descricao: 'Assistente técnico HVAC-R com On e Ona.', status: 'ativo', cor: '#5ae1ff' }];
      $('#hub-msg').textContent = e.message.includes('fetch') ? 'Sem conexão com o servidor.' : '';
    }
    desenharHub();
  }

  function abrirHub() {
    document.body.classList.remove('iniciando');
    $('#hub-ola').textContent = NOME ? `Olá, ${NOME}!` : 'Olá!';
    $('#tela-hub').classList.remove('oculto');
    carregarHub();
  }

  function abrirProjeto(p) {
    if (p.chave === 'supply' && p.liberado !== false) return abrirSupply();
    if (p.chave === 'field' && p.liberado !== false) return abrirTeam();
    if (p.chave === 'feedback' && p.liberado !== false) return abrirFeedback();
    if (p.chave === 'activemind' && p.liberado !== false) return abrirActiveMind();
    if (p.chave === 'tst' && p.liberado !== false) return abrirTST();
    if (p.app && p.liberado !== false) return abrirModulo(p);
    if (p.chave === 'cyberbot' && p.liberado !== false) { $('#tela-hub').classList.add('oculto'); setTimeout(() => $('#texto').focus(), 50); return; }
    projetoAberto = p;
    $('#projeto-capa').innerHTML = capaHtml(p);
    $('#projeto-capa').classList.toggle('bloqueado', p.liberado === false);
    $('#projeto-nome').textContent = p.nome;
    const st = $('#projeto-status');
    if (p.liberado === false) { st.className = 'selo-status bloqueado'; st.textContent = '🔒 Sem acesso'; }
    else { st.className = 'selo-status ' + p.status; st.textContent = ROTULO_STATUS[p.status]; }
    $('#projeto-desc').textContent = p.liberado === false
      ? 'Você ainda não tem acesso a este módulo. Peça a liberação ao administrador do CTA.'
      : p.status === 'ativo'
      ? (p.descricao || '') + ' O conteúdo deste módulo ainda está sendo preparado.'
      : (p.descricao && p.descricao !== 'Módulo em desenvolvimento.' ? p.descricao + ' ' : '') + 'Este módulo está em desenvolvimento e logo estará disponível no CTA.';
    $('#projeto-editar').classList.toggle('oculto', !souAdmin || p.chave === 'hub');
    $('#projeto-pedir').classList.toggle('oculto', p.liberado !== false); $('#pedir-msg').textContent = ''; $('#pedir-texto').value = ''; $('#btn-pedir-acesso').disabled = false; $('#pedir-msg').classList.remove('erro');
    if (p.liberado === false) api('/api/admin/meu-pedido?modulo=' + encodeURIComponent(p.chave)).then(({ pedido }) => {
      if (!pedido || projetoAberto !== p) return;
      if (pedido.status !== 'resolvida') { $('#pedir-msg').textContent = '⏳ Seu pedido já está com o administrador, aguardando a decisão.'; $('#btn-pedir-acesso').disabled = true; }
      else if (pedido.decisao === 'negado') { $('#pedir-msg').textContent = `⛔ Seu último pedido foi negado${pedido.resposta ? ': ' + pedido.resposta : ''}. Você pode pedir de novo.`; $('#pedir-msg').classList.add('erro'); }
    }).catch(() => {});
    $('#projeto-ver').classList.remove('oculto'); $('#form-projeto').classList.add('oculto'); $('#projeto-msg').textContent = '';
    $('#modal-projeto').classList.remove('oculto');
  }

  $('#btn-pedir-acesso').addEventListener('click', async () => {
    const p = projetoAberto; if (!p) return;
    const b = $('#btn-pedir-acesso'); b.disabled = true;
    try {
      const r = await api('/api/admin/pedir-acesso', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ modulo: p.chave, nome: p.nome, texto: $('#pedir-texto').value }) });
      $('#pedir-msg').textContent = r.repetido ? '✅ Seu pedido já está com o administrador. Aguarde a liberação.' : '✅ Pedido enviado ao administrador. Você será liberado assim que ele aprovar.';
      $('#pedir-msg').classList.remove('erro');
    } catch (e) { b.disabled = false; $('#pedir-msg').textContent = e.message; $('#pedir-msg').classList.add('erro'); }
  });

  // ---------- CTA ADMIN (só CTA Administrador) ----------
  const ADM = { aba: 'msgs', dados: null, filtro: 'abertas', crn: null };
  async function admContar() {
    try { const { novas } = await api('/api/admin/resumo'); const s = $('#adm-selo-card'); if (s) { s.textContent = `📨 ${novas} nova${novas === 1 ? '' : 's'}`; s.classList.toggle('oculto', !novas); }
      document.querySelectorAll('.card-admin').forEach(c => c.classList.toggle('aviso-amarelo', !!novas)); } catch {}
  }
  async function abrirAdmin() {
    if (!souAdmin) return;
    $('#hub-msg').textContent = ''; $('#tela-admin').classList.remove('oculto');
    await carregarAdmin();
  }
  async function carregarAdmin() {
    try { ADM.dados = await api('/api/admin/caixa'); } catch (e) { $('#adm-conteudo').innerHTML = `<div class="vazio">${esc(e.message)}</div>`; return; }
    const n = ADM.dados.novas; $('#adm-n').textContent = n; $('#adm-n').classList.toggle('oculto', !n);
    document.querySelectorAll('.adm-aba').forEach(b => b.classList.toggle('ativa', b.dataset.adm === ADM.aba));
    ADM.aba === 'notas' ? desenharNotasAdm() : ADM.aba === 'crono' ? desenharCronoAdm() : ADM.aba === 'mtz' ? (MV.onde = 'adm', MV.pessoa ? desenharMatrizAdm() : desenharMatrizesAdm()) : desenharMsgsAdm();
  }
  const ADM_TIPO = { acesso: ['🔐', 'Pedido de acesso'], senha: ['🔑', 'Pedido de senha'], mensagem: ['💬', 'Mensagem'] };
  const quando = d => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  function desenharMsgsAdm() {
    const todas = ADM.dados.mensagens || [], vis = todas.filter(m => ADM.filtro === 'todas' ? true : ADM.filtro === 'resolvidas' ? m.status === 'resolvida' : m.status !== 'resolvida');
    $('#adm-conteudo').innerHTML = `<div class="tav-cab"><div><b>📨 Mensagens para os administradores</b><span>Pedidos de acesso a módulos, pedidos de senha e recados enviados aos administradores do CTA.</span></div></div>
      <div class="eis-seg peq adm-filtros">${[['abertas', 'Em aberto'], ['resolvidas', 'Resolvidas'], ['todas', 'Todas']].map(([v, r]) => `<button type="button" data-adm-filtro="${v}" class="${ADM.filtro === v ? 'ativa' : ''}">${r} (${v === 'todas' ? todas.length : todas.filter(m => v === 'resolvidas' ? m.status === 'resolvida' : m.status !== 'resolvida').length})</button>`).join('')}</div>
      <div class="adm-lista">${vis.length ? vis.map(m => `<div class="adm-item ${m.status}" data-adm-id="${esc(m.id)}">
        <div class="adm-ic">${(ADM_TIPO[m.tipo] || ADM_TIPO.mensagem)[0]}</div>
        <div class="adm-corpo"><div class="adm-tit"><b>${esc((ADM_TIPO[m.tipo] || ADM_TIPO.mensagem)[1])}${m.moduloNome ? ' · ' + esc(m.moduloNome) : ''}</b>${m.status === 'nova' ? '<span class="adm-nova">NOVA</span>' : ''}</div>
          <div class="adm-de">${esc(m.de?.nome || '')}${m.de?.nivel ? ' · ' + esc(tmNivel(m.de.nivel)) : ''} · ${quando(m.criadoEm)}</div>
          ${m.texto ? `<div class="adm-txt">${esc(m.texto)}</div>` : ''}
          ${m.status === 'resolvida' && m.decisao ? `<div class="adm-res ${m.decisao}">${m.decisao === 'autorizado' ? '✅ Autorizado' : '⛔ Negado'} por ${esc(m.resolvidoPor || '')} em ${quando(m.resolvidoEm)}${m.resposta ? ': ' + esc(m.resposta) : ''}</div>` : ''}
          ${m.status === 'resolvida' && !m.decisao ? `<div class="adm-res">✅ Resolvida por ${esc(m.resolvidoPor || '')} em ${quando(m.resolvidoEm)}${m.resposta ? ': ' + esc(m.resposta) : ''}</div>` : ''}
          <div class="adm-bts">${m.status !== 'resolvida' ? (m.tipo === 'acesso'
              ? '<button type="button" class="btn-ciente" data-adm-m="autorizar">✅ Autorizar</button><button type="button" class="btn-mini adm-negar" data-adm-m="negar">⛔ Negar</button><button type="button" class="btn-mini" data-adm-depois>⏳ Decidir depois</button><button type="button" class="btn-mini" data-adm-cad>🛡️ Usuários e acessos</button>'
              : `${m.tipo !== 'mensagem' ? '<button type="button" class="btn-mini" data-adm-cad>🛡️ Abrir Usuários e acessos</button>' : ''}<button type="button" class="btn-ciente" data-adm-m="resolver">✅ Resolvida</button>`) : '<button type="button" class="btn-mini" data-adm-m="reabrir">↩️ Reabrir</button>'}
            <button type="button" class="btn-mini" data-adm-m="apagar">🗑️</button></div></div></div>`).join('') : '<div class="vazio">Nenhuma mensagem aqui. 🎉</div>'}</div>`;
    // marca como lidas as novas que apareceram
    for (const m of vis.filter(m => m.status === 'nova')) api('/api/admin/mensagem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'lida', id: m.id }) }).catch(() => {});
  }
  function desenharNotasAdm() {
    const notas = ADM.dados.notas || [], mod = ADM.dados.podeModerar;
    const abertas = notas.filter(n => n.status !== 'feita'), feitas = notas.filter(n => n.status === 'feita');
    const card = n => `<div class="adm-nota ${n.status}" data-nota-id="${esc(n.id)}">
      <div class="adm-tit"><b>${esc(n.titulo || 'Anotação')}</b>${n.area ? `<span class="adm-area">${esc(n.area)}</span>` : ''}${n.status === 'feita' ? '<span class="adm-feita">✅ Feita</span>' : ''}</div>
      <div class="adm-txt">${esc(n.texto)}</div>
      ${n.crono || n.matriz ? `<div class="crn-selos">${n.crono ? `<span class="crn-selo">📅 ${crnData(n.crono.ini)} → ${crnData(n.crono.fim)}${n.crono.respNome ? ' · ' + esc(n.crono.respNome) : ''}</span>` : ''}${n.matriz ? crnSeloMatriz(n.matriz) : ''}</div>` : ''}
      <div class="adm-de">${esc(n.autor?.nome || '')} · ${quando(n.criadoEm)}${n.editadoEm ? ' · editada' : ''}${n.feitaPor ? ` · feita por ${esc(n.feitaPor)}` : ''}</div>
      ${(n.comentarios || []).map(c => `<div class="adm-com"><b>${esc(c.autor.nome)}:</b> ${esc(c.texto)} <small>${quando(c.em)}</small></div>`).join('')}
      <div class="adm-bts"><button type="button" class="btn-mini" data-nota="comentar">💬 Comentar</button>${n.status !== 'feita' ? `<button type="button" class="btn-mini" data-crn-agendar="${esc(n.id)}">📅 ${n.crono ? 'Reagendar' : 'Agendar no cronograma'}</button><button type="button" class="btn-mini" data-nota-matriz>🎯 Enviar para a minha matriz</button>` : ''}
        ${n.minha || mod ? `${n.status === 'feita' ? '<button type="button" class="btn-mini" data-nota="reabrir">↩️ Reabrir</button>' : '<button type="button" class="btn-ciente" data-nota="feita">✅ Marcar como feita</button>'}<button type="button" class="btn-mini" data-nota="editar">✏️</button><button type="button" class="btn-mini" data-nota="apagar">🗑️</button>` : ''}</div></div>`;
    $('#adm-conteudo').innerHTML = `<div class="tav-cab"><div><b>📝 Anotações de trabalho</b><span>Ideias, ajustes e melhorias para o CTA. Todos os administradores veem e podem comentar.</span></div>
        <button type="button" class="btn-primario" data-nota-nova>➕ Nova anotação</button></div>
      <div id="adm-nota-form"></div>
      <div class="adm-lista">${abertas.length ? abertas.map(card).join('') : '<div class="vazio">Nenhuma anotação em aberto.</div>'}</div>
      ${feitas.length ? `<details class="tav-fechados"><summary>✅ Feitas (${feitas.length})</summary>${feitas.map(card).join('')}</details>` : ''}`;
  }
  // ---------- Cronograma anual: anotações de trabalho no calendário do ano, ligadas à Matriz de Eisenhower ----------
  const crnData = v => v ? v.split('-').reverse().join('/') : '—';   // dd/mm/aaaa
  const CRN_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  function crnSeloMatriz(m) {
    if (m.feito) return '<span class="crn-selo mz ok">🎯 Concluída na matriz</span>';
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d1 = new Date(m.quando); d1.setHours(0, 0, 0, 0);
    const dias = m.quando ? Math.round((d1 - d0) / 864e5) : null, q = dias == null ? 'q3' : eisQDias(dias);
    return `<span class="crn-selo mz ${q}" title="Tarefa ligada na Matriz de Eisenhower">🎯 Matriz: quadro ${EIS[q].n} · ${EIS[q].t.toLowerCase()}${dias != null && dias < 0 ? ' · vencida' : ''}</span>`;
  }
  function crnSituacao(n, hoje) {
    if (n.status === 'feita') return ['feita', 'Concluída'];
    if (n.crono.fim < hoje) return ['atrasada', 'Atrasada'];
    if (n.crono.ini <= hoje) return ['andamento', 'Em andamento'];
    return ['futura', 'Programada'];
  }
  // período escolhido pelo usuário (dia a dia). Padrão: do 1º dia do mês atual até o fim do mês seguinte.
  const crnHoje = () => new Date().toLocaleDateString('en-CA');
  const crnSoma = (v, dias) => { const d = new Date(v + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
  const crnDias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  function crnPreset(p) {
    const h = crnHoje(), [y, m] = h.split('-').map(Number), fimMes = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10), ini = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}-01`;
    if (p === 'semana') { const d = new Date(h + 'T12:00:00Z'), dw = (d.getUTCDay() + 6) % 7; const de = crnSoma(h, -dw); return [de, crnSoma(de, 6)]; }
    if (p === 'mes') return [ini(y, m), fimMes(y, m)];
    if (p === '30') return [h, crnSoma(h, 29)];
    if (p === '90') return [h, crnSoma(h, 89)];
    if (p === 'tri') { const q = Math.floor((m - 1) / 3) * 3 + 1; return [ini(y, q), fimMes(y, q + 2)]; }
    if (p === 'ano') return [`${y}-01-01`, `${y}-12-31`];
    return [ini(y, m), fimMes(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1)];
  }
  const CRN_DS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'], CRN_PX = 30;
  function desenharCronoAdm() {
    if (!ADM.crn) { const [de, ate] = crnPreset('2m'); ADM.crn = { de, ate }; }
    let { de, ate } = ADM.crn; if (ate < de) [de, ate] = [ate, de];
    const notas = ADM.dados.notas || [], hoje = crnHoje(), nd = Math.min(crnDias(de, ate) + 1, 1100);
    const dias = Array.from({ length: nd }, (_, i) => crnSoma(de, i)); ate = dias[dias.length - 1];
    const doPer = notas.filter(n => n.crono && n.crono.ini <= ate && n.crono.fim >= de).sort((a, b) => a.crono.ini.localeCompare(b.crono.ini) || a.crono.fim.localeCompare(b.crono.fim));
    const semData = notas.filter(n => !n.crono && n.status !== 'feita');
    const cont = k => doPer.filter(n => crnSituacao(n, hoje)[0] === k).length;
    const larg = nd * CRN_PX, fds = dias.map((d, i) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6 ? i : -1; }).filter(i => i >= 0);
    const fundo = `${fds.map(i => `<i class="crn-fds" style="left:${i * CRN_PX}px"></i>`).join('')}${hoje >= de && hoje <= ate ? `<i class="crn-hoje" style="left:${crnDias(de, hoje) * CRN_PX + CRN_PX / 2 - 1}px"></i>` : ''}`;
    // cabeçalho: faixa de mês/ano e, embaixo, cada dia com a letra do dia da semana
    const meses = []; for (const [i, d] of dias.entries()) { const chave = d.slice(0, 7); if (!meses.length || meses[meses.length - 1].k !== chave) meses.push({ k: chave, i, n: 0 }); meses[meses.length - 1].n++; }
    const cabMes = meses.map(m => `<span style="left:${m.i * CRN_PX}px;width:${m.n * CRN_PX}px">${CRN_MES[Number(m.k.slice(5)) - 1]}/${m.k.slice(0, 4)}</span>`).join('');
    const cabDia = dias.map((d, i) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return `<span class="${d === hoje ? 'hoje' : w === 0 || w === 6 ? 'fds' : ''}" style="left:${i * CRN_PX}px" title="${crnData(d)}"><b>${d.slice(8)}</b><small>${CRN_DS[w]}</small></span>`; }).join('');
    const linha = n => { const [sk, sr] = crnSituacao(n, hoje), a = n.crono.ini < de ? de : n.crono.ini, b = n.crono.fim > ate ? ate : n.crono.fim;
      const l = crnDias(de, a) * CRN_PX, w = (crnDias(a, b) + 1) * CRN_PX;
      return `<div class="crn-lin ${sk}"><div class="crn-nome"><b title="${esc(n.texto)}">${esc(n.titulo || n.texto.slice(0, 60))}</b>
          <small>📅 ${crnData(n.crono.ini)} → ${crnData(n.crono.fim)} · ${crnDias(n.crono.ini, n.crono.fim) + 1} dia${n.crono.fim === n.crono.ini ? '' : 's'}</small>
          <small>${n.crono.respNome ? '👤 ' + esc(n.crono.respNome) + ' · ' : ''}<span class="crn-sit ${sk}">${sr}</span></small>
          ${n.matriz ? crnSeloMatriz(n.matriz) : n.crono.resp ? '<span class="crn-selo">🎯 fora da matriz</span>' : ''}
          <span class="crn-bts">${n.status === 'feita' ? `<button type="button" class="btn-mini" data-crn-id="${esc(n.id)}" data-crn-acao="reabrir">↩️ Reabrir</button>` : `<button type="button" class="btn-mini" data-crn-id="${esc(n.id)}" data-crn-acao="feita">✅ Feita</button><button type="button" class="btn-mini" data-crn-agendar="${esc(n.id)}">✏️ Datas</button>`}<button type="button" class="btn-mini" data-crn-id="${esc(n.id)}" data-crn-acao="desagendar" title="Tirar do cronograma">✖</button></span></div>
        <div class="crn-trilha" style="width:${larg}px">${fundo}<span class="crn-barra ${sk}${n.crono.ini < de ? ' corta-ini' : ''}${n.crono.fim > ate ? ' corta-fim' : ''}" style="left:${l + 2}px;width:${w - 4}px" title="${esc(n.titulo || '')}: ${esc(sr)} · ${crnData(n.crono.ini)} a ${crnData(n.crono.fim)}"></span></div></div>`; };
    const pres = [['semana', 'Esta semana'], ['mes', 'Este mês'], ['30', 'Próximos 30 dias'], ['90', 'Próximos 90 dias'], ['tri', 'Este trimestre'], ['ano', 'Este ano']];
    $('#adm-conteudo').innerHTML = `<div class="tav-cab"><div><b>📅 Cronograma</b><span>As anotações de trabalho dia a dia, no período que você escolher. Com responsável, a atividade vira uma tarefa na Matriz de Eisenhower dele, com prazo no fim: concluir ou mudar o prazo de um lado atualiza o outro.</span></div></div>
      <div class="crn-filtro"><label>De<input type="date" id="crn-de" value="${de}"></label><label>Até<input type="date" id="crn-ate" value="${ate}"></label>
        <span class="crn-pres">${pres.map(([k, r]) => `<button type="button" class="btn-mini" data-crn-pre="${k}">${r}</button>`).join('')}</span></div>
      <div id="adm-crono-form"></div>
      <div class="crn-resumo"><span>📆 Hoje: ${crnData(hoje)}</span><span>🗓️ ${crnData(de)} a ${crnData(ate)} · ${nd} dias</span><span>📌 ${doPer.length} no período</span><span class="andamento">🔵 ${cont('andamento')} em andamento</span><span class="atrasada">🔴 ${cont('atrasada')} atrasada${cont('atrasada') === 1 ? '' : 's'}</span><span class="futura">⚪ ${cont('futura')} programada${cont('futura') === 1 ? '' : 's'}</span><span class="feita">🟢 ${cont('feita')} concluída${cont('feita') === 1 ? '' : 's'}</span></div>
      <div class="crn-rolagem"><div class="crn" style="min-width:${larg + 300}px">
        <div class="crn-lin crn-cab"><div class="crn-nome"><b>Atividade</b></div><div class="crn-trilha crn-dias" style="width:${larg}px"><div class="crn-cab-mes">${cabMes}</div><div class="crn-cab-dia">${cabDia}</div></div></div>
        ${doPer.length ? doPer.map(linha).join('') : `<div class="vazio">Nenhuma atividade entre ${crnData(de)} e ${crnData(ate)}. Use "📅 Agendar" nas anotações abaixo.</div>`}
      </div></div>
      ${semData.length ? `<div class="crn-sem"><b>📝 Anotações em aberto sem data (${semData.length})</b>${semData.map(n => `<div class="crn-sem-it"><span><b>${esc(n.titulo || n.texto.slice(0, 60))}</b>${n.area ? ` <small>${esc(n.area)}</small>` : ''}${n.matriz ? ' ' + crnSeloMatriz(n.matriz) : ''}</span><button type="button" class="btn-primario" data-crn-agendar="${esc(n.id)}">📅 Agendar</button></div>`).join('')}</div>` : ''}`;
    const mudar = () => { const a = $('#crn-de').value, b = $('#crn-ate').value; if (a && b) { ADM.crn = { de: a, ate: b }; desenharCronoAdm(); } };
    $('#crn-de').addEventListener('change', mudar); $('#crn-ate').addEventListener('change', mudar);
    // a grade abre com o dia de hoje à vista (ou no começo do período)
    const rol = document.querySelector('#adm-conteudo .crn-rolagem');
    if (rol && hoje >= de && hoje <= ate) rol.scrollLeft = Math.max(0, crnDias(de, hoje) * CRN_PX - (rol.clientWidth - rol.querySelector('.crn-cab .crn-nome').offsetWidth) / 3);
  }
  function formCronoAdm(n) {
    if (!n) return;
    if (ADM.aba !== 'crono') { ADM.aba = 'crono'; document.querySelectorAll('.adm-aba').forEach(b => b.classList.toggle('ativa', b.dataset.adm === 'crono')); desenharCronoAdm(); }
    const c = n.crono || {}, hoje = new Date().toLocaleDateString('en-CA'), pessoas = ADM.dados.pessoas || [];
    $('#adm-crono-form').innerHTML = `<form class="tav-novo" id="adm-crono-f"><div class="tav-tit2">📅 ${n.crono ? 'Datas da atividade' : 'Agendar no cronograma'}: ${esc(n.titulo || n.texto.slice(0, 60))}</div>
      <div class="crn-datas"><label>Início<input type="date" id="crn-ini" value="${esc(c.ini || hoje)}" required></label><label>Fim<input type="date" id="crn-fim" value="${esc(c.fim || '')}" required></label></div>
      <label class="crn-lab">Responsável<select id="crn-resp"><option value="">Sem responsável</option>${pessoas.map(p => `<option value="${esc(p.usuario)}" ${(c.resp || '').toLowerCase() === p.usuario.toLowerCase() ? 'selected' : ''}>${esc(p.nome)} · ${esc(p.nivel)}</option>`).join('')}</select></label>
      <label class="crn-chk"><input type="checkbox" id="crn-mtz" ${c.matriz === false ? '' : 'checked'}> Colocar na Matriz de Eisenhower do responsável (prazo = fim). O quadro muda sozinho conforme o prazo chega.</label>
      <div class="tav-botoes"><button type="button" class="btn-sec" data-crn-cancelar>Cancelar</button><button type="submit" class="btn-primario">Salvar no cronograma</button></div><div id="crn-msg" class="mod-msg"></div></form>`;
    const f = $('#adm-crono-f');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      try { await api('/api/admin/notas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'agendar', id: n.id, ini: $('#crn-ini').value, fim: $('#crn-fim').value, resp: $('#crn-resp').value, matriz: $('#crn-mtz').checked }) });
        const ini = $('#crn-ini').value, fim = $('#crn-fim').value; if (ADM.crn && (fim < ADM.crn.de || ini > ADM.crn.ate)) ADM.crn = { de: ini, ate: fim > crnSoma(ini, 30) ? fim : crnSoma(ini, 30) }; await carregarAdmin(); $('#adm-msg').textContent = '✅ Atividade salva no cronograma.'; }
      catch (er) { $('#crn-msg').textContent = er.message; }
    });
    f.querySelector('[data-crn-cancelar]').addEventListener('click', () => { $('#adm-crono-form').innerHTML = ''; });
    f.scrollIntoView({ block: 'start', behavior: 'smooth' }); $('#crn-fim').focus();
  }
  // estado do visualizador: no CTA ADMIN (todas, com Observação) ou no CTA Team (equipe que autorizou, só leitura)
  const MV = { onde: 'adm', pessoa: null, mtz: null };
  const mvBox = () => MV.onde === 'adm' ? $('#adm-conteudo') : $('#tm-conteudo');
  // ---------- Matrizes de todos (só leitura para o administrador, com Observação) ----------
  async function desenharMatrizesAdm() {
    const box = mvBox(); box.innerHTML = '<div class="vazio">Carregando…</div>';
    let r; try { r = await api('/api/matriz/adm/pessoas'); } catch (e) { box.innerHTML = `<div class="vazio">${esc(e.message)}</div>`; return; }
    const adm = MV.onde === 'adm';
    box.innerHTML = `<div class="tav-cab"><div><b>🎯 ${adm ? 'Matrizes de Eisenhower' : 'Matrizes da minha equipe'}</b><span>${adm ? 'Veja a matriz de cada pessoa (só leitura). Use "Observação" para deixar um recado: a pessoa recebe um alerta no CTA Team.' : 'Pessoas abaixo de você na hierarquia que autorizaram a visualização da matriz delas (só leitura).'}</span></div>
      ${adm ? '' : '<span class="mtz-acoes"><button type="button" class="btn-sec" data-mz-minha>← Minha matriz</button></span>'}</div>
      <input type="search" id="mtz-busca" class="mtz-busca" placeholder="🔎 Buscar pessoa…">
      <div class="mtz-pessoas">${r.pessoas.map(p => `<button type="button" class="mtz-pessoa" data-mtz-pessoa="${esc(p.usuario)}" data-nome="${esc(semAcento(p.nome))}">
        <span class="eis-av foto-p" data-foto="${esc(tmK(p.usuario))}" style="--c:${eisCor(p.usuario)}">${esc(eisIniciais(p.nome))}</span>
        <span class="mtz-p-txt"><b>${esc(p.nome)}</b><small>${esc(p.nivel)} · ${p.abertas} em aberto${p.concluidas ? ` · ${p.concluidas} concluída${p.concluidas === 1 ? '' : 's'}` : ''}</small></span>
        ${p.observacoesPendentes ? `<span class="mtz-p-obs" title="Observações ainda sem ciente">👁️ ${p.observacoesPendentes}</span>` : ''}</button>`).join('') || `<div class="vazio">${adm ? 'Ninguém com Matriz de Eisenhower ainda.' : 'Ninguém da sua equipe autorizou a visualização ainda.'}</div>`}</div>`;
    eisPreencherFotos(box);
    $('#mtz-busca').addEventListener('input', e => { const q = semAcento(e.target.value); box.querySelectorAll('.mtz-pessoa').forEach(b => b.classList.toggle('oculto', !!q && !b.dataset.nome.includes(q))); });
  }
  async function desenharMatrizAdm() {
    const box = mvBox(); box.innerHTML = '<div class="vazio">Carregando…</div>';
    try { MV.mtz = await api('/api/matriz/adm/ver?u=' + encodeURIComponent(MV.pessoa)); } catch (e) { box.innerHTML = `<div class="vazio">${esc(e.message)}</div>`; return; }
    const abertas = MV.mtz.tarefas.filter(t => !t.feito).map(mzTarefa), grupos = { q1: [], q2: [], q3: [], q4: [] };
    for (const t of abertas) { const k = eisClassificar(t); grupos[k.q].push([t, k]); }
    for (const g of Object.values(grupos)) g.sort((x, y) => y[1].ordem - x[1].ordem);
    const card = ([t, k]) => { const [pc, pt] = eisPrazo(k.dias), al = mzAlertaDe(t), pr = MZ_PRI[t.prioridade] || MZ_PRI.media;
      return `<article class="eis-card mz-card ${t.nivel}${al ? ' mz-al-' + al.cor : ''}"><div class="eis-card-top"><span class="eis-crit mz-tag">${pr[2]}</span><span class="eis-prazo ${pc}">${pt}</span></div>
        <div class="eis-card-tit">${esc(t.titulo)}</div>${t.texto ? `<div class="mtz-det">${esc(t.texto)}</div>` : ''}
        ${(t.obs || []).length ? `<div class="mz-obs">${t.obs.slice(-4).reverse().map(o => `<div>${esc(o.texto)}</div>`).join('')}</div>` : ''}
        ${MV.onde === 'adm' ? `<div class="adm-bts"><button type="button" class="btn-mini" data-mtz-obs="${esc(t.id)}">💬 Observação</button></div>` : ''}</article>`; };
    box.innerHTML = `<div class="tav-cab"><div><b>🎯 Matriz de ${esc(MV.mtz.pessoa.nome)}</b><span>${esc(MV.mtz.pessoa.nivel)} · só leitura.${MV.onde === 'adm' ? ' Sua observação vira um alerta no CTA Team da pessoa e fica registrada na tarefa.' : ' A pessoa autorizou a visualização pelos superiores.'}</span></div>
        <span class="mtz-acoes"><button type="button" class="btn-sec" data-mtz-voltar>← ${MV.onde === 'adm' ? 'Todas as matrizes' : 'Minha equipe'}</button>${MV.onde === 'adm' ? '<button type="button" class="btn-primario" data-mtz-obs="">💬 Observação geral</button>' : ''}</span></div>
      <div class="eis"><div class="eis-grade">${['q1', 'q2', 'q3', 'q4'].map(id => `<section class="eis-q ${id}"><header class="eis-q-cab"><span class="eis-q-n">${EIS[id].n}</span><div class="eis-q-t"><b>${EIS[id].ic} ${EIS[id].t}</b><small>${EIS[id].s}</small></div><span class="eis-q-cont">${grupos[id].length}</span></header>
        <div class="eis-q-lista">${grupos[id].length ? grupos[id].map(card).join('') : '<div class="eis-vazio"><span>✨</span>Nada aqui.</div>'}</div></section>`).join('')}</div></div>
      ${MV.mtz.tarefas.some(t => t.feito) ? `<details class="tav-fechados"><summary>✅ Concluídas (${MV.mtz.tarefas.filter(t => t.feito).length})</summary>${MV.mtz.tarefas.filter(t => t.feito).map(t => `<div class="mz-feita"><span><b>${esc(t.titulo)}</b><small>concluída em ${new Date(t.feitoEm).toLocaleDateString('pt-BR')}</small></span></div>`).join('')}</details>` : ''}`;
  }
  function formNotaAdm(n) {
    $('#adm-nota-form').innerHTML = `<form class="tav-novo" id="adm-nota-f"><div class="tav-tit2">${n ? '✏️ Editar anotação' : '📝 Nova anotação de trabalho'}</div>
      <input id="an-titulo" maxlength="120" placeholder="Título (ex.: Melhorar filtro da Lista de Ativos)" value="${esc(n?.titulo || '')}">
      <input id="an-area" maxlength="60" placeholder="Módulo / área (opcional, ex.: CTA Team)" value="${esc(n?.area || '')}">
      <textarea id="an-texto" rows="4" maxlength="3000" placeholder="Descreva a melhoria, o problema ou a ideia." required>${esc(n?.texto || '')}</textarea>
      <div class="tav-botoes"><button type="button" class="btn-sec" data-an-cancelar>Cancelar</button><button type="submit" class="btn-primario">${n ? 'Salvar' : 'Incluir'}</button></div><div id="an-msg" class="mod-msg"></div></form>`;
    $('#adm-nota-f').addEventListener('submit', async e => {
      e.preventDefault();
      try { await api('/api/admin/notas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: n ? 'editar' : 'criar', id: n?.id, titulo: $('#an-titulo').value, area: $('#an-area').value, texto: $('#an-texto').value }) }); await carregarAdmin(); }
      catch (er) { $('#an-msg').textContent = er.message; }
    });
    $('#adm-nota-f [data-an-cancelar]').addEventListener('click', () => { $('#adm-nota-form').innerHTML = ''; });
    $('#an-texto').focus();
  }
  $('#tela-admin').addEventListener('click', async e => {
    const t = e.target;
    const aba = t.closest('.adm-aba'); if (aba) { ADM.aba = aba.dataset.adm; return carregarAdmin(); }
    const f = t.closest('[data-adm-filtro]'); if (f) { ADM.filtro = f.dataset.admFiltro; return desenharMsgsAdm(); }
    if (t.closest('[data-adm-depois]')) { $('#adm-msg').textContent = '⏳ O pedido fica em aberto para você decidir depois.'; t.closest('.adm-item')?.classList.remove('nova'); return; }
    const mp = t.closest('[data-mtz-pessoa]'); if (mp) { MV.onde = 'adm'; MV.pessoa = mp.dataset.mtzPessoa; return desenharMatrizAdm(); }
    if (t.closest('[data-mtz-voltar]')) { MV.onde = 'adm'; MV.pessoa = null; return desenharMatrizesAdm(); }
    const ob = t.closest('[data-mtz-obs]');
    if (ob) {
      const tid = ob.dataset.mtzObs, tf = (MV.mtz?.tarefas || []).find(x => x.id === tid);
      const v = await dialogo({ titulo: '💬 Observação do administrador', texto: `${tf ? `Tarefa: <b>${esc(tf.titulo)}</b><br>` : 'Observação geral sobre a matriz de '}<b>${esc(MV.mtz.pessoa.nome)}</b>. A pessoa recebe um alerta no CTA Team.`,
        extra: '<textarea id="mtz-obs-txt" rows="3" maxlength="1000" placeholder="Escreva a observação" style="width:100%;box-sizing:border-box;margin-top:10px"></textarea>', botoes: [['nao', 'Cancelar'], ['sim', 'Enviar observação', 'primario']] });
      const txt = document.querySelector('#mtz-obs-txt')?.value || ''; if (v !== 'sim' || !txt.trim()) return;
      try { await api('/api/matriz/adm/observar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario: MV.mtz.pessoa.usuario, id: tid || '', texto: txt }) });
        $('#adm-msg').textContent = `✅ Observação enviada para ${MV.mtz.pessoa.nome}.`; await desenharMatrizAdm(); }
      catch (er) { $('#adm-msg').textContent = er.message; }
      return;
    }
    const nm = t.closest('[data-nota-matriz]');
    if (nm) {
      const n = (ADM.dados.notas || []).find(x => x.id === nm.closest('[data-nota-id]').dataset.notaId);
      const v = await dialogo({ titulo: '🎯 Enviar para a minha matriz', texto: `<b>${esc(n.titulo || 'Anotação')}</b><br>Em qual quadro da sua Matriz de Eisenhower?`,
        botoes: [['q1', '🔥 15 dias'], ['q2', '📅 30 dias'], ['q3', '🗓️ 60 dias'], ['q4', '🧭 90 dias'], ['nao', 'Cancelar']] });
      if (!EIS[v]) return;
      const prazo = eisFimJanela(v), pri = { q1: 'alta', q2: 'media', q3: 'baixa', q4: 'baixa' }[v];
      try {
        await api('/api/admin/notas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'matriz', id: n.id, quando: prazo.toISOString(), prioridade: pri }) });
        await api('/api/admin/notas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'comentar', id: n.id, texto: `🎯 Colocou na Matriz de Eisenhower (${EIS[v].d} dias, prazo ${prazo.toLocaleDateString('pt-BR')})` }) });
        await carregarAdmin(); $('#adm-msg').textContent = `✅ Incluída na sua matriz, no quadro de ${EIS[v].d} dias. Concluir lá também conclui aqui.`;
      } catch (er) { $('#adm-msg').textContent = er.message; }
      return;
    }
    if (t.closest('[data-adm-cad]')) { $('#tela-admin').classList.add('oculto'); return $('#btn-hub-usuarios').click(); }
    const am = t.closest('[data-adm-m]');
    if (am) {
      const id = am.closest('[data-adm-id]').dataset.admId, acao = am.dataset.admM;
      if (acao === 'apagar' && await dialogo({ titulo: 'Excluir mensagem', texto: 'Excluir esta mensagem da caixa?', botoes: [['nao', 'Não'], ['sim', 'Sim, excluir', 'perigo']] }) !== 'sim') return;
      const msg = (ADM.dados.mensagens || []).find(x => x.id === id); let resposta = '';
      if (acao === 'autorizar' && await dialogo({ titulo: '✅ Autorizar acesso', texto: `Liberar o <b>${esc(msg.moduloNome || msg.modulo)}</b> para <b>${esc(msg.de?.nome || '')}</b>?`, botoes: [['nao', 'Cancelar'], ['sim', 'Autorizar', 'primario']] }) !== 'sim') return;
      if (acao === 'negar') {
        const v = await dialogo({ titulo: '⛔ Negar acesso', texto: `Negar o acesso de <b>${esc(msg.de?.nome || '')}</b> ao <b>${esc(msg.moduloNome || msg.modulo)}</b>? O motivo (opcional) aparece para a pessoa.`, extra: '<textarea id="adm-motivo" rows="2" maxlength="500" placeholder="Motivo (opcional)" style="width:100%;box-sizing:border-box;margin-top:10px"></textarea>', botoes: [['nao', 'Cancelar'], ['sim', 'Negar', 'perigo']] });
        if (v !== 'sim') return; resposta = document.querySelector('#adm-motivo')?.value || '';
      }
      am.disabled = true;
      try { await api('/api/admin/mensagem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao, id, resposta }) }); await carregarAdmin(); admContar();
        if (acao === 'autorizar') $('#adm-msg').textContent = `✅ ${msg.moduloNome || msg.modulo} liberado para ${msg.de?.nome || ''}.`; }
      catch (er) { $('#adm-msg').textContent = er.message; }
      return;
    }
    const ca = t.closest('[data-crn-agendar]'); if (ca) return formCronoAdm((ADM.dados.notas || []).find(x => x.id === ca.dataset.crnAgendar));
    const cpre = t.closest('[data-crn-pre]'); if (cpre) { const [de, ate] = crnPreset(cpre.dataset.crnPre); ADM.crn = { de, ate }; return desenharCronoAdm(); }
    const cac = t.closest('[data-crn-acao]');
    if (cac) {
      const id = cac.dataset.crnId, acao = cac.dataset.crnAcao, n = (ADM.dados.notas || []).find(x => x.id === id);
      if (acao === 'desagendar' && await dialogo({ titulo: 'Tirar do cronograma', texto: `Tirar <b>${esc(n.titulo || 'Anotação')}</b> do Cronograma anual? A anotação continua; a tarefa na matriz fica, mas deixa de estar ligada.`, botoes: [['nao', 'Não'], ['sim', 'Sim, tirar', 'perigo']] }) !== 'sim') return;
      try { await api('/api/admin/notas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao, id }) }); await carregarAdmin(); }
      catch (er) { $('#adm-msg').textContent = er.message; }
      return;
    }
    if (t.closest('[data-nota-nova]')) return formNotaAdm(null);
    const nb = t.closest('[data-nota]');
    if (nb) {
      const id = nb.closest('[data-nota-id]').dataset.notaId, acao = nb.dataset.nota, n = (ADM.dados.notas || []).find(x => x.id === id);
      if (acao === 'editar') return formNotaAdm(n);
      let extra = {};
      if (acao === 'apagar' && await dialogo({ titulo: 'Excluir anotação', texto: 'Excluir esta anotação de trabalho?', botoes: [['nao', 'Não'], ['sim', 'Sim, excluir', 'perigo']] }) !== 'sim') return;
      if (acao === 'comentar') {
        const v = await dialogo({ titulo: '💬 Comentar', texto: esc(n.titulo || 'Anotação'), extra: '<textarea id="an-com" rows="3" maxlength="1000" style="width:100%;box-sizing:border-box;margin-top:10px"></textarea>', botoes: [['nao', 'Cancelar'], ['sim', 'Comentar', 'primario']] });
        const txt = document.querySelector('#an-com')?.value || ''; if (v !== 'sim' || !txt.trim()) return; extra.texto = txt;
      }
      try { await api('/api/admin/notas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao, id, ...extra }) }); await carregarAdmin(); }
      catch (er) { $('#adm-msg').textContent = er.message; }
    }
  });
  $('#btn-admin-voltar').addEventListener('click', () => { $('#tela-admin').classList.add('oculto'); abrirHub(); });

  function editarProjeto(p) {
    projetoAberto = p;
    $('#projeto-form-titulo').textContent = p ? `Editar ${p.nome}` : 'Novo projeto';
    $('#pj-nome').value = p?.nome || '';
    $('#pj-desc').value = p?.descricao || '';
    $('#pj-icone').value = p?.icone || '📁';
    $('#pj-cor').value = p?.cor || '#5ae1ff';
    $('#pj-status').value = p?.status || 'desenvolvimento';
    $('#pj-imagem').value = p?.imagem || '';
    $('#pj-apagar').classList.toggle('oculto', !p || !!p.fixo);
    $('#projeto-ver').classList.add('oculto'); $('#form-projeto').classList.remove('oculto'); $('#projeto-msg').textContent = '';
    $('#modal-projeto').classList.remove('oculto');
    setTimeout(() => $('#pj-nome').focus(), 50);
  }

  // Módulo com aplicativo próprio (ex.: CTA SCREEN): abre em tela cheia dentro do HUB
  async function abrirModulo(p) {
    $('#hub-msg').textContent = '';
    try {
      const r = await api('/api/hub/abrir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chave: p.chave }) });
      const fr = $('#modulo-frame');
      if (moduloAberto !== p.chave) {
        $('#modulo-carregando').classList.remove('oculto');
        fr.onload = () => $('#modulo-carregando').classList.add('oculto');
        fr.src = API + r.url;
        moduloAberto = p.chave;
      }
      $('#modulo-titulo').textContent = p.nome; $('#modulo-status').textContent = ''; origemModulo = 'hub';
      $('#tela-modulo').classList.remove('oculto');
    } catch (e) { $('#hub-msg').textContent = e.message; }
  }
  // Volta ao HUB sem fechar o módulo (o trabalho continua lá ao abrir de novo)
  let origemModulo = 'hub';
  const voltarDoModulo = () => {
    const fr = $('#modulo-frame');
    if (BKP.pendente) salvarBackup(BKP.pendente, true);
    if (origemModulo === 'painel') {
      // volta direto ao Painel (sem passar pela tela principal); o projeto termina de enviar em segundo plano
      try { fr.contentWindow.postMessage({ type: 'cta-impl:enviar-agora' }, '*'); } catch {}
      $('#tela-painel').classList.remove('oculto');
      $('#tela-modulo').classList.add('oculto');
      const aberto = fr.src;
      setTimeout(() => { if (fr.src === aberto && $('#tela-modulo').classList.contains('oculto')) { fr.src = 'about:blank'; moduloAberto = null; } }, 1500);
      abrirPainel('impl');
      return;
    }
    $('#tela-modulo').classList.add('oculto'); abrirHub();
  };
  $('#btn-modulo-voltar').addEventListener('click', voltarDoModulo);
  window.addEventListener('message', ev => {
    if (ev.source === $('#modulo-frame').contentWindow && ev.data && ev.data.type === 'cta-modulo:voltar-hub') voltarDoModulo();
  });

  // ---------- CTA SUPPLY · Ferramentas (mosaico, responsável por login, transferência por QR Code) ----------
  const SP = { lista: [], eu: '', admin: false, usuarios: [], filtro: 'todas', busca: '', timer: null, camera: null };
  const spPost = (rota, corpo) => api(rota, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const spFoto = f => f.foto_rev ? `${API}/supply/foto/${encodeURIComponent(f.codigo)}?v=${f.foto_rev}` : '';
  const spStatus = f => f.status === 'manutencao' ? ['manutencao', 'Em manutenção'] : !f.responsavel ? ['estoque', 'Em estoque'] : f.minha ? ['minha', 'Comigo'] : ['outro', 'Com ' + (f.responsavel_nome || f.responsavel).split(' ')[0]];
  const fmtQuando = s => { try { return new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return ''; } };

  async function abrirSupply() {
    $('#tela-hub').classList.add('oculto'); $('#tela-supply').classList.remove('oculto');
    abaSupply('fer');
    await carregarSupply();
  }
  async function carregarSupply() {
    try {
      const r = await api('/api/supply/ferramentas');
      Object.assign(SP, { lista: r.ferramentas || [], eu: r.eu, admin: !!r.admin, usuarios: r.usuarios || [] });
      $('#sp-novo').classList.toggle('oculto', !SP.admin);
      $('#sp-msg').textContent = r.persistente === false ? 'Atenção: o banco ainda não tem as tabelas de ferramentas; os cadastros valem só até o servidor reiniciar.' : '';
      desenharSupply();
    } catch (e) { $('#sp-msg').textContent = e.message; }
  }
  function desenharSupply() {
    const L = SP.lista, cont = { todas: L.length, minhas: L.filter(f => f.minha).length, estoque: L.filter(f => !f.responsavel && f.status !== 'manutencao').length,
      outros: L.filter(f => f.responsavel && !f.minha).length, manutencao: L.filter(f => f.status === 'manutencao').length };
    const nomes = { todas: 'Todas', minhas: 'Comigo', estoque: 'Em estoque', outros: 'Com outras pessoas', manutencao: 'Em manutenção' };
    $('#sp-filtros').innerHTML = Object.keys(nomes).map(k => `<button data-spf="${k}" class="${SP.filtro === k ? 'on' : ''}">${nomes[k]} (${cont[k]})</button>`).join('');
    const q = SP.busca.toLowerCase();
    const vis = L.filter(f => (SP.filtro === 'todas' || (SP.filtro === 'minhas' && f.minha) || (SP.filtro === 'estoque' && !f.responsavel && f.status !== 'manutencao')
      || (SP.filtro === 'outros' && f.responsavel && !f.minha) || (SP.filtro === 'manutencao' && f.status === 'manutencao'))
      && (!q || [f.nome, f.codigo, f.categoria, f.responsavel_nome].join(' ').toLowerCase().includes(q)));
    $('#sp-mosaico').innerHTML = vis.map(f => { const [c, t] = spStatus(f), foto = spFoto(f);
      return `<button class="sp-card" data-spc="${esc(f.codigo)}"><div class="ft${foto ? '' : ' sem'}"${foto ? ` style="background-image:url('${foto}')"` : ''}>${foto ? '' : '🔧'}</div>
        <div class="lg"><div class="nm">${esc(f.nome)}</div><div class="cd">${esc(f.codigo)}</div><span class="sp-st ${c}">${esc(t)}</span></div></button>`; }).join('')
      || `<div class="sp-vazio">${L.length ? 'Nenhuma ferramenta neste filtro.' : SP.admin ? 'Nenhuma ferramenta cadastrada. Toque em “+ Cadastrar ferramenta”.' : 'Nenhuma ferramenta cadastrada ainda.'}</div>`;
  }
  const spModal = html => { pararCamera(); clearInterval(SP.timer); $('#sp-conteudo').innerHTML = html; $('#sp-modal-msg').textContent = ''; $('#modal-sp').classList.remove('oculto'); };
  const spMsg = (t, erro) => { const m = $('#sp-modal-msg'); m.textContent = t; m.style.color = erro ? '#ff9b8c' : ''; };

  async function detalheFerramenta(codigo) {
    try {
      const { ferramenta: f, historico } = await api('/api/supply/ferramenta?codigo=' + encodeURIComponent(codigo));
      f.minha = f.responsavel === SP.eu; const [c, t] = spStatus(f), foto = spFoto(f);
      const ICON = { cadastro: '🆕', retirada: '📤', transferencia: '🔁', devolucao: '📥' };
      const mv = h => `<div class="sp-mv"><span class="ic">${ICON[h.tipo] || '•'}</span><div>${h.tipo === 'cadastro' ? 'Cadastrada' : h.tipo === 'devolucao' ? `Devolvida ao estoque${h.de_nome ? ' por ' + esc(h.de_nome) : ''}` : `${esc(h.de_nome || 'Estoque')} → <b>${esc(h.para_nome || '')}</b>`}<small>${fmtQuando(h.em)}${h.por_nome ? ' · registrado por ' + esc(h.por_nome) : ''}</small></div></div>`;
      const podeTransf = f.minha || (SP.admin && f.status !== 'manutencao');
      spModal(`<div class="sp-det"><div class="ft"${foto ? ` style="background-image:url('${foto}')"` : ''}>${foto ? '' : '🔧'}</div><div>
          <h3>${esc(f.nome)}</h3><div class="cd">${esc(f.codigo)}</div><span class="sp-st ${c}">${esc(t)}</span>
          <dl>${f.categoria ? `<dt>Categoria</dt><dd>${esc(f.categoria)}</dd>` : ''}<dt>Com</dt><dd>${f.responsavel ? esc(f.responsavel_nome) : 'Estoque'}</dd>${f.descricao ? `<dt>Descrição</dt><dd>${esc(f.descricao)}</dd>` : ''}</dl></div></div>
        <div class="sp-acoes">
          ${podeTransf ? `<button class="btn-primario" data-spa="transferir">🔁 ${f.responsavel ? 'Transferir (QR Code)' : 'Entregar (QR Code)'}</button>` : ''}
          ${SP.admin ? `<select id="sp-para"><option value="">Entregar direto a…</option>${SP.usuarios.filter(u => u.usuario !== f.responsavel).map(u => `<option value="${esc(u.usuario)}">${esc(u.nome)}</option>`).join('')}</select>
            ${f.responsavel ? '<button class="btn-sec" data-spa="devolver">📥 Devolver ao estoque</button>' : ''}<button class="btn-sec" data-spa="editar">✏️ Editar</button><button class="btn-sec" data-spa="apagar">🗑️ Apagar</button>` : ''}
        </div>
        <div class="sp-h"><b>HISTÓRICO</b></div><div class="sp-hist" style="margin-top:6px">${historico.map(mv).join('') || '<div class="sp-vazio">Sem movimentações.</div>'}</div>`);
      $('#sp-conteudo').dataset.codigo = f.codigo;
      const sel = $('#sp-para'); if (sel) sel.onchange = async () => { if (!sel.value) return;
        try { await spPost('/api/supply/atribuir', { codigo: f.codigo, para: sel.value }); await carregarSupply(); detalheFerramenta(f.codigo); } catch (e) { spMsg(e.message, true); } };
    } catch (e) { $('#sp-msg').textContent = e.message; }
  }

  async function transferirFerramenta(codigo) {
    try {
      const r = await spPost('/api/supply/transferir', { codigo });
      spModal(`<div class="sp-qr"><h3 class="titulo-mod">🔁 ${esc(r.ferramenta.nome)}</h3><p class="texto-ajuda">Peça para quem vai receber abrir o <b>CTA Supply → 📷 Receber ferramenta</b> e ler este QR Code (ou digitar o código).</p>
        <div class="qr">${(() => { const n = CTAQR.matriz(r.qr).length; return CTAQR.svg(r.qr, Math.max(3, Math.floor(Math.min(260, innerWidth * .7) / (n + 6))), 3); })()}</div><div class="curto">${esc(r.curto)}</div><div class="tempo" id="sp-tempo"></div><div id="sp-feito"></div></div>`);
      const passo = async () => {
        const falta = Math.max(0, r.exp - Date.now()), mm = Math.floor(falta / 60000), ss = String(Math.floor(falta / 1000) % 60).padStart(2, '0');
        const t = $('#sp-tempo'); if (!t) return clearInterval(SP.timer);
        t.textContent = falta ? `Válido por ${mm}:${ss}` : 'Código vencido — gere um novo.';
        if (!falta) return clearInterval(SP.timer);
        if (Math.floor(falta / 1000) % 2) return;
        try { const e = await api('/api/supply/transferencia?c=' + r.curto);
          if (e.estado === 'feita') { clearInterval(SP.timer); $('#sp-feito').innerHTML = `<div class="ok">✓ Transferida para ${esc(e.para_nome)}</div>`; t.textContent = ''; carregarSupply(); } } catch {}
      };
      SP.timer = setInterval(passo, 1000); passo();
    } catch (e) { spMsg(e.message, true); }
  }

  // Receber: câmera (leitor nativo de QR quando o aparelho tem) ou código digitado
  function pararCamera() { if (SP.camera) { SP.camera.ativo = false; SP.camera.stream && SP.camera.stream.getTracks().forEach(t => t.stop()); SP.camera = null; } }
  async function receberFerramenta() {
    const temLeitor = 'BarcodeDetector' in window;
    spModal(`<h3 class="titulo-mod">📷 Receber ferramenta</h3><p class="texto-ajuda">Aponte a câmera para o QR Code no celular de quem está passando a ferramenta${temLeitor ? '' : ' (ou digite o código de 6 letras que aparece embaixo do QR)'}.</p>
      ${temLeitor ? '<div class="sp-scan"><video id="sp-video" playsinline muted></video><div class="mira"></div></div>' : ''}
      <div class="sp-cod"><input id="sp-codigo" maxlength="6" placeholder="CÓDIGO" autocomplete="off"><button class="btn-primario" data-spa="receber-cod">Receber</button></div>`);
    if (!temLeitor) { setTimeout(() => $('#sp-codigo').focus(), 50); return; }
    try {
      const formatos = await BarcodeDetector.getSupportedFormats?.() || ['qr_code'];
      if (!formatos.includes('qr_code')) throw new Error('sem leitor de QR');
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      SP.camera = { stream, ativo: true }; const v = $('#sp-video'); v.srcObject = stream; await v.play();
      const ler = async () => {
        if (!SP.camera || !SP.camera.ativo) return;
        try { const c = await det.detect(v); const txt = c.map(x => x.rawValue).find(x => /^CTASUPPLY:/i.test(x));
          if (txt) { pararCamera(); return confirmarRecebimento(txt); } } catch {}
        setTimeout(ler, 300);
      };
      ler();
    } catch (e) { const s = document.querySelector('.sp-scan'); if (s) s.remove(); spMsg('Câmera indisponível neste aparelho. Digite o código de 6 letras.', true); $('#sp-codigo').focus(); }
  }
  async function confirmarRecebimento(codigo) {
    try {
      const r = await spPost('/api/supply/receber', { codigo });
      spModal(`<div class="sp-qr"><div class="ok" style="font-size:22px">✓ Ferramenta recebida</div><h3>${esc(r.nome)}</h3><div class="cd" style="color:#ffce5a">${esc(r.codigo)}</div><p class="texto-ajuda">Agora ela está vinculada ao seu login.</p></div>`);
      SP.filtro = 'minhas'; carregarSupply();
    } catch (e) { spMsg(e.message, true); }
  }

  // Cadastro / edição (moderador)
  async function editarFerramenta(codigo) {
    let f = { codigo: '', nome: '', categoria: '', descricao: '', status: 'estoque' };
    if (codigo) f = (await api('/api/supply/ferramenta?codigo=' + encodeURIComponent(codigo))).ferramenta;
    else f.codigo = (await api('/api/supply/proximo-codigo')).codigo;
    const foto = spFoto(f);
    spModal(`<h3 class="titulo-mod">${codigo ? '✏️ Editar ferramenta' : '+ Cadastrar ferramenta'}</h3>
      <form id="sp-form" class="form-mod sp-form" autocomplete="off">
        <label class="ft-ed campo-largo" id="sp-ft"${foto ? ` style="background-image:url('${foto}')"` : ''}>${foto ? '' : '📷 Foto da ferramenta'}<input type="file" id="sp-arq" accept="image/*" capture="environment" hidden></label>
        <input id="sp-nome" placeholder="Nome (ex.: Manifold digital)" value="${esc(f.nome)}" class="campo-largo" required maxlength="80">
        <input id="sp-cod" placeholder="Código" value="${esc(f.codigo)}" ${codigo ? 'readonly' : ''} maxlength="30">
        <input id="sp-cat" placeholder="Categoria (ex.: Medição)" value="${esc(f.categoria || '')}" maxlength="40">
        <textarea id="sp-desc" rows="2" class="campo-largo" placeholder="Descrição / nº de série / observações" maxlength="300">${esc(f.descricao || '')}</textarea>
        <select id="sp-status" class="campo-largo"><option value="estoque">Em estoque / em uso</option><option value="manutencao"${f.status === 'manutencao' ? ' selected' : ''}>Em manutenção</option></select>
        <button class="btn-primario" type="submit">Salvar</button>
      </form>`);
    let novaFoto = null;
    $('#sp-arq').onchange = async ev => { const a = ev.target.files[0]; if (!a) return;
      novaFoto = await reduzirImagem(a, 640); $('#sp-ft').style.backgroundImage = `url('${novaFoto}')`; $('#sp-ft').firstChild.nodeType === 3 && ($('#sp-ft').firstChild.textContent = ''); };
    $('#sp-form').onsubmit = async ev => { ev.preventDefault();
      const st = $('#sp-status').value;
      try { const r = await spPost('/api/supply/salvar', { novo: !codigo, codigo: $('#sp-cod').value, nome: $('#sp-nome').value, categoria: $('#sp-cat').value, descricao: $('#sp-desc').value,
          foto: novaFoto || undefined, status: st === 'manutencao' ? 'manutencao' : (f.status === 'manutencao' ? 'estoque' : undefined) });
        await carregarSupply(); detalheFerramenta(r.codigo); } catch (e) { spMsg(e.message, true); } };
  }
  function reduzirImagem(arq, max) {
    return new Promise((ok, erro) => { const fr = new FileReader(); fr.onload = () => { const im = new Image(); im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .85)); };
      im.onerror = erro; im.src = fr.result; }; fr.onerror = erro; fr.readAsDataURL(arq); });
  }

  async function historicoSupply() {
    try { const { historico } = await api('/api/supply/historico');
      const ICON = { cadastro: '🆕', retirada: '📤', transferencia: '🔁', devolucao: '📥' };
      $('#sp-hist').innerHTML = historico.map(h => `<div class="sp-mv"><span class="ic">${ICON[h.tipo] || '•'}</span><div><b>${esc(h.nome)}</b> <span style="color:#ffce5a;font-size:11px">${esc(h.codigo)}</span><br>
        ${h.tipo === 'cadastro' ? 'Cadastrada no estoque' : h.tipo === 'devolucao' ? `Devolvida ao estoque${h.de_nome ? ' por ' + esc(h.de_nome) : ''}` : `${esc(h.de_nome || 'Estoque')} → <b>${esc(h.para_nome || '')}</b>`}
        <small>${fmtQuando(h.em)}${h.por_nome ? ' · registrado por ' + esc(h.por_nome) : ''}</small></div></div>`).join('') || '<div class="sp-vazio">Nenhuma movimentação ainda.</div>';
    } catch (e) { $('#sp-msg').textContent = e.message; }
  }

  $('#btn-supply-voltar').addEventListener('click', () => { $('#tela-supply').classList.add('oculto'); abrirHub(); });
  // Estoque HVAC: o app de estoque (lógica própria) roda numa página do CTA, no visual do CTA
  function configEstoque() {
    const f = $('#sp-est-frame'); if (!f?.contentWindow) return;
    f.contentWindow.postMessage({ tipo: 'cta-estoque', api: API, token, nome: NOME || meuUsuario || '', tema: guardar.ler('cta_tema') === 'escuro' ? 'escuro' : 'claro' }, '*');
  }
  function abrirEstoqueHVAC() {
    const box = $('#sp-est-box');
    if (!$('#sp-est-frame')) {
      box.innerHTML = '<iframe id="sp-est-frame" class="sp-est-frame" title="Estoque HVAC" src="estoque/index.html?embed=1"></iframe>';
      $('#sp-est-frame').addEventListener('load', configEstoque);
    } else configEstoque();
  }
  function abaSupply(aba) {
    document.querySelectorAll('#tela-supply .sp-aba').forEach(x => x.classList.toggle('ativa', x.dataset.sp === aba));
    $('#sp-fer').classList.toggle('ativo', aba === 'fer'); $('#sp-mov').classList.toggle('ativo', aba === 'mov'); $('#sp-est').classList.toggle('ativo', aba === 'est');
    if (aba === 'est') return abrirEstoqueHVAC();
    if (aba === 'mov') historicoSupply(); else desenharSupply();
  }
  document.querySelectorAll('#tela-supply .sp-aba').forEach(b => b.addEventListener('click', () => abaSupply(b.dataset.sp)));
  $('#sp-busca').addEventListener('input', e => { SP.busca = e.target.value; desenharSupply(); });
  $('#sp-filtros').addEventListener('click', e => { const b = e.target.closest('[data-spf]'); if (b) { SP.filtro = b.dataset.spf; desenharSupply(); } });
  $('#sp-mosaico').addEventListener('click', e => { const c = e.target.closest('[data-spc]'); if (c) detalheFerramenta(c.dataset.spc); });
  $('#sp-receber').addEventListener('click', receberFerramenta);
  $('#sp-novo').addEventListener('click', () => editarFerramenta(null));
  $('#modal-sp').addEventListener('click', async e => {
    const b = e.target.closest('[data-spa]'); if (!b) return;
    const cod = $('#sp-conteudo').dataset.codigo, a = b.dataset.spa;
    if (a === 'transferir') transferirFerramenta(cod);
    else if (a === 'receber-cod') { const v = $('#sp-codigo').value.trim(); if (v.length >= 6) confirmarRecebimento(v); else spMsg('Digite o código de 6 letras.', true); }
    else if (a === 'editar') editarFerramenta(cod);
    else if (a === 'devolver') { try { await spPost('/api/supply/atribuir', { codigo: cod, para: null }); await carregarSupply(); detalheFerramenta(cod); } catch (er) { spMsg(er.message, true); } }
    else if (a === 'apagar') { if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Toque de novo para apagar'; return; }
      try { await spPost('/api/supply/apagar', { codigo: cod }); $('#modal-sp').classList.add('oculto'); carregarSupply(); } catch (er) { spMsg(er.message, true); } }
  });
  $('#modal-sp').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'sp-codigo') { e.preventDefault(); $('#modal-sp [data-spa="receber-cod"]').click(); } });
  document.querySelector('#modal-sp [data-fechar]').addEventListener('click', () => { pararCamera(); clearInterval(SP.timer); });

  // ---------- Painel do CTA HUB (logo): Visão geral + Implantação ----------
  let projetosImpl = [], implAberto = null;
  const fmtData = s => { try { return new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return ''; } };
  let painelInfo = { abas: { geral: true, impl: true, contratos: false }, criar: true, admin: false };
  async function abrirPainel(aba) {
    $('#hub-msg').textContent = '';
    try { const r = await api('/api/implantacoes'); projetosImpl = r.projetos || []; painelInfo = { abas: r.abas || { geral: true, impl: true, contratos: false }, criar: r.criar !== false, leitura: !!r.leitura, admin: !!r.admin }; }
    catch (e) { $('#hub-msg').textContent = e.message; return; }
    $('#tela-painel').classList.remove('oculto');
    document.querySelector('#tela-painel .painel-aba[data-pn="geral"]').classList.toggle('oculto', !painelInfo.abas.geral);
    document.querySelector('#tela-painel .painel-aba[data-pn="impl"]').classList.toggle('oculto', !painelInfo.abas.impl);
    document.querySelector('#tela-painel .painel-aba[data-pn="contratos"]').classList.toggle('oculto', !painelInfo.abas.contratos);
    document.querySelector('#tela-painel .painel-aba[data-pn="conhec"]').classList.toggle('oculto', !souAdmin);
    $('#btn-impl-novo').classList.toggle('oculto', !painelInfo.criar);
    const ativa = document.querySelector('#tela-painel .painel-aba.ativa');
    if (aba === 'conhec' && souAdmin) trocarAbaPainel('conhec');
    else if (aba === 'contratos' && painelInfo.abas.contratos) trocarAbaPainel('contratos');
    else if (aba && painelInfo.abas[aba === 'impl' ? 'impl' : 'geral']) trocarAbaPainel(aba);
    else if (!ativa || ativa.classList.contains('oculto')) trocarAbaPainel(painelInfo.abas.geral ? 'geral' : painelInfo.abas.impl ? 'impl' : 'contratos');
    desenharPainel();
  }
  // ----- CTA HUB › Contratos: supervisores à esquerda, contratos à direita, detalhe em tela cheia (somente leitura) -----
  const CT = { dados: null, sup: '' };
  async function carregarContratosHub() {
    $('#ct-det').classList.add('oculto'); $('#ct-lista').classList.remove('oculto');
    try { CT.dados = await api('/api/hub/contratos'); } catch (e) { $('#ct-sups').innerHTML = `<div class="pn-sub">${esc(e.message)}</div>`; return; }
    try { CT.pmoc = await api('/api/hub/pmoc-contratos'); } catch { CT.pmoc = { contratos: [], pode: {} }; }
    desenharContratosHub();
  }
  function desenharContratosHub() {
    const d = CT.dados;
    const pm = (CT.pmoc && CT.pmoc.contratos) || [], K = x => String(x || '').toLowerCase();
    const donosPm = c => (c.supervisores && c.supervisores.length ? c.supervisores : [c.supervisor]).filter(Boolean);
    const dePm = u => pm.filter(c => donosPm(c).some(x => K(x) === K(u)));
    // um contrato que existe no PMOC e no Team aparece uma vez só (vale o cadastro do PMOC)
    const semAc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(), nomesPm = new Set(pm.map(c => semAc(c.nome)));
    d.contratos = d.contratos.filter(c => !nomesPm.has(semAc(c.nome)));
    const sups = d.supervisores.map(s => ({ ...s, qtd: d.contratos.filter(c => K(c.supervisor) === K(s.usuario)).length + dePm(s.usuario).length }));
    for (const c of pm) for (const u of donosPm(c)) if (!sups.some(s => K(s.usuario) === K(u))) sups.push({ usuario: u, nome: u === c.supervisor ? (c.supervisorNome || u) : u, qtd: dePm(u).length });
    sups.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (CT.sup && !sups.some(s => s.usuario === CT.sup)) CT.sup = '';
    const coordDe = u => { const c = d.contratos.find(x => x.supervisor.toLowerCase() === u.toLowerCase() && x.coordenadorNome), p = dePm(u).find(x => x.coordenadorNome); return c ? c.coordenadorNome : p ? p.coordenadorNome : ''; };
    const grupos = new Map(); for (const sv of sups) { const g = coordDe(sv.usuario) || 'Outros'; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(sv); }
    const botaoSup = sv => `<button type="button" class="ct-sup-b ${sv.usuario === CT.sup ? 'ativa' : ''}" data-sup="${esc(sv.usuario)}"><span>${esc(sv.nome)}</span><b>${sv.qtd}</b></button>`;
    $('#ct-sups').innerHTML = [...grupos].sort((x, y) => (x[0] === 'Outros') - (y[0] === 'Outros') || x[0].localeCompare(y[0], 'pt-BR')).map(([g, l]) => `<div class="ct-grupo">${grupos.size > 1 ? `<div class="ct-grupo-tit">Coordenação · ${esc(g)} <b>${l.reduce((t, x) => t + x.qtd, 0)}</b></div>` : ''}${l.map(botaoSup).join('')}</div>`).join('') || '<div class="pn-sub">Nenhum supervisor cadastrado.</div>';
    const sup = sups.find(s => s.usuario === CT.sup);
    $('#ct-dir-tit').textContent = sup ? `Contratos de ${sup.nome}` : 'Contratos';
    if (souAdmin && !$('#ct-previa')) {
      const barra = document.createElement('details'); barra.className = 'ct-admin'; barra.innerHTML = '<summary>⚙ Carga de contratos (administrador)</summary><div class="ct-admin-bt"></div>'; $('#ct-lista').before(barra);
      const env = document.createElement('button'), b = document.createElement('button'), inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.csv'; inp.hidden = true;
      env.type = b.type = 'button'; env.id = 'ct-enviar'; b.id = 'ct-previa'; env.className = b.className = 'btn-hub'; env.textContent = '📤 Enviar planilha de contratos (4 CSV)'; b.textContent = '📋 Prévia da carga (sem gravar)';
      const gr = document.createElement('button'); gr.type = 'button'; gr.id = 'ct-gravar'; gr.className = 'btn-hub'; gr.textContent = '✅ Gravar carga aprovada';
      const au = document.createElement('button'), auArq = document.createElement('input'); au.type = 'button'; au.id = 'ct-auditoria'; au.className = 'btn-hub'; au.textContent = '🔎 Auditoria de duplicidades (só leitura)'; auArq.type = 'file'; auArq.accept = '.txt'; auArq.hidden = true;
      const bu = document.createElement('button'), buArq = document.createElement('input'); bu.type = 'button'; bu.id = 'ct-base-unica'; bu.className = 'btn-hub'; bu.textContent = '🧩 Prévia da base única (só leitura)'; buArq.type = 'file'; buArq.accept = '.txt'; buArq.hidden = true;
      const bc = document.createElement('button'), bcArq = document.createElement('input'), bg = document.createElement('button'), br = document.createElement('button'); let buUlt = null;
      bc.type = bg.type = br.type = 'button'; bc.id = 'ct-bu-conferir'; bg.id = 'ct-bu-gravar'; br.id = 'ct-bu-restaurar'; bc.className = bg.className = br.className = 'btn-hub'; bc.textContent = '✅ Conferir base única antes de gravar'; bg.textContent = '💾 Gravar base única'; br.textContent = '↩ Restaurar cópia de segurança'; bcArq.type = 'file'; bcArq.accept = '.txt'; bcArq.hidden = true;
      // PCs × contratos + fusão de contratos duplicados: a prévia não grava nada; gravar pede a frase de confirmação (cópia de segurança antes, desfaz tudo se falhar)
      const pp = document.createElement('button'), pg = document.createElement('button'); let pcUlt = null;
      pp.type = pg.type = 'button'; pp.id = 'ct-pc-previa'; pg.id = 'ct-pc-gravar'; pp.className = pg.className = 'btn-hub'; pp.textContent = '🧾 PCs × contratos e fusão (prévia, só leitura)'; pg.textContent = '💾 Gravar PCs e fusão aprovadas';
      pp.onclick = async () => {
        const extra = `<div class="form-mod tm-form"><div class="rotulo-acessos">Planilha de PCs (escolha o arquivo CSV/TXT ou cole as linhas copiadas do Excel; colunas: PC, contrato, observação)</div>
          <input type="file" id="pc-arq" accept=".csv,.txt,.tsv"><textarea id="pc-plan" class="campo-largo" rows="5" placeholder="PC&#9;Nome&#9;Contrato no CTA&#9;…"></textarea>
          <div class="rotulo-acessos">Correspondências aprovadas (opcional, uma por linha: nome na planilha = nome do contrato na base única)</div><textarea id="pc-eq" class="campo-largo" rows="3"></textarea>
          <div class="rotulo-acessos">Fusão de cadastros repetidos (opcional): palavra do nome do contrato</div><input id="pc-termo" class="campo-largo" maxlength="60" placeholder="Nome (ou parte) do contrato que está repetido">
          <input id="pc-total" type="number" min="0" placeholder="Total de PCs esperado na planilha (opcional)"></div>`;
        let f = null; const r0 = await dialogo({ titulo: '🧾 PCs × contratos', extra, ctaUi: true, botoes: [['nao', 'Cancelar'], ['sim', 'Gerar prévia', 'primario']], aoAbrir: () => { $('#dlg-extra #pc-arq').onchange = async e => { if (e.target.files[0]) $('#dlg-extra #pc-plan').value = await e.target.files[0].text(); }; },
          aoConfirmar: async () => { f = { planilha: $('#dlg-extra #pc-plan').value, equivalencias: $('#dlg-extra #pc-eq').value, termo: $('#dlg-extra #pc-termo').value.trim(), totalEsperado: Number($('#dlg-extra #pc-total').value) || 0 }; } });
        if (r0 !== 'sim' || !f || !f.planilha.trim()) return;
        pp.disabled = true;
        try { const r = await api('/api/admin/pcs-carga', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planilha: f.planilha, equivalencias: f.equivalencias, totalEsperado: f.totalEsperado, fusao: f.termo ? { termo: f.termo } : null, gravar: false }) });
          baixarArquivo('Previa-PCs-e-fusao.md', r.md); pcUlt = r.ok ? { ...f, ids: r.plano && !r.plano.erro ? r.plano.antes.map(a => a.id) : [], destino: r.plano && r.plano.depois ? r.plano.depois.id : '' } : null;
          alert(`${r.ok ? '✔ Conferido' : '✖ NÃO pode gravar ainda'} (nada foi gravado): ${r.resumo.lidas} PCs lidas, ${r.resumo.aGravar} prontas para ligar, ${r.resumo.pendencias} pendências de conferência, ${r.resumo.conflitos} conflitos.\n\n` + r.checks.filter(i => !i.ok).map(i => '✖ ' + i.nome + ': ' + i.detalhe).join('\n') + '\n\nO arquivo foi baixado: não coloque no GitHub.'); } catch (e) { alert(e.message); } pp.disabled = false; };
      pg.onclick = async () => { if (!pcUlt) return alert('Primeiro gere a prévia e só grave se tudo conferir.');
        if (prompt('Isto grava as PCs e a fusão (faz cópia de segurança antes e desfaz tudo se algo falhar).\n\nDigite GRAVAR PCS para confirmar:') !== 'GRAVAR PCS') return; pg.disabled = true;
        try { const r = await api('/api/admin/pcs-carga', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planilha: pcUlt.planilha, equivalencias: pcUlt.equivalencias, totalEsperado: pcUlt.totalEsperado, fusao: pcUlt.termo ? { termo: pcUlt.termo, ids: pcUlt.ids, destino: pcUlt.destino } : null, gravar: true, confirmacao: 'GRAVAR PCS' }) });
          baixarArquivo('Gravacao-PCs-e-fusao.md', r.md); alert(r.jaAplicada ? 'Já estava aplicado: nada mudou.' : `Gravado. Cópia de segurança: ${r.copia}. PCs ligadas: ${r.ligadas}. Atualize a página.`); pcUlt = null; } catch (e) { alert(e.message); } pg.disabled = false; };
      barra.querySelector('.ct-admin-bt').append(env, b, gr, au, bu, bc, bg, br, pp, pg, inp, auArq, buArq, bcArq);
      // conferência (não grava): o arquivo de decisões é lido só aqui, em tempo de execução
      bc.onclick = () => bcArq.click();
      bcArq.onchange = async () => { if (!bcArq.files[0]) return; bc.disabled = true; try { const txt = await bcArq.files[0].text(); const r = await api('/api/admin/base-unica-gravar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decisoes: txt, gravar: false }) }); baixarArquivo('Conferencia-base-unica.md', r.md); buUlt = r.ok ? txt : null;
        alert(`${r.ok ? '✔ Tudo confere' : '✖ NÃO pode gravar ainda'} (nada foi gravado): ${r.contratosOficiais} contratos oficiais, ${r.mudancas} mudanças previstas.\n\n` + r.checks.filter(i => !i.ok).map(i => '✖ ' + i.nome + ': ' + i.detalhe).join('\n') + (r.ok ? '\nAgora use "Gravar base única".' : '')); } catch (e) { alert(e.message); } bc.disabled = false; bcArq.value = ''; };
      bg.onclick = async () => { if (!buUlt) return alert('Primeiro use "Conferir base única antes de gravar" e só grave se tudo conferir.');
        if (prompt('Isto grava a base única (faz cópia de segurança antes e desfaz tudo se algo falhar).\n\nDigite GRAVAR BASE UNICA para confirmar:') !== 'GRAVAR BASE UNICA') return; bg.disabled = true;
        try { const r = await api('/api/admin/base-unica-gravar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decisoes: buUlt, gravar: true, confirmacao: 'GRAVAR BASE UNICA' }) }); baixarArquivo('Gravacao-base-unica.md', r.md); alert(r.jaAplicada ? 'A base única já estava aplicada: nada mudou.' : `Gravada. Cópia de segurança: ${r.copia}. Mudanças: ${r.mudancas}. Atualize a página.`); buUlt = null; } catch (e) { alert(e.message); } bg.disabled = false; };
      br.onclick = async () => { try { const { copias } = await api('/api/admin/base-unica-copias'); if (!copias.length) return alert('Não há cópia de segurança.'); const id = prompt('Cópias disponíveis (mais nova por último):\n' + copias.map(c => `${c.id}  ${new Date(c.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`).join('\n') + '\n\nDigite o código da cópia a restaurar:'); if (!id) return;
        if (prompt('Isto devolve os dados ao estado da cópia (desfaz a gravação). Digite RESTAURAR COPIA para confirmar:') !== 'RESTAURAR COPIA') return; const r = await api('/api/admin/base-unica-restaurar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ copia: id.trim(), confirmacao: 'RESTAURAR COPIA' }) }); alert(`Restaurada a cópia ${r.copia}. Atualize a página.`); } catch (e) { alert(e.message); } };
      bu.onclick = () => buArq.click();
      buArq.onchange = async () => { if (!buArq.files[0]) return; bu.disabled = true; try { const r = await api('/api/admin/base-unica-previa', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decisoes: await buArq.files[0].text() }) }); baixarArquivo('Previa-base-unica.md', r.md); alert(`Prévia pronta (nada foi gravado): ${r.resumo.contratosOficiais} contratos oficiais, ${r.resumo.fusoes} fusões, ${r.resumo.pendencias} pendências, ${r.resumo.avisos} avisos. O arquivo foi baixado: não coloque no GitHub.`); } catch (e) { alert(e.message); } bu.disabled = false; buArq.value = ''; };
      // escolha o .txt com as suas decisões (iguais / separados / conferir); sem arquivo, a auditoria roda sem decisões. Nada é gravado e o relatório não fica no servidor.
      au.onclick = () => { if (confirm('Rodar a auditoria SEM gravar nada?\n\nOK = escolher o arquivo .txt com as suas decisões.\nCancelar = rodar sem decisões.')) auArq.click(); else rodarAuditoria(''); };
      auArq.onchange = async () => rodarAuditoria(auArq.files[0] ? await auArq.files[0].text() : '');
      async function rodarAuditoria(decisoes) { au.disabled = true; try { const r = await api('/api/admin/auditoria-contratos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decisoes }) }); baixarArquivo('Auditoria-contratos.md', r.md); alert(`Auditoria pronta (nada foi gravado): A ${r.resumo.A} · B ${r.resumo.B} · C ${r.resumo.C} · D ${r.resumo.D}. O arquivo foi baixado: não coloque no GitHub.`); } catch (e) { alert(e.message); } au.disabled = false; }
      gr.onclick = async () => { if (!confirm('Gravar agora a carga de contratos aprovada na prévia? Cria usuários e contratos. Usuários existentes não são alterados.')) return; gr.disabled = true;
        try { const r = await api('/api/admin/contratos-carga', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirmo: 'GRAVAR' }) }); baixarArquivo('Relatorio-final-carga-contratos.md', r.md); alert('Carga gravada. O relatório final foi baixado.'); await carregarContratosHub(); } catch (e) { alert(e.message); } gr.disabled = false; };
      env.onclick = () => inp.click();
      inp.onchange = async () => { try { const ach = { divisao: 'divisao', painel: 'painel', ferramentas: 'ferramentas', tempos: 'tempo', decisoes: 'decisoes' }, arquivos = {};
          for (const f of inp.files) for (const [k, parte] of Object.entries(ach)) if (f.name.toLowerCase().includes(parte)) arquivos[k] = await f.text();
          const r = await api('/api/admin/contratos-origem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ arquivos }) }); alert(`Planilha guardada no servidor (fora do repositório): ${r.contratos} contratos, ${r.kits} kits de ferramentas, ${r.tempos} tempos${r.decisoes ? ', decisões registradas' : ''}. Agora use a prévia.`); } catch (e) { alert(e.message); } inp.value = ''; };
      b.onclick = async () => { b.disabled = true; try { const r = await api('/api/admin/contratos-previa'); baixarArquivo('Previa-carga-contratos.md', r.md); } catch (e) { alert(e.message); } b.disabled = false; }; }
    const lista = sup ? d.contratos.filter(c => c.supervisor.toLowerCase() === sup.usuario.toLowerCase()) : [];
    const cartoesPm = sup ? dePm(sup.usuario).map(c => `<button type="button" class="ct-card" data-pm="${esc(c.id)}"><b>${esc(c.nome)}</b><span>${c.ativos.length} ativos</span><span class="m">${esc(c.unidades.length)} unidade${c.unidades.length === 1 ? '' : 's'}/área${c.unidades.length === 1 ? '' : 's'}</span></button>`) : [];
    setTimeout(() => preencherFotosContrato($('#ct-cards')), 0);
    $('#ct-cards').innerHTML = !sup ? '<div class="pn-sub">Escolha um supervisor ao lado.</div>'
      : lista.map(c => `<button type="button" class="ct-card" data-ct="${esc(c.id)}"><span class="ct-foto" data-cf="${esc(c.id)}" data-v="${c.fotoV || 0}">${c.fotoV ? '' : '🖼️'}</span><b>${esc(c.nome)}</b><span>${esc(c.cliente || 'Cliente não informado')}</span><span class="m">${esc(c.local || '')}</span><span class="m">👷 ${c.tecnicos.length} técnico${c.tecnicos.length === 1 ? '' : 's'}</span></button>`).concat(cartoesPm).join('') || '<div class="pn-sub">Este supervisor ainda não tem contratos cadastrados.</div>';
  }
  // foto do contrato: busca com o login e guarda o endereço por versão (foto trocada = endereço novo)
  const ctFotos = new Map();
  async function fotoContratoUrl(id, v) {
    const ch = id + ':' + v; if (ctFotos.has(ch)) return ctFotos.get(ch);
    try { const r = await fetch(API + '/api/hub/contrato-foto?id=' + encodeURIComponent(id) + '&v=' + encodeURIComponent(v), { headers: token ? { authorization: 'Bearer ' + token } : {} });
      if (!r.ok) return null; const u = URL.createObjectURL(await r.blob()); ctFotos.set(ch, u); return u; } catch { return null; }
  }
  function preencherFotosContrato(raiz) {
    raiz.querySelectorAll('[data-cf]').forEach(async el => { const v = +el.dataset.v; if (!v) return; const u = await fotoContratoUrl(el.dataset.cf, v);
      if (u && el.isConnected) el.innerHTML = `<img src="${u}" alt="Foto do contrato">`; });
  }
  // Planilha de ativos do contrato (mesmo visual do UACE: cabeçalho azul fixo, rolagem, busca, filtros e CSV)
  function abrirPmocHub(id) {
    const c = CT.pmoc.contratos.find(x => x.id === id); if (!c) return;
    const pode = !!(CT.pmoc.pode && CT.pmoc.pode.editar), S = { q: '', un: '', tp: '', ord: 'tag', dir: 1 };
    const COLS = [['unidade', 'Unidade / área'], ['tag', 'Tag'], ['tipo', 'Tipo'], ['marca', 'Marca'], ['modelo', 'Modelo'], ['serie', 'Série'], ['capacidade', 'Capacidade'], ['local', 'Localização']];
    const tipos = [...new Set(c.ativos.map(a => a.tipo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const campo = (r, v) => `<div class="ct-campo"><span>${r}</span><b>${v ? esc(v) : '<i>não informado</i>'}</b></div>`;
    $('#ct-det').innerHTML = `<div class="ct-det-topo"><button type="button" class="btn-hub" id="ct-voltar">← Voltar aos contratos</button></div>
      <h2 class="ct-det-tit">${esc(c.nome)} </h2>
      <div class="ct-campos">${campo('Contato', c.contato)}${campo('Supervisor responsável', c.supervisorNome)}<div class="ct-campo"><span>Total de ativos</span><b id="pm-total"></b></div></div>
      <div class="pm-bar"><input id="pm-q" type="search" placeholder="Buscar por tag…"><select id="pm-un"><option value="">Todas as unidades/áreas</option>${c.unidades.map(u => `<option value="${esc(u)}">${esc(u)} (${c.ativos.filter(a => a.unidade === u).length})</option>`).join('')}</select>
        <select id="pm-tp"><option value="">Todos os tipos</option>${tipos.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select><button type="button" class="btn-hub" id="pm-csv">⬇ Exportar CSV</button><span class="pn-sub" id="pm-msg"></span></div>
      <div class="pm-rolagem"><table class="pm-t"><thead><tr>${COLS.map(([k, r]) => `<th data-ord="${k}">${r} <i></i></th>`).join('')}</tr></thead><tbody id="pm-corpo"></tbody></table></div>
      ${pode ? '' : '<p class="pn-sub">Você pode consultar a planilha; a edição é de supervisor, coordenação ou gerência.</p>'}`;
    const filtrar = () => c.ativos.filter(a => (!S.un || a.unidade === S.un) && (!S.tp || a.tipo === S.tp) && (!S.q || a.tag.toLowerCase().includes(S.q.toLowerCase())))
      .sort((a, b) => S.dir * String(a[S.ord] || '').localeCompare(String(b[S.ord] || ''), 'pt-BR', { numeric: true }));
    const desenhar = () => {
      const l = filtrar();
      $('#pm-total').textContent = l.length === c.ativos.length ? String(c.ativos.length) : `${l.length} de ${c.ativos.length}`;
      $('#pm-corpo').innerHTML = l.map(a => `<tr data-a="${esc(a.id)}">${COLS.map(([k]) => k === 'tag' || !pode ? `<td class="${k === 'tag' ? 'tag' : ''}">${esc(a[k])}</td>` : `<td><input data-f="${k}" value="${esc(a[k])}" maxlength="160"></td>`).join('')}</tr>`).join('') || `<tr><td colspan="${COLS.length}" class="pn-sub">Nenhum ativo neste filtro.</td></tr>`;
      document.querySelectorAll('#ct-det th[data-ord]').forEach(th => th.querySelector('i').textContent = th.dataset.ord === S.ord ? (S.dir > 0 ? '▲' : '▼') : '');
    };
    $('#ct-voltar').onclick = () => { $('#ct-det').classList.add('oculto'); $('#ct-lista').classList.remove('oculto'); };
    $('#pm-q').oninput = e => { S.q = e.target.value; desenhar(); }; $('#pm-un').onchange = e => { S.un = e.target.value; desenhar(); }; $('#pm-tp').onchange = e => { S.tp = e.target.value; desenhar(); };
    $('#ct-det').querySelector('thead').onclick = e => { const th = e.target.closest('th[data-ord]'); if (!th) return; S.dir = S.ord === th.dataset.ord ? -S.dir : 1; S.ord = th.dataset.ord; desenhar(); };
    $('#pm-corpo').onchange = async e => {
      const i = e.target.closest('input[data-f]'); if (!i) return; const a = c.ativos.find(x => x.id === i.closest('tr').dataset.a), m = $('#pm-msg'), f = i.dataset.f, antes = a[f];
      try { const r = await api('/api/hub/pmoc-ativo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clienteId: c.id, id: a.id, campos: { [f]: i.value } }) });
        Object.assign(a, r); i.value = a[f]; m.textContent = 'Salvo.'; if (f === 'unidade' && a.unidade && !c.unidades.includes(a.unidade)) c.unidades.push(a.unidade);
      } catch (er) { a[f] = antes; i.value = antes; m.textContent = er.message; }
    };
    $('#pm-csv').onclick = () => {
      const q = v => '"' + String(v || '').replace(/"/g, '""') + '"';
      const b = new Blob(['\ufeff' + [COLS.map(x => x[1]), ...filtrar().map(a => COLS.map(([k]) => a[k]))].map(l => l.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = `Ativos_${c.nome.replace(/[^A-Za-z0-9]+/g, '_')}.csv`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    };
    desenhar(); $('#ct-lista').classList.add('oculto'); $('#ct-det').classList.remove('oculto'); $('#ct-det').scrollTop = 0;
  }
  function abrirContratoHub(id) {
    const c = CT.dados.contratos.find(x => x.id === id); if (!c) return;
    const sup = CT.dados.supervisores.find(s => s.usuario.toLowerCase() === c.supervisor.toLowerCase());
    const campo = (r, v) => `<div class="ct-campo"><span>${r}</span><b>${v ? esc(v) : '<i>não informado</i>'}</b></div>`;
    $('#ct-det').innerHTML = `<div class="ct-det-topo"><button type="button" class="btn-hub" id="ct-voltar">← Voltar aos contratos</button></div>
      <h2 class="ct-det-tit">${esc(c.nome)}</h2>
      <div class="ct-quadro"><div class="ct-foto grande" data-cf="${esc(c.id)}" data-v="${c.fotoV || 0}">${c.fotoV ? '' : '<i>Sem foto do contrato</i>'}</div>
        ${c.podeEditar ? `<div class="ct-foto-acoes"><label class="btn-hub">📷 ${c.fotoV ? 'Trocar foto' : 'Adicionar foto'}<input type="file" id="ct-arq" accept="image/*" hidden></label>${c.fotoV ? '<button type="button" class="btn-hub" id="ct-sem-foto">Remover foto</button>' : ''}<span class="pn-sub" id="ct-foto-msg"></span></div>` : ''}</div>
      ${(() => { const g = c.gestao || {}, bloco = (t, l) => `<h3 class="ct-sub-tit">${t}</h3><div class="ct-campos">${l.join('')}</div>`;
        return bloco('Contrato', [campo('Cliente', c.cliente), campo('Local / referência', c.local), campo('Região', g.regiao), campo('Função', [g.tipo, g.funcao].filter(Boolean).join(' · ')), campo('Equipe alocada (HC)', g.equipeTexto), campo('Horário', g.horario), campo('Visita fábrica', g.visitaFabrica), campo('Observações', c.obs)])
          + bloco('Gerente do contrato', [campo('Gerente', g.gerente), campo('E-mail', g.gerenteEmail), campo('Telefone', g.gerenteTelefone), campo('Aniversário', g.aniversario)])
          + bloco('PCs do contrato', [`<div class="ct-campo"><span>PCs</span><b>${(c.pcs || []).length ? (c.pcs || []).map(p => esc(p.numero) + (p.status && p.status !== 'Aberta' ? ' (' + esc(p.status) + ')' : '') + (p.dupla ? ' · vale para 2 contratos' : '')).join(' · ') : '<i>nenhuma PC ligada</i>'}</b></div>`])
          + bloco('Supervisão', [campo('Coordenador', c.coordenadorNome || c.coordenador), campo(`Supervisor${(c.supervisoresNomes || []).length > 1 ? 'es' : ''}`, (() => { const l = c.supervisoresNomes || [sup ? sup.nome : c.supervisor]; return l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; })()), campo('Contato do supervisor', sup && sup.celular), campo('Última atualização', c.atualizadoEm ? `${new Date(c.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${c.atualizadoPor ? ' · ' + c.atualizadoPor : ''}` : '')]); })()}
      ${(() => { const P = (c.pessoas && c.pessoas.length) ? c.pessoas : c.tecnicos.map(t => ({ nome: t.nome, usuario: t.usuario, papel: 'colaborador' })), ROT = { colaborador: 'Colaboradores', cobertura: 'Cobertura', apoio: 'Apoio' };
        return Object.keys(ROT).map(k => { const l = P.filter(x => x.papel === k); return l.length ? `<h3 class="ct-sub-tit">${ROT[k]} (${l.length})</h3><div class="ct-equipe">${l.map(x => x.usuario ? `<button type="button" class="ct-pessoa" data-pessoa="${esc(x.usuario)}" title="Abrir cartão">👷 ${esc(x.nome)}</button>` : `<span class="ct-pessoa sem" title="Sem usuário no CTA">👷 ${esc(x.nome)}</span>`).join('')}</div>` : ''; }).join('') || '<h3 class="ct-sub-tit">Equipe do contrato</h3><span class="pn-sub">Nenhum colaborador vinculado.</span>'; })()}
      <p class="pn-sub" style="margin-top:14px">Para alterar este contrato, use CTA Team › Estrutura Operacional.</p>`;
    $('#ct-det').onclick = ev => { const b = ev.target.closest('[data-pessoa]'); if (!b) return; const x = (c.pessoas || c.tecnicos.map(t => ({ ...t, papel: 'colaborador' }))).find(y => y.usuario === b.dataset.pessoa); if (x) cartaoLateral(x); };
    $('#ct-lista').classList.add('oculto'); $('#ct-det').classList.remove('oculto'); $('#ct-det').scrollTop = 0;
    $('#ct-voltar').onclick = () => { $('#ct-det').classList.add('oculto'); $('#ct-lista').classList.remove('oculto'); };
    preencherFotosContrato($('#ct-det'));
    const salvarFoto = async img => {
      const m = $('#ct-foto-msg'); m.textContent = 'Salvando…';
      try { const r = await api('/api/hub/contrato-foto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: c.id, img }) });
        c.fotoV = r.versao || 0; desenharContratosHub(); abrirContratoHub(c.id); } catch (e) { m.textContent = e.message; }
    };
    if ($('#ct-arq')) $('#ct-arq').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { await salvarFoto(await reduzirImagem(f, 1000)); } catch { $('#ct-foto-msg').textContent = 'Não consegui ler essa imagem.'; } };
    if ($('#ct-sem-foto')) $('#ct-sem-foto').onclick = () => { if (confirm('Remover a foto deste contrato?')) salvarFoto(''); };
  }
  $('#pn-contratos').addEventListener('click', ev => {
    const b = ev.target.closest('[data-sup]'); if (b) { CT.sup = b.dataset.sup; desenharContratosHub(); return; }
    const c = ev.target.closest('[data-ct]'); if (c) abrirContratoHub(c.dataset.ct);
    const m = ev.target.closest('[data-pm]'); if (m) abrirPmocHub(m.dataset.pm);
  });
  function trocarAbaPainel(aba) {
    document.querySelectorAll('#tela-painel .painel-aba').forEach(b => b.classList.toggle('ativa', b.dataset.pn === aba));
    document.querySelectorAll('#tela-painel .pn').forEach(s => s.classList.toggle('ativo', s.id === 'pn-' + aba));
    $('#pn-msg').textContent = '';
    if (aba === 'contratos') carregarContratosHub();
    if (aba === 'conhec') trocarConhec((document.querySelector('.conh-aba.ativa') || {}).dataset?.conh || 'conteudos');
  }
  function desenharPainel() {
    const soma = k => projetosImpl.reduce((a, p) => a + (p.resumo[k] || 0), 0);
    const tot = soma('atividades'), concl = soma('concluidas');
    const kpis = [['az', projetosImpl.length, 'Projetos de implantação'], ['', tot, 'Atividades'], ['ok', tot ? Math.round(concl / tot * 100) + '%' : '0%', 'Concluído (geral)'],
      ['ou', soma('andamento'), 'Em andamento'], ['', soma('aguardando'), 'Aguardando'], ['at', soma('atrasadas'), 'Atrasadas'], ['az', soma('ativos'), 'Ativos cadastrados']];
    $('#pn-kpis').innerHTML = kpis.map(([c, v, r]) => `<div class="kpi ${c}"><div class="v">${v}</div><div class="r">${r}</div></div>`).join('');
    $('#pn-barras').innerHTML = projetosImpl.map(p => { const r = p.resumo, t = r.atividades || 1;
      return `<div class="barra-proj" data-id="${esc(p.id)}"><div class="nm">${esc(p.nome)}</div><div class="tr" title="Concluído ${r.concluidas} · Em andamento ${r.andamento} · Aguardando ${r.aguardando} · A iniciar ${r.iniciar}">
        <i style="width:${r.concluidas / t * 100}%;background:#33e08a"></i><i style="width:${r.andamento / t * 100}%;background:#ffce07"></i><i style="width:${r.aguardando / t * 100}%;background:#f7941d"></i></div><div class="pc">${r.pct}%</div></div>`; }).join('') || '<p class="pn-sub">Nenhum projeto ainda.</p>';
    $('#pn-barras').querySelectorAll('.barra-proj').forEach(b => b.onclick = () => { if (painelInfo.abas.impl) abrirImpl(b.dataset.id); });
    // Última modificação no CTA HUB: quem foi e quando
    const quemMod = p => p.atualizado_nome || (p.atualizado_por && p.atualizado_por !== 'sistema' ? p.atualizado_por : '');
    const mods = projetosImpl.filter(p => p.atualizado_em && quemMod(p)).sort((a, b) => String(b.atualizado_em).localeCompare(String(a.atualizado_em)));
    const ult = mods[0];
    $('#pn-ultima').innerHTML = ult ? `<div class="pn-ult-ic">✏️</div><div><div class="pn-ult-r">Última modificação no CTA HUB</div>
      <div class="pn-ult-v"><b>${esc(quemMod(ult))}</b> alterou <b>${esc(ult.nome)}</b></div><div class="pn-ult-d">${fmtData(ult.atualizado_em)}</div></div>` : '';
    $('#pn-ultima').classList.toggle('oculto', !ult);
    $('#pn-mods').innerHTML = mods.slice(0, 8).map(p => `<div class="pn-mod"><span class="pn-mod-av">${esc(quemMod(p).trim().charAt(0).toUpperCase())}</span>
      <div class="pn-mod-t"><b>${esc(quemMod(p))}</b> modificou <b>${esc(p.nome)}</b></div><span class="pn-mod-d">${fmtData(p.atualizado_em)}</span></div>`).join('') || '<p class="pn-sub">Nenhuma modificação registrada ainda.</p>';
    $('#pn-lista').innerHTML = projetosImpl.map(p => { const r = p.resumo;
      return `<div class="proj-impl"><div class="cab"><div class="nm">${esc(p.nome)}</div>${painelInfo.leitura ? '' : `<button type="button" class="btn-add-info" data-add-info="${esc(p.id)}" title="Adicionar novas informações: carregar conversas do WhatsApp e planilhas com novidades deste projeto">➕ Novas informações</button>`}</div>
        <div class="tr"><i style="width:${r.pct}%"></i></div>
        <div class="nums"><div><b>${r.atividades}</b><span>Atividades</span></div><div><b>${r.pct}%</b><span>Concluído</span></div><div><b>${r.atrasadas}</b><span>Atrasadas</span></div><div><b>${r.ativos}</b><span>Ativos</span></div></div>
        <div class="rod">Última modificação ${fmtData(p.atualizado_em)}${p.atualizado_nome ? ' por ' + esc(p.atualizado_nome) : ''}${painelInfo.admin ? ` · <a href="#" data-hist="${esc(p.id)}" class="link-hist">🕘 Versões</a>` : ''}</div>
        <div class="acoes"><button class="btn-primario" data-abrir="${esc(p.id)}">Abrir projeto</button>${painelInfo.leitura ? '' : `<button class="btn-sec btn-lixeira" data-apg="${esc(p.id)}" title="Excluir projeto" aria-label="Excluir projeto">🗑️</button>`}</div></div>`; }).join('') || '<p class="pn-sub">Nenhum projeto liberado para você.</p>';
    $('#pn-lista').querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => abrirImpl(b.dataset.abrir));
    $('#pn-lista').querySelectorAll('[data-apg]').forEach(b => b.onclick = () => apagarImpl(b.dataset.apg));
    $('#pn-lista').querySelectorAll('[data-add-info]').forEach(b => b.onclick = () => abrirJanelaImpl(projetosImpl.find(p => p.id === b.dataset.addInfo)));
    $('#pn-lista').querySelectorAll('[data-hist]').forEach(b => b.onclick = e => { e.preventDefault(); versoesImpl(b.dataset.hist); });
  }
  async function abrirImpl(id) {
    $('#pn-msg').textContent = '';
    try {
      const r = await api('/api/implantacoes/abrir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      implAberto = id; origemModulo = 'painel'; moduloAberto = 'impl:' + id;
      const fr = $('#modulo-frame');
      $('#modulo-carregando').classList.remove('oculto'); $('#modulo-status').textContent = '';
      fr.onload = () => $('#modulo-carregando').classList.add('oculto');
      fr.src = API + r.url;
      $('#modulo-titulo').textContent = 'Implantação · ' + r.nome;
      $('#tela-painel').classList.add('oculto');
      $('#tela-modulo').classList.remove('oculto');
    } catch (e) { $('#pn-msg').textContent = e.message; }
  }
  // Excluir projeto: "Tem certeza?" (Sim/Não) e depois a senha de um administrador
  async function apagarImpl(id) {
    const p = projetosImpl.find(x => x.id === id); if (!p) return;
    const r1 = await dialogo({ titulo: '🗑️ Excluir projeto', texto: `Tem certeza que quer excluir o projeto <b>${esc(p.nome)}</b>?`, botoes: [['nao', 'Não'], ['sim', 'Sim', 'perigo']] });
    if (r1 !== 'sim') return;
    await dialogo({ titulo: 'Senha do CTA Administrador', texto: `Para excluir <b>${esc(p.nome)}</b>, digite a senha de um CTA Administrador.`, senha: true,
      botoes: [['nao', 'Cancelar'], ['sim', 'Excluir', 'perigo']],
      aoConfirmar: async senha => {
        await api('/api/implantacoes/apagar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, senha }) });
        $('#pn-msg').textContent = `Projeto ${p.nome} excluído. Uma cópia de segurança ficou guardada no servidor.`;
        abrirPainel();
      } });
  }
  // Versões guardadas no servidor (cópia a cada 30 min de edição, antes de excluir e antes de restaurar)
  async function versoesImpl(id) {
    const p = projetosImpl.find(x => x.id === id); if (!p) return;
    let copias = [];
    try { copias = (await api('/api/implantacoes/historico?id=' + encodeURIComponent(id))).copias || []; }
    catch (e) { $('#pn-msg').textContent = e.message; return; }
    const lista = copias.length ? '<div class="hist-lista">' + copias.map(c => `<label class="hist-item"><input type="radio" name="hist" value="${esc(c.hid)}"><span><b>${fmtData(c.em)}</b><small>${esc(c.motivo || '')}${c.por ? ' · ' + esc(c.por) : ''}</small></span></label>`).join('') + '</div>' : '<p class="texto-ajuda">Ainda não há cópias guardadas deste projeto. Elas são criadas automaticamente durante a edição.</p>';
    await dialogo({ titulo: `🕘 Versões · ${esc(p.nome)}`, texto: 'Escolha uma versão para restaurar. A versão atual é guardada antes, então dá para voltar atrás.', extra: lista,
      botoes: copias.length ? [['nao', 'Fechar'], ['sim', 'Restaurar versão', 'primario']] : [['nao', 'Fechar']],
      aoConfirmar: async () => {
        const esc1 = document.querySelector('#dlg-extra input[name=hist]:checked');
        if (!esc1) throw new Error('Escolha uma versão da lista.');
        await api('/api/implantacoes/restaurar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, hid: esc1.value }) });
        $('#pn-msg').textContent = `Versão restaurada em ${p.nome}.`;
        abrirPainel();
      } });
  }
  // Logo ARPOL: menu com as páginas do site da Arpol (abre no navegador)
  const menuArpol = $('#menu-arpol');
  const alternarMenuArpol = (abrir = menuArpol.classList.contains('oculto')) => {
    menuArpol.classList.toggle('oculto', !abrir);
    if (!abrir) menuArpol.querySelectorAll('.aberto').forEach(x => x.classList.remove('aberto'));
  };
  $('#hub-arpol').addEventListener('click', ev => { ev.stopPropagation(); alternarMenuArpol(); });
  menuArpol.addEventListener('click', ev => {
    ev.stopPropagation();
    const b = ev.target.closest('.ma-item'); if (!b) return;
    if (b.dataset.grupo) {
      const sub = menuArpol.querySelector(`.ma-sub[data-de="${b.dataset.grupo}"]`);
      const abrir = !sub.classList.contains('aberto');
      menuArpol.querySelectorAll('.ma-sub,.ma-grupo').forEach(x => x.classList.remove('aberto'));
      sub.classList.toggle('aberto', abrir); b.classList.toggle('aberto', abrir);
      return;
    }
    if (b.dataset.url) { abrirLink(b.dataset.url); alternarMenuArpol(false); }
  });
  document.addEventListener('click', () => { if (!menuArpol.classList.contains('oculto')) alternarMenuArpol(false); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !menuArpol.classList.contains('oculto')) alternarMenuArpol(false); });

  // Logo CTA: janela com a missão da Central Técnica Arpol
  const abrirMissao = () => $('#modal-cta').classList.remove('oculto');
  $('#hub-cta').addEventListener('click', abrirMissao);

  $('#btn-painel-voltar').addEventListener('click', () => { $('#tela-painel').classList.add('oculto'); abrirHub(); });
  document.querySelectorAll('#tela-painel .painel-aba').forEach(b => b.addEventListener('click', () => trocarAbaPainel(b.dataset.pn)));
  // ----- Novo projeto: estrutura padrão ou "a partir dos arquivos" (WhatsApp + planilhas, lidos pela IA) -----
  let arqsImpl = [];
  const desenharArqsImpl = () => {
    $('#im-lista').innerHTML = arqsImpl.map((f, i) => `<li><span>${/\.(xlsx?|xlsm|csv|tsv)$/i.test(f.name) ? '📊' : /\.zip$/i.test(f.name) ? '🗜️' : '💬'}</span><b>${esc(f.name)}</b><small>${(f.size / 1024 / 1024).toFixed(f.size > 1048576 ? 1 : 2).replace('.', ',')} MB</small><button type="button" data-im-tirar="${i}" aria-label="Tirar">×</button></li>`).join('');
  };
  // a mesma janela serve para criar projeto e para "Adicionar novas informações" num projeto existente
  let implAdd = null;
  function abrirJanelaImpl(proj) {
    implAdd = proj || null;
    $('#form-impl').reset(); arqsImpl = []; desenharArqsImpl(); $('#impl-msg').textContent = ''; $('#impl-msg').classList.remove('erro');
    $('#modal-impl .titulo-mod').textContent = implAdd ? `➕ Adicionar novas informações · ${implAdd.nome}` : '🏗️ Novo projeto de implantação';
    document.querySelectorAll('#form-impl .im-so-novo').forEach(el => el.classList.toggle('oculto', !!implAdd));
    $('#im-add-txt').classList.toggle('oculto', !implAdd);
    $('#im-nome').classList.toggle('oculto', !!implAdd); $('#im-nome').required = !implAdd;
    $('#im-arquivos').classList.toggle('oculto', !implAdd);
    $('#im-enviar').textContent = implAdd ? '🔎 Analisar arquivos' : 'Criar projeto';
    mostrarRevisaoImpl(false);
    $('#modal-impl').classList.remove('oculto');
    if (!implAdd) setTimeout(() => $('#im-nome').focus(), 50);
  }
  $('#btn-impl-novo').addEventListener('click', () => abrirJanelaImpl(null));
  document.querySelectorAll('input[name=im-modelo]').forEach(r => r.addEventListener('change', () => { $('#im-arquivos').classList.toggle('oculto', r.value !== 'arquivos' || !r.checked); if (r.checked) $('#im-enviar').textContent = r.value === 'arquivos' ? '🔎 Analisar arquivos' : 'Criar projeto'; }));
  $('#im-arq').addEventListener('change', e => { for (const f of e.target.files) if (!arqsImpl.some(x => x.name === f.name && x.size === f.size)) arqsImpl.push(f); e.target.value = ''; desenharArqsImpl(); });
  $('#im-lista').addEventListener('click', e => { const b = e.target.closest('[data-im-tirar]'); if (b) { arqsImpl.splice(Number(b.dataset.imTirar), 1); desenharArqsImpl(); } });
  const solta = $('#im-solta');
  ['dragover', 'dragenter'].forEach(t => solta.addEventListener(t, e => { e.preventDefault(); solta.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach(t => solta.addEventListener(t, () => solta.classList.remove('sobre')));
  solta.addEventListener('drop', e => { e.preventDefault(); for (const f of e.dataTransfer.files) arqsImpl.push(f); desenharArqsImpl(); });
  // lê os arquivos aqui no aparelho e manda só o texto (planilhas viram CSV, .zip do WhatsApp é aberto)
  async function lerArquivosImpl(arqs, aviso) {
    const saida = [], ehPlan = n => /\.(xlsx?|xlsm)$/i.test(n), ehCsv = n => /\.(csv|tsv)$/i.test(n), ehTxt = n => /\.txt$/i.test(n);
    const planilha = async (nome, buf) => {
      if (!window.XLSX) { aviso('Carregando o leitor de planilhas…'); await carregarScript(['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js']); }
      const wb = XLSX.read(buf, { type: 'array' });
      for (const aba of wb.SheetNames) { const csv = XLSX.utils.sheet_to_csv(wb.Sheets[aba], { blankrows: false }); if (csv.trim()) saida.push({ nome: `${nome} › ${aba}`, tipo: 'planilha', texto: csv.slice(0, 3e6) }); }
    };
    for (const f of arqs) {
      aviso(`Lendo ${f.name}…`);
      if (ehPlan(f.name)) await planilha(f.name, new Uint8Array(await f.arrayBuffer()));
      else if (ehCsv(f.name)) saida.push({ nome: f.name, tipo: 'planilha', texto: (await f.text()).replace(/\t/g, ';').slice(0, 3e6) });
      else if (/\.zip$/i.test(f.name)) {
        if (!window.JSZip) { aviso('Carregando o leitor de .zip…'); await carregarScript(['https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js']); }
        const z = await JSZip.loadAsync(f);
        for (const [n, ent] of Object.entries(z.files)) {
          if (ent.dir) continue;
          if (ehTxt(n)) saida.push({ nome: `${f.name} › ${n.split('/').pop()}`, tipo: 'conversa', texto: (await ent.async('string')).slice(0, 4e6) });
          else if (ehPlan(n)) await planilha(`${f.name} › ${n.split('/').pop()}`, await ent.async('uint8array'));
          else if (ehCsv(n)) saida.push({ nome: n, tipo: 'planilha', texto: (await ent.async('string')).slice(0, 3e6) });
        }
      } else if (/\.html?$/i.test(f.name)) {
        // HTML salvo na revisão (e editado): a tabela de eventos volta como planilha, sem passar pela IA
        const doc = new DOMParser().parseFromString(await f.text(), 'text/html'), tb = doc.querySelector('table[data-cta-eventos]');
        if (!tb) throw new Error(`${f.name}: não é um arquivo de análise salvo pelo CTA.`);
        const cel = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); return /[;"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
        saida.push({ nome: f.name, tipo: 'planilha', texto: [...tb.querySelectorAll('tr')].map(tr => [...tr.children].map(c => cel(c.textContent)).join(';')).join('\n') });
      } else saida.push({ nome: f.name, tipo: 'conversa', texto: (await f.text()).slice(0, 4e6) });
    }
    return saida;
  }
  // ---------- revisão do que foi extraído (nada é gravado antes de confirmar) ----------
  let IMPL_AN = null, IMPL_FILTRO = '';
  const TIPOS_EV = { chamado: ['🛎️', 'Chamado'], ocorrencia: ['⚠️', 'Ocorrência'], atividade: ['📋', 'Atividade'], verificacao: ['✅', 'Verificação'], atualizacao: ['🔄', 'Atualização'], decisao: ['🤝', 'Decisão'], pendencia: ['⏳', 'Pendência'], informativo: ['ℹ️', 'Informativo'] };
  const SIT_EV = { aberto: 'Aberto', andamento: 'Em andamento', aguardando: 'Aguardando', resolvido: 'Resolvido' };
  function mostrarRevisaoImpl(on) {
    $('#form-impl').classList.toggle('oculto', on); $('#im-revisao').classList.toggle('oculto', !on);
    $('#modal-impl .caixa').classList.toggle('larga', on);
    if (on) desenharRevisaoImpl(); else IMPL_AN = null;
  }
  const tagNovaImpl = t => { const k = String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return !!k && !(IMPL_AN.conhecidas || []).includes(k); };
  function desenharRevisaoImpl() {
    const a = IMPL_AN, br = iso => iso ? iso.split('-').reverse().join('/') : '';
    $('#modal-impl .titulo-mod').textContent = `🔎 Revisar antes de incluir${implAdd ? ' · ' + implAdd.nome : ' · novo projeto ' + (a.nome || '')}`;
    $('#im-rev-fontes').innerHTML = [
      ...a.conversas.map(c => `<div class="im-fonte"><b>💬 ${esc(c.nome.split('›').pop().trim())}</b><span>${c.novas} ${c.novas === 1 ? 'mensagem' : 'mensagens'} ${c.jaLidas ? (c.novas === 1 ? 'nova' : 'novas') : (c.novas === 1 ? 'lida' : 'lidas')}${c.de ? ` · ${br(c.de)} a ${br(c.ate)}` : ''}${c.jaLidas ? ` · ${c.jaLidas} já incluídas antes (ignoradas)` : ''} · ${c.participantes.length} participante(s)</span></div>`),
      ...a.planilhas.map(p => `<div class="im-fonte"><b>📊 ${esc(p.nome)}</b><span>${p.eventos ? `${p.eventos} eventos revisados (arquivo salvo aqui)` : p.verificacoes ? `${p.verificacoes} verificações de equipamentos` : `${p.ativos} equipamentos · ${p.novos} novos na Lista de Ativos`}</span></div>`),
      ...(a.avisos || []).map(t => `<div class="im-fonte aviso"><span>⚠️ ${esc(t)}</span></div>`),
    ].join('') || '<div class="im-fonte"><span>Nada encontrado.</span></div>';
    const cont = {}; for (const e of a.eventos) cont[e.tipo] = (cont[e.tipo] || 0) + 1;
    $('#im-rev-filtros').innerHTML = `<button type="button" data-f="" class="${!IMPL_FILTRO ? 'ativo' : ''}">Todos (${a.eventos.length})</button>` +
      Object.keys(TIPOS_EV).filter(k => cont[k]).map(k => `<button type="button" data-f="${k}" class="${IMPL_FILTRO === k ? 'ativo' : ''}">${TIPOS_EV[k][0]} ${TIPOS_EV[k][1]} (${cont[k]})</button>`).join('');
    const q = semAcento($('#im-rev-busca').value || '');
    const vis = a.eventos.filter(e => (!IMPL_FILTRO || e.tipo === IMPL_FILTRO) && (!q || semAcento(`${e.desc} ${e.tag} ${e.local} ${e.retorno}`).includes(q)));
    $('#im-rev-lista').innerHTML = vis.map(e => `<tr data-ev="${e.id}" class="${e.sel ? '' : 'desmarcado'}">
      <td><input type="checkbox" data-k="sel" ${e.sel ? 'checked' : ''}></td>
      <td class="im-rev-data">${br(e.data).slice(0, 5)}<small>${esc(e.hora || '')}</small></td>
      <td><select data-k="tipo">${Object.entries(TIPOS_EV).filter(([k]) => k !== 'atualizacao' || e.tipo === 'atualizacao').map(([k, [ic, n]]) => `<option value="${k}" ${e.tipo === k ? 'selected' : ''}>${ic} ${n}</option>`).join('')}</select>${e.tipo === 'atualizacao' ? `<small>de ${esc(e.ref)}</small>` : ''}</td>
      <td><input data-k="pav" value="${esc(e.pav || '')}" placeholder="pavimento" list="im-rev-pavs"><input data-k="local" value="${esc(e.local)}" placeholder="local / ambiente"><input data-k="tag" value="${esc(e.tag)}" placeholder="TAG" class="im-rev-tag">${e.tag ? (tagNovaImpl(e.tag) ? '<small class="im-tag-nova">➕ ativo novo na lista</small>' : '<small class="im-tag-ok">✔ na Lista de Ativos</small>') : ''}</td>
      <td><textarea data-k="desc" rows="2">${esc(e.desc)}</textarea>${['verificacao', 'ocorrencia'].includes(e.tipo) ? `<textarea data-k="itens" rows="2" placeholder="Apontamentos técnicos (um por linha)" class="im-rev-itens">${esc((e.itens || []).join('\n'))}</textarea>` : ''}</td>
      <td><select data-k="status">${Object.entries(SIT_EV).map(([k, n]) => `<option value="${k}" ${e.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select>${e.tipo === 'verificacao' ? `<select data-k="resultado">${['', 'Aprov.', 'Reprov.', 'Aprov. com Pendência'].map(v => `<option ${e.resultado === v ? 'selected' : ''} value="${v}">${v || 'resultado…'}</option>`).join('')}</select>` : ''}</td>
      <td><textarea data-k="retorno" rows="2" placeholder="—">${esc(e.retorno)}</textarea></td>
      <td><button type="button" class="im-rev-origem" title="${esc(e.origem || 'sem mensagem de origem')}">💬</button></td></tr>`).join('') || '<tr><td colspan="8" class="vazio">Nenhum item.</td></tr>';
    const n = a.eventos.filter(e => e.sel).length;
    $('#im-rev-aplicar').textContent = `✅ Incluir no projeto (${n} ite${n === 1 ? 'm' : 'ns'}${a.planilhas.length ? ` + ${a.planilhas.reduce((s, p) => s + p.novos, 0)} ativos` : ''})`;
    let dl = $('#im-rev-pavs'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'im-rev-pavs'; document.body.appendChild(dl); }
    dl.innerHTML = (a.pavs || []).map(p => `<option value="${esc(p)}">`).join('');
  }
  $('#im-rev-filtros').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { IMPL_FILTRO = b.dataset.f; desenharRevisaoImpl(); } });
  $('#im-rev-busca').addEventListener('input', () => desenharRevisaoImpl());
  $('#im-rev-lista').addEventListener('change', e => {
    const tr = e.target.closest('[data-ev]'), k = e.target.dataset.k; if (!tr || !k) return;
    const ev = IMPL_AN.eventos.find(x => x.id === tr.dataset.ev);
    ev[k] = k === 'sel' ? e.target.checked : k === 'itens' ? e.target.value.split('\n').map(x => x.trim()).filter(Boolean) : e.target.value;
    if (k === 'sel' || k === 'tipo' || k === 'tag') desenharRevisaoImpl();
  });
  $('#im-rev-lista').addEventListener('click', e => { const b = e.target.closest('.im-rev-origem'); if (b) dialogo({ titulo: '💬 Mensagens de origem', texto: `<div class="im-origem-txt">${esc(b.title).replace(/\n/g, '<br>')}</div>`, botoes: [['ok', 'Fechar', 'primario']] }); });
  $('#im-rev-todos').addEventListener('change', e => { const vis = new Set([...document.querySelectorAll('#im-rev-lista [data-ev]')].map(x => x.dataset.ev)); IMPL_AN.eventos.forEach(ev => { if (vis.has(ev.id)) ev.sel = e.target.checked; }); desenharRevisaoImpl(); });
  $('#im-rev-voltar').addEventListener('click', () => { mostrarRevisaoImpl(false); abrirJanelaImpl(implAdd); });
  // ---------- salvar a análise: CSV (Excel) e HTML editável (pode voltar em "Novas informações") ----------
  const CAB_EV = ['ID', 'Incluir', 'Data', 'Hora', 'Tipo', 'Pavimento', 'Local', 'TAG', 'O que aconteceu', 'Apontamentos', 'Situação', 'Resultado', 'Retorno / solução', 'Responsável', 'Autor', 'Atualiza', 'Fase', 'Mensagens', 'Início', 'Fim', 'Tarefas feitas'];
  const brData = iso => iso ? iso.split('-').reverse().join('/') : '';
  const linhasEventos = () => IMPL_AN.eventos.map(e => [e.id, e.sel ? 'Sim' : 'Não', brData(e.data), e.hora || '', (TIPOS_EV[e.tipo] || [, e.tipo])[1], e.pav || '', e.local || '', e.tag || '', e.desc || '', (e.itens || []).join(' | '),
    SIT_EV[e.status] || e.status || '', e.resultado || '', e.retorno || '', e.resp || '', e.autor || '', e.ref || '', e.fase || '', (e.m || []).join(', '), brData(e.ini), brData(e.fim), (e.tarefas || []).join(' | ')]);
  const linhasConversa = () => IMPL_AN.conversas.flatMap(c => c.msgs.map(m => [m.n, brData(m.data), m.hora, m.autor, m.msg, m.anexo, m.evento, c.nome]));
  const CAB_CONV = ['Nº', 'Data', 'Hora', 'Autor', 'Mensagem', 'Anexo', 'Evento', 'Conversa'];
  const nomeBaseImpl = () => `${(implAdd ? implAdd.nome : IMPL_AN.nome || 'projeto').replace(/[^\w-]+/g, '_')}_${new Date().toISOString().slice(0, 10)}`;
  const baixarTexto = (nome, txt, tipo) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: tipo })); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); };
  const paraCsv = (cab, linhas) => '\ufeff' + [cab, ...linhas].map(l => l.map(v => { const t = String(v ?? '').replace(/\r?\n/g, ' ⏎ '); return /[;"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(';')).join('\r\n');
  $('#im-rev-csv').addEventListener('click', () => {
    baixarTexto(`Eventos_${nomeBaseImpl()}.csv`, paraCsv(CAB_EV, linhasEventos()), 'text/csv;charset=utf-8');
    if (IMPL_AN.conversas.length) setTimeout(() => baixarTexto(`Conversa_${nomeBaseImpl()}.csv`, paraCsv(CAB_CONV, linhasConversa()), 'text/csv;charset=utf-8'), 600);
  });
  $('#im-rev-html').addEventListener('click', () => {
    const tabela = (id, cab, linhas, edit) => `<table id="${id}"${id === 'eventos' ? ' data-cta-eventos="1"' : ''}><thead><tr>${cab.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map(l => `<tr>${l.map((v, i) => `<td${edit && i > 0 ? ' contenteditable="true"' : ''}>${esc(String(v ?? '')).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const titulo = `Análise de arquivos · ${implAdd ? implAdd.nome : IMPL_AN.nome || 'novo projeto'} · ${new Date().toLocaleDateString('pt-BR')}`;
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)}</title>
<style>body{font-family:Segoe UI,Arial,sans-serif;margin:0;background:#f4f6fb;color:#1d2433}header{background:#2B347B;color:#fff;padding:14px 20px;border-bottom:4px solid #FBCB03;position:sticky;top:0;z-index:3}
h1{font-size:18px;margin:0 0 4px}header p{margin:0;font-size:12.5px;opacity:.85}.barra{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}button,input{font:inherit;font-size:13px;border-radius:8px;border:0;padding:7px 12px}
button{background:#FBCB03;color:#1d2433;font-weight:700;cursor:pointer}button.sec{background:#fff}input{min-width:220px}main{padding:16px 20px}h2{font-size:15px;margin:18px 0 8px}
table{border-collapse:collapse;width:100%;background:#fff;font-size:12.5px;box-shadow:0 1px 4px rgba(0,0,0,.08)}th{background:#e8ebf5;text-align:left;padding:7px;position:sticky;top:92px}td{border-top:1px solid #e3e7ef;padding:6px 7px;vertical-align:top}
td[contenteditable]:hover{background:#fffbe6}td[contenteditable]:focus{outline:2px solid #FBCB03;background:#fffdf3}.dica{font-size:12.5px;color:#555;margin:0 0 6px}</style></head><body>
<header><h1>${esc(titulo)}</h1><p>Clique em qualquer célula de <b>Eventos</b> para corrigir. Depois use <b>💾 Salvar alterações</b> e envie este arquivo de volta em <b>Novas informações</b> no CTA.</p>
<div class="barra"><button onclick="salvar()">💾 Salvar alterações</button><button class="sec" onclick="csv('eventos')">⬇️ CSV dos eventos</button>${IMPL_AN.conversas.length ? '<button class="sec" onclick="csv(\'conversa\')">⬇️ CSV da conversa</button>' : ''}<input id="busca" placeholder="🔎 Filtrar linhas…" oninput="filtrar(this.value)"></div></header>
<main><h2>Eventos extraídos (${IMPL_AN.eventos.length})</h2><p class="dica">Tipo: Chamado, Ocorrência, Atividade, Verificação, Atualização, Decisão, Pendência ou Informativo · Situação: Aberto, Em andamento, Aguardando, Resolvido · Resultado: Aprov., Reprov., Aprov. com Pendência · Incluir: Sim/Não · Apontamentos separados por |</p>
${tabela('eventos', CAB_EV, linhasEventos(), true)}
${IMPL_AN.conversas.length ? `<h2>Conversa convertida em planilha</h2>${tabela('conversa', CAB_CONV, linhasConversa(), false)}` : ''}</main>
<script>
function filtrar(q){q=q.toLowerCase();document.querySelectorAll('tbody tr').forEach(function(t){t.style.display=!q||t.textContent.toLowerCase().indexOf(q)>=0?'':'none'})}
function salvar(){var a=document.createElement('a');document.getElementById('busca').value='';filtrar('');a.href=URL.createObjectURL(new Blob(['<!DOCTYPE html>\\n'+document.documentElement.outerHTML],{type:'text/html'}));a.download=document.title.replace(/[^\\w\\u00C0-\\u00FF-]+/g,'_')+'.html';a.click()}
function csv(id){var l=[].map.call(document.querySelectorAll('#'+id+' tr'),function(tr){return [].map.call(tr.children,function(c){var t=c.innerText.replace(/\\r?\\n/g,' ');return /[;"]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t}).join(';')});var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\\ufeff'+l.join('\\r\\n')],{type:'text/csv'}));a.download=id+'.csv';a.click()}
</` + `script></body></html>`;
    baixarTexto(`Analise_${nomeBaseImpl()}.html`, html, 'text/html;charset=utf-8');
  });
  $('#im-rev-aplicar').addEventListener('click', async () => {
    const b = $('#im-rev-aplicar'), msg = $('#impl-msg');
    const eventos = IMPL_AN.eventos.filter(e => e.sel).map(({ origem, sel, ...e }) => e);
    b.disabled = true; msg.classList.remove('erro'); msg.textContent = '💾 Incluindo no projeto…';
    try {
      const r = await api('/api/implantacoes/aplicar-analise', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        id: implAdd ? implAdd.id : undefined, nome: IMPL_AN.nome, eventos, planilhas: IMPL_AN.planilhas, emp: IMPL_AN.emp,
        conversas: IMPL_AN.conversas.map(({ msgs, ...c }) => c) }) });
      const z = r.resumo || {};
      const partes = [[z.ativos, 'ativos'], [z.chamados, 'chamados'], [z.ocorrencias, 'ocorrências'], [z.atividades, 'atividades'], [z.atualizadas, 'atualizações'], [z.verificacoes, 'verificações'], [z.apontamentos, 'apontamentos'], [z.premissas, 'premissas']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`);
      msg.textContent = `✅ ${r.criado ? 'Projeto criado' : 'Incluído no projeto'}: ${partes.join(', ') || 'nada novo'}.`;
      await new Promise(t => setTimeout(t, 1800));
      $('#modal-impl').classList.add('oculto'); mostrarRevisaoImpl(false);
      await abrirPainel('impl'); abrirImpl(r.id);
    } catch (er) { msg.textContent = er.message; msg.classList.add('erro'); }
    finally { b.disabled = false; }
  });
  $('#form-impl').addEventListener('submit', async e => {
    e.preventDefault();
    const modeloEsc = implAdd ? 'arquivos' : (document.querySelector('input[name=im-modelo]:checked') || {}).value, msg = $('#impl-msg'), bt = e.target.querySelector('button[type=submit]');
    try {
      let r;
      if (modeloEsc === 'arquivos') {
        if (!arqsImpl.length) { msg.textContent = 'Inclua pelo menos um arquivo (conversa do WhatsApp ou planilha).'; return; }
        bt.disabled = true; msg.classList.remove('erro');
        const aviso = t => { msg.textContent = t; };
        const arquivos = await lerArquivosImpl(arqsImpl, aviso);
        if (!arquivos.length) throw new Error('Não encontrei conversas (.txt) nem planilhas nos arquivos escolhidos.');
        aviso(`🤖 Convertendo as conversas em planilha e lendo com a IA (${arquivos.length} arquivo${arquivos.length > 1 ? 's' : ''})… pode levar alguns minutos em conversas longas.`);
        const t0 = Date.now(), relogio = setInterval(() => aviso(`🤖 Analisando… ${Math.round((Date.now() - t0) / 1000)} s · conversas longas são lidas em partes`), 1000);
        try { IMPL_AN = await api('/api/implantacoes/analisar-arquivos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: implAdd ? implAdd.id : undefined, arquivos }) }); }
        finally { clearInterval(relogio); }
        IMPL_AN.nome = implAdd ? '' : $('#im-nome').value;
        IMPL_AN.eventos.forEach(ev => { ev.sel = ev.sel !== false; });
        aviso(''); mostrarRevisaoImpl(true);
        return;
      } else {
        r = await api('/api/implantacoes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: $('#im-nome').value, modelo: modeloEsc }) });
      }
      $('#modal-impl').classList.add('oculto');
      await abrirPainel('impl');
      abrirImpl(r.id);
    } catch (err) { msg.textContent = err.message; msg.classList.add('erro'); }
    finally { bt.disabled = false; }
  });

  $('#projeto-editar').addEventListener('click', () => editarProjeto(projetoAberto));
  $('#form-projeto').addEventListener('submit', async e => {
    e.preventDefault();
    const dados = { chave: projetoAberto?.chave, nome: $('#pj-nome').value, descricao: $('#pj-desc').value, icone: $('#pj-icone').value,
      cor: $('#pj-cor').value, status: $('#pj-status').value, imagem: $('#pj-imagem').value.trim() };
    try {
      const r = await api('/api/moderador/projetos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dados) });
      $('#modal-projeto').classList.add('oculto');
      if (!r.persistente) $('#hub-msg').textContent = 'Atenção: o banco ainda não tem a tabela "projetos"; a mudança vale só até o servidor reiniciar.';
      carregarHub();
    } catch (err) { $('#projeto-msg').textContent = err.message; }
  });
  $('#pj-apagar').addEventListener('click', async () => {
    if (!projetoAberto) return;
    const b = $('#pj-apagar');
    if (b.dataset.confirmar !== '1') { b.dataset.confirmar = '1'; b.textContent = 'Toque de novo para apagar'; setTimeout(() => { b.dataset.confirmar = ''; b.textContent = '🗑️ Apagar projeto'; }, 4000); return; }
    try {
      await api('/api/moderador/projetos/apagar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chave: projetoAberto.chave }) });
      $('#modal-projeto').classList.add('oculto'); carregarHub();
    } catch (err) { $('#projeto-msg').textContent = err.message; }
  });
  $('#btn-hub').addEventListener('click', () => { pararFala(); alternarConversa(false); abrirHub(); });
  // Aparência: tema escuro (padrão) ou claro, salvo neste aparelho
  function aplicarTema(t) {
    document.documentElement.classList.toggle('tema-claro', t === 'claro');
    document.querySelectorAll('[data-tema]').forEach(b => b.classList.toggle('ativa', b.dataset.tema === t));
    guardar.salvar('cta_tema', t === 'escuro' ? 'escuro' : 'claro');
    try { configEstoque(); } catch {}
  }
  document.querySelectorAll('[data-tema]').forEach(b => b.addEventListener('click', () => aplicarTema(b.dataset.tema)));
  // Tema claro é o padrão de instalação; o escuro só se o usuário escolher
  aplicarTema(guardar.ler('cta_tema') === 'escuro' ? 'escuro' : 'claro');
  $('#btn-menu-hub').addEventListener('click', () => $('#btn-menu').click());
  $('#btn-hub-usuarios').addEventListener('click', () => abrirModerador('cadastros'));

  // =====================================================================
  // Assistente flutuante, ativação por voz ("CyberBot ativar") e transcrições
  // =====================================================================
  const esperar = ms => new Promise(ok => setTimeout(ok, ms));
  const semAcento = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Chamar o bot: qualquer frase com "bot" (ou CyberBot, Cyber Bot, Saiber bot, robô…) + ativar/ligar/chamar/acordar, em qualquer ordem.
  // Ex.: "bot ativar", "ativar bot", "CyberBot ativar", "cyber bot ativar", "ativar o cyber bot", "liga o bot", "ativa aí o robô".
  // V.123: mais restrito (ativava sozinho). Precisa do nome do bot E de um verbo de ativação perto.
  const BOT_FALADO = '\\b(?:(?:c[iy]ber|saiber|siber|sa[iy]ber)\\s*-?\\s*)?(?:bot|bote|bots|boot|boti)\\b|\\brob[oô]\\b|\\bc[iy]berbot\\w*|\\bmodo\\s+(?:de\\s+)?conversa\\w*';
  const VERBO_ATIVAR = '\\b(?:ativ|lig[au]|acord)\\w*';
  // V.216: o reconhecimento de voz às vezes ouve "bot" como bob/bolt/bod/bode/bota/both/bat/bó: só vale com o verbo COLADO ("bob ativar", "ativar bolt")
  const BOT_PARECIDO = '\\b(?:bob|bolt|bod|bode|bota|both|bat|bo)\\b';
  const VERBO_COLADO = '\\b(?:ativ|activ|lig[au]|acord)\\w*';
  const RX_ATIVAR = new RegExp(`(?:${BOT_FALADO}).{0,20}${VERBO_ATIVAR}|${VERBO_ATIVAR}.{0,12}(?:${BOT_FALADO})|${BOT_PARECIDO}[\\s,.!-]{0,3}${VERBO_COLADO}|${VERBO_COLADO}[\\s,.!-]{0,3}(?:o\\s+|a\\s+)?${BOT_PARECIDO}|(?:${BOT_FALADO})[\\s,.!-]{0,3}\\bactiv\\w*`);
  const RX_BOT = new RegExp(BOT_FALADO);
  // frases que a transcrição costuma inventar com ruído ou silêncio: nunca ativam
  const RX_ALUCINACAO = /legenda|amara\.org|inscreva|obrigad[oa] por assistir|^\W*(obrigad[oa]|tchau|ok)\W*$/;
  // "CyberBot desativar" (ou "desativar o CyberBot") encerra a conversa por voz de qualquer tela
  const VERBO_DESATIVAR = '\\b(?:des\\s*ativ|deslig|deativ|encerr)\\w*';
  const RX_DESATIVAR = new RegExp(`(?:${BOT_FALADO}).{0,25}${VERBO_DESATIVAR}|${VERBO_DESATIVAR}.{0,15}(?:${BOT_FALADO})`);
  function desativarBot() {
    const havia = FLUT.ligado || RT.ativo || modoConversa;
    if (FLUT.ligado || RT.flutuante) desligarFlutuante();
    else if (RT.ativo) encerrarTempoReal();
    if (modoConversa) alternarConversa(false);
    if (havia) { mostrarBalao('CyberBot desativado. Diga “CyberBot ativar” para chamar de novo.'); setTimeout(() => retomarAtivacao(), 800); }
    return havia;
  }
  const RX_REGISTRAR = /\b(registr|anot|ditar|transcrev)\w*\s+(os\s+|uns\s+)?dados\b|\bregistr\w*\s+(um\s+|o\s+)?registro/;
  const RX_POR_FAVOR = /\bpor\s*favor\b|\bpf\b|\bpfv\b/;
  const RX_FINALIZAR = /\b(finaliz|encerr|termin|conclu)\w*\s+(o\s+)?(registro|transcri\w*|ditado)\b/;
  const RX_CANCELAR = /\bcancel\w*\s+(o\s+)?(registro|transcri\w*|ditado)\b/;

  // Microfone compartilhado pela escuta de ativação e pelo bloco de notas
  const MIC = { stream: null, ctx: null, an: null, buf: null };
  async function abrirMic() {
    if (MIC.stream && MIC.stream.getAudioTracks().some(t => t.readyState === 'live')) return;
    MIC.stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_VOZ() });
    MIC.ctx = new AudioContext();
    MIC.an = MIC.ctx.createAnalyser(); MIC.an.fftSize = 1024;
    MIC.ctx.createMediaStreamSource(MIC.stream).connect(MIC.an);
    MIC.buf = new Uint8Array(MIC.an.fftSize);
  }
  function fecharMic() {
    MIC.stream?.getTracks().forEach(t => t.stop());
    try { MIC.ctx?.close(); } catch {}
    Object.assign(MIC, { stream: null, ctx: null, an: null, buf: null });
  }
  function volumeMic() {
    if (!MIC.an) return -1; // microfone foi fechado no meio da gravação
    MIC.an.getByteTimeDomainData(MIC.buf);
    let soma = 0; for (const v of MIC.buf) soma += (v - 128) ** 2;
    return Math.sqrt(soma / MIC.buf.length);
  }
  // Grava um trecho de fala: termina após `silencio` ms calado, `espera` ms sem ninguém falar ou `max` ms no total
  async function gravarTrecho({ silencio = 900, espera = 8000, max = 8000, parar = () => false } = {}) {
    await abrirMic();
    if (MIC.ctx.state === 'suspended') await MIC.ctx.resume().catch(() => {});
    const formato = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || '';
    const gravador = new MediaRecorder(MIC.stream, formato ? { mimeType: formato } : undefined);
    const partes = [];
    gravador.ondataavailable = e => e.data.size && partes.push(e.data);
    gravador.start(250);
    let falaMs = 0;
    await new Promise(ok => {
      const inicio = Date.now(); let ultimaVoz = 0, falou = false;
      // ruído de fundo: o "piso" acompanha o volume mais baixo recente; só conta como fala o que passa bem acima dele
      let piso = null;
      const t = setInterval(() => {
        const agora = Date.now();
        const vol = volumeMic();
        if (vol < 0) { clearInterval(t); ok(); return; }
        piso = piso === null ? vol : (vol < piso ? vol : piso + (vol - piso) * 0.02);
        // limiar fixo (6) como antes; no modo barulhento sobe só um pouco acima do ruído de fundo
        // limiar acompanha o ruído do ambiente: sala silenciosa = sensível (fala baixa ou microfone longe também vale)
        const limiar = ruidoso() ? Math.max(6, Math.min(piso * 1.4 + 2, 14)) : Math.max(5, Math.min(piso * 2 + 2, 12));
        if (vol > limiar) { if (falou) falaMs += 100; ultimaVoz = agora; falou = true; }
        if ((falou && agora - ultimaVoz > silencio) || (!falou && agora - inicio > espera) || agora - inicio > max || parar()) { clearInterval(t); ok(); }
      }, 100);
    });
    await new Promise(ok => { gravador.onstop = ok; try { gravador.stop(); } catch { ok(); } });
    const tipo = (gravador.mimeType || 'audio/webm').split(';')[0];
    return { audio: new Blob(partes, { type: tipo }), falaMs };
  }
  async function transcreverAudio(audio, uso) {
    if (!audio || audio.size < 1500) return '';
    // o navegador grava em webm/mp4; a IA do Google aceita com segurança WAV/MP3/OGG: converte aqui no aparelho
    if (!/wav|mp3|mpeg|ogg|flac/.test(audio.type || '')) {
      try { const a = await decodificarAudio(audio); if (a && a.duration > 0.2) audio = parteMono(a, 0, a.duration); } catch { /* manda como veio */ }
    }
    const r = await api('/api/voz' + (uso ? '?uso=' + uso : ''), { method: 'POST', headers: { 'content-type': audio.type || 'audio/webm' }, body: audio });
    return String(r.texto || '').trim();
  }

  // ---------- escuta de ativação ----------
  const AS = { ligado: guardar.ler('cta_ativar_voz') !== 'nao', rodando: false, ok: false, ocupado: false };
  const cyberbotLiberado = () => { const p = projetosHub.find(x => x.chave === 'cyberbot'); return !p || p.liberado !== false; };
  function podeEscutar() {
    return AS.ligado && AS.ok && cyberbotLiberado() && document.body.dataset.logado === 'sim' && !document.hidden && !RT.ativo && !modoConversa && !DT.ativo && !AS.ocupado
      && !$('#btn-mic').classList.contains('ativo') && !document.body.classList.contains('iniciando');
  }
  async function cicloAtivacao() {
    if (AS.rodando) return;
    AS.rodando = true; atualizarFab();
    try {
      while (podeEscutar()) {
        let trecho;
        try { trecho = await gravarTrecho({ silencio: 600, espera: 10000, max: 6000, parar: () => !podeEscutar() }); }
        // microfone ocupado ou recusado: tenta de novo daqui a pouco (antes desligava a escuta até reiniciar o app)
        catch (e) { console.warn('Escuta de ativação indisponível:', e.message); diagAtivacao('microfone indisponível (' + e.message + ')'); fecharMic(); await esperar(4000); continue; }
        if (!podeEscutar()) break;
        // Só envia frases curtas (o comando): conversa comprida ao redor é ignorada e não gasta transcrição
        // "bot ativar" leva ~0,6 s: trecho mais curto que 0,35 s é barulho
        if (trecho.falaMs < 350 || trecho.falaMs > 6000) continue;
        let texto = '';
        try { texto = await transcreverAudio(trecho.audio, 'ativacao'); }
        catch (e) { console.warn('[CTA] ativação por voz:', e.message); diagAtivacao('erro ao transcrever: ' + e.message); await esperar(3000); continue; }
        if (!texto) continue;
        const tratou = await comandoDeVoz(texto, 'ativacao');
        diagAtivacao(`ouvi “${texto.slice(0, 80)}”${tratou ? ' ✓ comando reconhecido' : ''}`);
      }
    } finally {
      AS.rodando = false;
      if (!DT.ativo) fecharMic();
      atualizarFab();
    }
  }
  // Diagnóstico em Configurações: mostra a última frase que a escuta do comando ouviu
  function diagAtivacao(txt) { const el = $('#ativ-diag'); if (el) el.textContent = `Escuta do comando (${new Date().toLocaleTimeString('pt-BR').slice(0, 5)}): ${txt}`; }
  function motivoParada() {
    if (!AS.ligado) return 'desligada (marque a opção acima)';
    if (!AS.ok) return 'este aparelho não permite gravar áudio';
    if (!cyberbotLiberado()) return 'CyberBot não liberado para o seu usuário';
    if (RT.ativo || FLUT.ligado) return 'pausada: conversa com o bot em andamento';
    if (modoConversa || $('#btn-mic').classList.contains('ativo')) return 'pausada: microfone do chat em uso';
    if (DT.ativo) return 'pausada: registro de dados em andamento';
    return '';
  }
  function retomarAtivacao() { setTimeout(() => {
    if (podeEscutar()) { if (!AS.rodando) diagAtivacao('ouvindo… diga “bot ativar”'); cicloAtivacao(); }
    else { atualizarFab(); const m = motivoParada(); if (m && document.body.dataset.logado === 'sim') diagAtivacao(m); }
  }, 600); }
  document.addEventListener('visibilitychange', retomarAtivacao);
  setInterval(retomarAtivacao, 5000);

  // Interpreta um comando falado. Devolve true se tratou o comando.
  async function comandoDeVoz(texto, origem) {
    const t = semAcento(texto);
    // escuta passiva: ignora frase inventada pela transcrição e só obedece quando o nome do bot foi dito
    if (origem === 'ativacao' && (RX_ALUCINACAO.test(t) || !RX_BOT.test(t))) return false;
    if (RX_DESATIVAR.test(t)) { desativarBot(); return true; }
    { const nomeLig = acharPedidoLigar(texto); if (nomeLig) { ligarPara(nomeLig, true); return true; } }
    if (RX_REGISTRAR.test(t)) {
      if (RX_POR_FAVOR.test(t)) { abrirDitado(); return true; }
      if (origem !== 'tempo-real') { AS.ocupado = true; await falar('Registro sim! É só pedir com um por favor.'); AS.ocupado = false; }
      return true;
    }
    if (origem === 'ativacao' && RX_ATIVAR.test(t)) { abrirConversaVoz(); return true; }
    return false;
  }
  // Conversa flutuante: começa na tela atual e só para quando o técnico tocar de novo no botão flutuante
  const FLUT = { ligado: false, tentativas: 0 };
  function ligarFlutuante() {
    if (DT.ativo || RT.ativo) return;
    FLUT.ligado = true; FLUT.tentativas = 0;
    fecharMic();
    iniciarTempoReal({ flutuante: true });
  }
  function desligarFlutuante() {
    FLUT.ligado = false;
    if (RT.ativo && RT.flutuante) encerrarTempoReal();
    esconderBalao(); atualizarFab(); retomarAtivacao();
  }
  function reconectarFlutuante() {
    if (!FLUT.ligado) return;
    encerrarTempoReal();
    if (++FLUT.tentativas > 5) { FLUT.ligado = false; mostrarBalao('A conexão de voz caiu. Toque no botão para conversar de novo.'); atualizarFab(); return; }
    mostrarBalao('Reconectando…');
    setTimeout(() => { if (FLUT.ligado && !RT.ativo && !DT.ativo) { RT.reconectando = true; iniciarTempoReal({ flutuante: true }); } }, 1500 * FLUT.tentativas);
  }
  let tempoBalao;
  function mostrarBalao(texto, contínuo) {
    const b = $('#fab-balao'); if (!b) return;
    b.textContent = texto.length > 260 ? '…' + texto.slice(-260) : texto;
    b.classList.remove('oculto');
    const f = $('#fab-bot').getBoundingClientRect();
    const direita = f.left > innerWidth / 2;
    b.style.top = Math.min(innerHeight - 80, f.top + 4) + 'px';
    b.style.left = direita ? '' : (f.right + 10) + 'px';
    b.style.right = direita ? (innerWidth - f.left + 10) + 'px' : '';
    clearTimeout(tempoBalao);
    tempoBalao = setTimeout(esconderBalao, contínuo ? 9000 : 7000);
  }
  function esconderBalao() { $('#fab-balao')?.classList.add('oculto'); }

  // Abre telas e módulos a pedido do técnico (a "mão" dele quando estiver ocupado)
  // Abre uma tela e, se pedido, uma aba ou opção dentro dela. Só clica no que está VISÍVEL para a pessoa,
  // então o nível de acesso vale automaticamente (o que não é liberado nem aparece na tela).
  const visivelEl = el => !!(el && el.offsetParent !== null && !el.disabled && !el.closest('.oculto'));
  // ---------- O bot enxerga a tela: texto visível, abas ativas e opções clicáveis (inclui o que está dentro dos quadros) ----------
  const TELAS_NOMES = { 'tela-admin': 'CTA ADMIN', 'tela-hub': 'CTA HUB (tela principal com os módulos)', 'tela-painel': 'Painel CTA HUB', 'tela-supply': 'CTA Supply', 'tela-team': 'CTA Team',
    'tela-activemind': 'Active Mind', 'tela-tst': 'TST', 'tela-feedback': 'Feedback', 'tela-modulo': 'Módulo aberto' };
  function docsVisiveis(raiz) {
    const docs = [{ doc: document, raiz: raiz || document.body, onde: '' }];
    for (const f of (raiz || document).querySelectorAll('iframe')) {
      try { if (f.offsetParent !== null && f.contentDocument && f.contentDocument.body) docs.push({ doc: f.contentDocument, raiz: f.contentDocument.body, onde: f.title || f.id || 'quadro' }); } catch {}
    }
    return docs;
  }
  // Qual tela está NA FRENTE da pessoa. Os módulos abrem por cima do CTA HUB (o HUB continua "aceso" por baixo),
  // então não vale "a primeira tela aberta": pergunta ao navegador o que está desenhado no centro da tela e,
  // se não der, usa a ordem de cima para baixo (módulos antes do HUB).
  function telaVisivel() {
    const abertas = Object.keys(TELAS_NOMES).map(id => document.getElementById(id))
      .filter(e => e && !e.classList.contains('oculto') && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden');
    if (!abertas.length) return null;
    const pontos = [[0.5, 0.5], [0.5, 0.3], [0.3, 0.7], [0.7, 0.7]];
    for (const [x, y] of pontos) {
      for (const el of document.elementsFromPoint(innerWidth * x, innerHeight * y) || []) {
        if (el.closest('#fab-bot, #fab-balao, #conversa-flutuante, .conversa, .modal')) continue;
        const t = el.closest('[id^="tela-"]');
        if (t && abertas.includes(t)) return t;
        if (t) break;
      }
    }
    const ordem = ['tela-admin', 'tela-modulo', 'tela-supply', 'tela-team', 'tela-feedback', 'tela-activemind', 'tela-tst', 'tela-painel', 'tela-hub'];
    return ordem.map(id => abertas.find(e => e.id === id)).find(Boolean) || abertas[0];
  }
  function lerTela() {
    const tela = telaVisivel();
    const modais = [...document.querySelectorAll('.modal:not(.oculto)')].filter(m => m.offsetParent !== null || getComputedStyle(m).display !== 'none');
    const raiz = modais.length ? modais[modais.length - 1] : tela;
    if (!raiz) return { local: 'CTA CyberBot (tela de conversa com o bot)', texto: '', opcoes: [] };
    const ativo = sel => [...(tela || document).querySelectorAll(sel)].filter(visivelEl).map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
    let local = tela ? TELAS_NOMES[tela.id] : '';
    if (tela && tela.id === 'tela-modulo') { const p = (projetosImpl || []).find(x => 'impl:' + x.id === moduloAberto); local = p ? `Projeto de implantação ${p.nome}` : `Módulo ${($('#modulo-titulo').textContent || '').trim() || moduloAberto || ''}`; }
    if (!tela && document.body.dataset.logado === 'sim') local = 'CTA CyberBot (tela de conversa com o bot)';
    const abas = [...new Set(ativo('.painel-aba.ativo, .painel-aba.ativa, .tm-aba.ativa, .tm-aba.ativo, .sp-aba.ativo, .sp-aba.ativa, .conh-aba.ativa, [role="tab"][aria-selected="true"], .aba.ativa, .ativo[data-aba]'))].slice(0, 8);
    let texto = '';
    for (const d of docsVisiveis(raiz)) {
      let t = ''; try { t = (d.raiz.innerText || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); } catch {}
      if (t) texto += (d.onde ? `\n[dentro de ${d.onde}]\n` : '') + t + '\n';
    }
    const opcoes = [];
    for (const d of docsVisiveis(raiz)) for (const el of d.raiz.querySelectorAll('button, [role="tab"], a, summary, .chip, label')) {
      if (el.offsetParent === null || el.disabled || el.closest('#fab-bot, #conversa-flutuante, .conversa')) continue;
      const tx = (el.getAttribute('aria-label') || el.textContent || el.title || '').replace(/\s+/g, ' ').trim();
      if (tx && tx.length <= 50 && !opcoes.includes(tx)) opcoes.push(tx);
      if (opcoes.length >= 90) break;
    }
    if (abas.length && local) local += ' › ' + abas[0].replace(/\s*\d+$/, '');   // aba aberta (ex.: "CTA Team › 🎯 Matriz de Eisenhower")
    return { local: [local, modais.length ? 'janela aberta: ' + ((raiz.querySelector('h2, h3, .tit, b') || {}).textContent || '').trim().slice(0, 60) : ''].filter(Boolean).join(' · '), abas_ativas: abas,
      texto: texto.slice(0, 9000) + (texto.length > 9000 ? '\n…(continua; role a tela para ver o resto)' : ''), opcoes };
  }
  window.CTA_TELA = () => { try { return lerTela().local; } catch (e) { return 'erro: ' + e.message; } };   // diagnóstico: onde o bot acha que a pessoa está
  // ações que o bot do chat escreve no fim da resposta ("CLICAR: Lista Consolidada" / "ABRIR: team | Matriz de Eisenhower")
  async function executarAcoesBot(texto) {
    const linhas = String(texto || '').split('\n'), feitas = [];
    const resto = linhas.filter(l => !/^\s*(CLICAR|ABRIR)\s*:/i.test(l)).join('\n').trim();
    for (const l of linhas) {
      const m = /^\s*(CLICAR|ABRIR)\s*:\s*(.+)$/i.exec(l); if (!m) continue;
      try {
        if (/^abrir$/i.test(m[1])) { const [dest, aba] = m[2].split('|').map(s => s.trim()); const r = await irPara(dest, '', aba || ''); if (r && r.ok) feitas.push(r.opcao ? `${r.aberto} › ${r.opcao}` : r.aberto); }
        else { const r = clicarOpcao(m[2].trim()); if (r) feitas.push(r); }
      } catch {}
      await new Promise(r => setTimeout(r, 700));
    }
    return { texto: resto, feitas };
  }
  function clicarOpcao(alvo) {
    const a = semAcento(alvo).replace(/^(a |o )?(aba|opcao|botao|menu)\s+(de |do |da )?/, '').trim().replace(/^(os |as )?chamados?$/, 'providencias').replace(/^(?:o |os |a |as )?(?:crachas?|(?:cartao|cartoes) de identificacao)$/, 'cartoes de identificacao');
    if (!a) return null;
    const abaMz = document.querySelector('.tm-aba[data-tm="matriz"]');
    if (/eisenhower|aisenhower|matriz/.test(a) && abaMz && visivelEl(abaMz)) { TM.aba = 'matriz'; desenharTeam(); return 'Matriz de Eisenhower'; }
    const sel = 'button, [role="tab"], a, summary, .aba-mod, [data-aba], [data-mod], [data-sub], .chip, .aba, .sub-aba, label, .card-modulo, .cartao, li[tabindex]';
    let melhor = null, pts = 0;
    const todos = docsVisiveis().flatMap(d => [...d.raiz.querySelectorAll(sel)]);
    for (const el of todos) {
      if (el.offsetParent === null || el.disabled || el.closest('.oculto') || el.closest('#fab-bot, #conversa-flutuante, .conversa')) continue;
      const tx = semAcento((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '') + ' ' + (el.title || '')).replace(/\s+/g, ' ').trim();
      if (!tx || tx.length > 80) continue;
      let p = 0;
      if (tx === a) p = 100; else if (tx.startsWith(a)) p = 80; else if (tx.includes(a)) p = 60;
      else { const ws = a.split(' ').filter(w => w.length > 2); const ok = ws.filter(w => tx.includes(w)).length; if (ws.length && ok === ws.length) p = 40; }
      if (p > pts) { pts = p; melhor = el; }
    }
    if (!melhor) return null;
    melhor.scrollIntoView?.({ block: 'nearest' }); melhor.click();
    return (melhor.textContent || melhor.getAttribute('aria-label') || alvo).replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  // Nome de projeto dito por voz ("Meli cidade", "felicidade") → projeto de implantação mais parecido
  function distTxt(a, b) { let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const at = [i]; for (let j = 1; j <= b.length; j++) at[j] = Math.min(ant[j] + 1, at[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); ant = at; } return ant[b.length]; }
  function acharProjetoImpl(frase) {
    const ws = semAcento(frase || '').split(/[^a-z0-9]+/).filter(Boolean); let melhor = null, nota = 0;
    for (const p of projetosImpl) {
      const alvo = semAcento(p.nome).replace(/[^a-z0-9]/g, ''); if (!alvo) continue;
      for (let i = 0; i < ws.length; i++) for (let k = 1; k <= 4 && i + k <= ws.length; k++) {
        const g = ws.slice(i, i + k).join(''); if (Math.abs(g.length - alvo.length) > 3) continue;
        const s = alvo.length < 4 ? (g === alvo ? 1 : 0) : 1 - distTxt(g, alvo) / Math.max(g.length, alvo.length);
        if (s > nota) { nota = s; melhor = p; }
      }
    }
    return nota >= 0.8 ? melhor : null;
  }
  // abre uma aba dentro do projeto aberto (Cronograma, Lista Consolidada…): a página do projeto responde se achou
  function abaNoProjeto(nomeAba, espera = 6000) {
    const fr = $('#modulo-frame'); if (!fr || !fr.contentWindow) return Promise.resolve(null);
    return new Promise(ok => {
      let feito = false, tentativas = 0;
      const fim = v => { if (feito) return; feito = true; window.removeEventListener('message', ouvir); ok(v); };
      const ouvir = ev => { if (ev.source === fr.contentWindow && ev.data && ev.data.type === 'cta-impl:aba-ok') { if (ev.data.ok || tentativas > 6) fim(ev.data); } };
      window.addEventListener('message', ouvir);
      const enviar = () => { if (feito) return; tentativas++; try { fr.contentWindow.postMessage({ type: 'cta-impl:aba', nome: nomeAba }, '*'); } catch {} if (tentativas < 12) setTimeout(enviar, espera / 12); else fim(null); };
      enviar();
    });
  }
  const implNaTela = () => !$('#tela-modulo').classList.contains('oculto') && String(moduloAberto || '').startsWith('impl:');
  async function irPara(destino, nome, aba) {
    const d = semAcento(destino || nome || '').replace(/^cta\s*/, '').trim();
    // Projeto de implantação pelo nome (destino ou aba podem trazer o nome): abre o projeto e, se pedido, a aba dele
    if (d || aba) {
      if (!projetosImpl.length) { try { projetosImpl = (await api('/api/implantacoes')).projetos || []; } catch {} }
      const pj = acharProjetoImpl(destino || nome) || (/implanta|projeto|hub|^$/.test(d) ? acharProjetoImpl(aba) : null);
      if (pj) {
        const abaDentro = aba && !acharProjetoImpl(aba) ? aba : '';
        if (!(implNaTela() && implAberto === pj.id)) {
          document.querySelectorAll('.modal').forEach(m => { if (m.id !== 'modal-ditado') m.classList.add('oculto'); });
          ['#tela-supply', '#tela-team', '#tela-feedback', '#tela-activemind', '#tela-tst'].forEach(t => $(t)?.classList.add('oculto'));
          await abrirImpl(pj.id);
          if (!implNaTela()) return { ok: false, motivo: $('#pn-msg').textContent || `não foi possível abrir o projeto ${pj.nome} (verifique o acesso)` };
        }
        const r = { ok: true, aberto: 'Implantação · ' + pj.nome };
        if (abaDentro) { const a = await abaNoProjeto(abaDentro); if (a && a.ok) r.opcao = a.aba; else r.aviso = `não encontrei a aba "${abaDentro}" no projeto`; }
        return r;
      }
      // projeto já aberto: "abre a Lista Consolidada" / "vai para o Cronograma"
      if (implNaTela() && !/^(principal|inicio|voltar|fechar|hub|painel)$/.test(d)) {
        const a = await abaNoProjeto(aba || destino || nome, 2500);
        if (a && a.ok) return { ok: true, aberto: $('#modulo-titulo').textContent, opcao: a.aba };
      }
    }
    // Cadastros / painel do moderador (só quem gerencia cadastros)
    const MOD = { cadastros: 'cadastros', 'cadastros ativos': 'cadastros', usuarios: 'usuarios', moderador: 'usuarios', 'painel do moderador': 'usuarios', 'painel do cta administrador': 'usuarios', 'cta administrador': 'usuarios',
      'cadastros desativados': 'desativados', desativados: 'desativados', 'cadastros bloqueados': 'bloqueados', bloqueados: 'bloqueados', };
    const CONH = { base: 'conteudos', 'base de conhecimento': 'conteudos', conhecimento: 'conteudos', casos: 'casos', 'casos resolvidos': 'casos', resumo: 'resumo' };
    if (CONH[d] !== undefined) {
      if (!souAdmin) return { ok: false, motivo: 'a Base de conhecimento do CTA HUB é só para o CTA Administrador' };
      await irParaTela('hub', ''); await abrirPainel('conhec'); trocarConhec(CONH[d]);
      return { ok: true, aberto: 'CTA HUB › Conhecimento' };
    }
    if (MOD[d] !== undefined) {
      if (!souGerencia) return { ok: false, motivo: 'o usuário não tem acesso aos cadastros (só Supervisor ou acima)' };
      const b = document.querySelector(`.aba-mod[data-mod="${MOD[d]}"]`);
      if (b && b.classList.contains('so-admin') && !souAdmin) return { ok: false, motivo: 'essa aba é só para o CTA Administrador' };
      await abrirModerador(b ? MOD[d] : 'usuarios');
      const r = { ok: true, aberto: 'Painel de cadastros' + (b ? ', aba ' + b.textContent.trim() : '') };
      if (aba) { await new Promise(t => setTimeout(t, 400)); const c = clicarOpcao(aba); r.opcao = c || undefined; if (!c) r.aviso = `não encontrei "${aba}" visível nessa tela`; }
      return r;
    }
    let r = d ? await irParaTela(destino, nome) : { ok: true, aberto: 'tela atual' };
    // destino não é um módulo: talvez seja uma aba/opção da tela que já está aberta
    if (!r.ok && d && !aba) { const c = clicarOpcao(destino || nome); if (c) return { ok: true, aberto: c }; }
    if (r.ok && aba) {
      let c = null;
      for (let i = 0; i < 8 && !c; i++) { await new Promise(t => setTimeout(t, 250)); c = clicarOpcao(aba); }
      if (c) r.opcao = c; else r.aviso = `não encontrei "${aba}" nessa tela (pode não existir ou não estar liberado para este usuário)`;
    }
    return r;
  }
  const NOMES_DESTINO = { activemind: 'activemind', 'active mind': 'activemind', cursos: 'activemind', ranking: 'activemind', avisos: 'field', reunioes: 'field', chamados: 'field', providencias: 'field', matriz: 'field', eisenhower: 'field', feedback: 'feedback', opiniao: 'feedback', sugestoes: 'feedback', cyberbot: 'cyberbot', chat: 'cyberbot', screen: 'screen', supply: 'supply', ferramentas: 'supply', team: 'field', field: 'field', equipe: 'field' };
  async function irParaTela(destino, nome) {
    const d = semAcento(destino || nome).replace(/^cta\s*/, '').trim();
    const fecharTudo = () => {
      document.querySelectorAll('.modal').forEach(m => { if (m.id !== 'modal-ditado') m.classList.add('oculto'); });
      $('#menu-arpol')?.classList.add('oculto');
      if (!$('#tela-modulo').classList.contains('oculto')) { $('#tela-modulo').classList.add('oculto'); }
      $('#tela-supply').classList.add('oculto'); clearInterval(SP.timer);
      $('#tela-painel').classList.add('oculto'); $('#tela-team').classList.add('oculto'); $('#tela-feedback').classList.add('oculto'); $('#tela-activemind').classList.add('oculto'); $('#tela-tst').classList.add('oculto'); $('#tela-admin').classList.add('oculto');
    };
    if (['admin', 'administracao', 'administrador', 'mensagens do administrador', 'anotacoes de trabalho'].includes(d)) {
      if (!souAdmin) return { ok: false, motivo: 'o CTA ADMIN é só para o CTA Administrador' };
      fecharTudo(); abrirHub(); await abrirAdmin(); return { ok: true, aberto: 'CTA ADMIN' };
    }
    // tela principal = "CTA"; "CTA HUB" / "HUB" é o módulo HUB (painel com Visão geral e Implantação)
    if (['', 'inicio', 'principal', 'tela principal', 'tela inicial', 'home', 'voltar', 'fechar', 'cta'].includes(d)) { fecharTudo(); abrirHub(); return { ok: true, aberto: 'tela principal do CTA' }; }
    if (['configuracoes', 'configuracao', 'ajustes'].includes(d) || d === 'transcricoes') {
      fecharTudo(); ajustarBotaoModerador(); $('#modal-sobre').classList.remove('oculto'); abaCfg(d === 'transcricoes' ? 'trans' : 'conta');
      return { ok: true, aberto: d === 'transcricoes' ? 'Configurações, aba Transcrições' : 'Configurações' };
    }
    if (['hub', 'painel', 'implantacao', 'dashboard', 'visao geral', 'modulo hub'].includes(d)) {
      if (!HUB.ok) return { ok: false, motivo: 'o usuário não tem acesso ao CTA HUB; o administrador precisa liberar' };
      fecharTudo(); abrirHub(); await abrirPainel(d === 'implantacao' ? 'impl' : 'geral');
      if ($('#tela-painel').classList.contains('oculto')) return { ok: false, motivo: $('#hub-msg').textContent || 'não foi possível abrir o Painel' };
      return { ok: true, aberto: d === 'implantacao' ? 'CTA HUB, aba Implantação' : 'CTA HUB (painel)' };
    }
    if (d === 'missao') { fecharTudo(); abrirHub(); abrirMissao(); return { ok: true, aberto: 'janela da missão do CTA' }; }
    const chave = NOMES_DESTINO[d] || d;
    const p = projetosHub.find(x => x.chave === chave) || projetosHub.find(x => semAcento(x.nome).replace(/^cta\s*/, '') === d)
      || projetosHub.find(x => semAcento(x.nome).includes(d));
    if (!p) return { ok: false, motivo: `não existe aplicação "${destino || nome}" no CTA. Disponíveis: ${projetosHub.map(x => x.nome).join(', ')}` };
    if (p.liberado === false) return { ok: false, motivo: `o usuário não tem acesso ao ${p.nome}; ele pode tocar no módulo e usar "Pedir acesso ao administrador"` };
    fecharTudo(); abrirHub();
    if (p.chave === 'cyberbot') { $('#tela-hub').classList.add('oculto'); return { ok: true, aberto: p.nome }; }
    await abrirProjeto(p);
    return { ok: true, aberto: p.nome, observacao: p.status === 'desenvolvimento' && !p.app && p.chave !== 'field' ? 'módulo ainda em desenvolvimento' : undefined };
  }

  function abrirConversaVoz() {
    if (DT.ativo) return;
    fecharMic();
    // chamado pela voz: o botão flutuante volta para a tela (mesmo se tinha sido fechado no ×) e já entra conversando
    if (FABX.dispensado) { FABX.dispensado = false; guardar.salvar('cta_fab_dispensado', null); posicionarFab(); }
    if (window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia) { ligarFlutuante(); atualizarFab(); }
    else { $('#tela-hub').classList.add('oculto'); alternarConversa(true); }
  }

  // ---------- botão flutuante ----------
  const fab = $('#fab-bot');
  const FABX = { dispensado: guardar.ler('cta_fab_dispensado') === '1' };
  function naTelaPrincipal() {
    return !$('#tela-hub').classList.contains('oculto')
      && ['#tela-painel', '#tela-supply', '#tela-modulo', '#tela-team', '#tela-feedback', '#tela-activemind', '#tela-tst'].every(id => $(id).classList.contains('oculto'));
  }
  function atualizarFab() {
    const pode = AS.ok && !souCliente && cyberbotLiberado() && !(RT.ativo && !RT.flutuante) && !DT.ativo && document.body.dataset.logado === 'sim';
    const visivel = pode && (!FABX.dispensado || naTelaPrincipal());
    fab.classList.toggle('oculto', !visivel);
    fab.classList.toggle('apagado', FABX.dispensado);
    fab.classList.toggle('escutando', AS.rodando && !FLUT.ligado);
    fab.classList.toggle('conversando', FLUT.ligado);
    fab.title = FLUT.ligado ? 'Conversando com o CyberBot · toque para parar'
      : AS.rodando ? 'Conversar com o CyberBot · ouvindo “CyberBot ativar”' : 'Conversar com o CyberBot';
    if (FABX.dispensado) fab.title = 'Toque para trazer o CyberBot de volta às telas';
  }
  function posicionarFab() {
    let p = null; try { p = JSON.parse(guardar.ler('cta_fab_pos') || 'null'); } catch {}
    if (FABX.dispensado) p = null;
    if (p && p.x >= 0 && p.y >= 0) { fab.style.left = `calc(${p.x * 100}vw - ${p.x * 46}px)`; fab.style.top = `calc(${p.y * 100}vh - ${p.y * 46}px)`; }
    else { fab.style.left = ''; fab.style.top = ''; } // padrão (CSS): ao lado do logo CTA
  }
  (() => {
    let ini = null, moveu = false;
    fab.addEventListener('pointerdown', e => {
      if (e.target.closest('.fab-x') || FABX.dispensado) { ini = null; return; }
      ini = { x: e.clientX, y: e.clientY, l: fab.offsetLeft, t: fab.offsetTop }; moveu = false; fab.setPointerCapture(e.pointerId);
    });
    fab.addEventListener('click', e => {
      if (e.target.closest('.fab-x')) { e.preventDefault(); e.stopPropagation(); dispensarFab(true); return; }
      if (FABX.dispensado) { e.preventDefault(); dispensarFab(false); }
    });
    fab.addEventListener('pointermove', e => {
      if (!ini) return;
      const dx = e.clientX - ini.x, dy = e.clientY - ini.y;
      if (!moveu && Math.hypot(dx, dy) < 8) return;
      moveu = true; fab.classList.add('arrastando');
      fab.style.left = Math.max(4, Math.min(innerWidth - 50, ini.l + dx)) + 'px';
      fab.style.top = Math.max(4, Math.min(innerHeight - 50, ini.t + dy)) + 'px';
    });
    fab.addEventListener('pointerup', () => {
      if (!ini) return;
      ini = null; fab.classList.remove('arrastando');
      if (moveu) guardar.salvar('cta_fab_pos', JSON.stringify({ x: fab.offsetLeft / Math.max(1, innerWidth - 46), y: fab.offsetTop / Math.max(1, innerHeight - 46) }));
      else if (FLUT.ligado) desligarFlutuante();
      else abrirConversaVoz();
    });
    fab.addEventListener('dblclick', e => { e.preventDefault(); guardar.salvar('cta_fab_pos', null); posicionarFab(); });
    posicionarFab();
  })();

  $('#chk-ativar-voz').checked = AS.ligado;
  $('#chk-ativar-voz').addEventListener('change', e => {
    AS.ligado = e.target.checked; guardar.salvar('cta_ativar_voz', AS.ligado ? null : 'nao');
    if (AS.ligado) retomarAtivacao(); else fecharMic();
    atualizarFab();
  });

  // ---------- bloco de notas por voz ----------
  const DT = { ativo: false, pausado: false, fila: Promise.resolve(), fim: null, cancelado: false };
  function estadoDitado(t) { $('#ditado-estado').textContent = t; }
  function acrescentarDitado(texto) {
    const ta = $('#ditado-texto');
    ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + ' ' : '') + texto.trim();
    ta.scrollTop = ta.scrollHeight;
  }
  async function abrirDitado() {
    if (DT.ativo) return;
    if (RT.ativo) encerrarTempoReal();
    if (modoConversa) alternarConversa(false);
    pararFala();
    Object.assign(DT, { ativo: true, pausado: false, fila: Promise.resolve(), fim: null, cancelado: false, encerradoPorVoz: false });
    $('#ditado-texto').value = '';
    $('#ditado-acoes').classList.remove('oculto'); $('#ditado-pergunta').classList.add('oculto');
    $('#ditado-pausar').textContent = '⏸ Pausar';
    $('#modal-ditado').classList.remove('oculto');
    $('#modal-ditado').classList.add('gravando');
    atualizarFab();
    fecharMic();
    estadoDitado('Preparando…');
    await falar('Pode falar, estou registrando.').catch(() => {});
    estadoDitado('Ouvindo…');
    while (DT.ativo) {
      if (DT.pausado) { await esperar(300); continue; }
      let trecho;
      try { trecho = await gravarTrecho({ silencio: 1300, espera: 20000, max: 30000, parar: () => !DT.ativo || DT.pausado }); }
      catch (e) { estadoDitado('Microfone indisponível: ' + e.message); await esperar(2000); break; }
      if (trecho.falaMs < 300 || !DT.ativo) continue;
      const audio = trecho.audio;
      // A transcrição roda em segundo plano; a gravação continua sem perder o que o técnico fala
      DT.fila = DT.fila.then(async () => {
        if (DT.cancelado || DT.encerradoPorVoz) return;
        estadoDitado('Transcrevendo…');
        let texto = '';
        try { texto = await transcreverAudio(audio); }
        catch (e) { estadoDitado('⚠️ Não transcreveu este trecho: ' + e.message); DT.erros = (DT.erros || 0) + 1; await esperar(2500); return; }
        if (DT.cancelado || DT.encerradoPorVoz) return;
        const t = semAcento(texto);
        if (RX_CANCELAR.test(t)) { cancelarDitado(); return; }
        if (RX_FINALIZAR.test(t)) {
          const resto = texto.replace(/[,.\s]*(por favor[,\s]*)?(finaliz|encerr|termin|conclu)\w*\s+(o\s+)?(registro|transcri\w*|ditado)[\s\S]*$/i, '').trim();
          if (resto) acrescentarDitado(resto);
          DT.encerradoPorVoz = true; finalizarDitado(); return;
        }
        if (texto) acrescentarDitado(texto);
        if (DT.ativo) estadoDitado(DT.pausado ? 'Pausado' : 'Ouvindo…');
      });
    }
  }
  function cancelarDitado() {
    DT.ativo = false; DT.cancelado = true;
    $('#modal-ditado').classList.add('oculto'); $('#modal-ditado').classList.remove('gravando');
    fecharMic(); atualizarFab(); voltarAoFlutuante();
  }
  // Se a conversa flutuante estava ligada, ela continua depois do registro
  function voltarAoFlutuante() {
    if (FLUT.ligado && !RT.ativo) setTimeout(() => { if (FLUT.ligado && !RT.ativo && !DT.ativo) { RT.reconectando = true; iniciarTempoReal({ flutuante: true }); } }, 500);
    else retomarAtivacao();
  }
  async function finalizarDitado() {
    if (!DT.ativo) return;
    DT.ativo = false;
    $('#modal-ditado').classList.remove('gravando');
    estadoDitado('Concluindo…');
    await DT.fila;
    const corpo = $('#ditado-texto').value.trim();
    if (!corpo) { cancelarDitado(); await falar('Não ouvi nada para registrar.').catch(() => {}); return; }
    const item = novaTranscricao(corpo);
    estadoDitado('Salvo no seu CyberBot');
    $('#ditado-acoes').classList.add('oculto'); $('#ditado-pergunta').classList.remove('oculto');
    // On/Ona pergunta se o assunto é relevante para a base de conhecimento
    const pergunta = `${NOME ? NOME + ', ' : ''}essa transcrição é um assunto relevante para eu salvar no banco de dados para futuras pesquisas?`;
    const resposta = await new Promise(async ok => {
      DT.responder = ok;
      await falar(pergunta).catch(() => {});
      for (let i = 0; i < 2 && DT.responder === ok; i++) {
        try {
          const tr = await gravarTrecho({ silencio: 900, espera: 9000, max: 7000, parar: () => DT.responder !== ok });
          if (DT.responder !== ok) return;
          const t = semAcento(await transcreverAudio(tr.audio));
          if (/\b(sim|pode|salva|claro|isso|com certeza|positivo|quero)\b/.test(t)) return ok('sim');
          if (/\b(nao|negativo|deixa|so comigo|nem)\b/.test(t)) return ok('nao');
        } catch { break; }
      }
      fecharMic();
      // Sem resposta por voz: espera o toque nos botões por até 1 minuto (depois fica guardada só no aparelho)
      setTimeout(() => { if (DT.responder === ok) ok('nao'); }, 60_000);
    });
    DT.responder = null; fecharMic();
    if (resposta === 'sim') {
      await compartilharComEquipe(item, true);
      falar('Pronto! Salvei e a transcrição já fica disponível para toda a equipe.').catch(() => {});
    } else if (resposta === 'nao') {
      falar('Tudo bem, a transcrição ficou salva só no seu CyberBot.').catch(() => {});
    }
    $('#modal-ditado').classList.add('oculto');
    atualizarFab(); desenharTranscricoes();
    setTimeout(voltarAoFlutuante, 2500);
  }
  $('#ditado-finalizar').addEventListener('click', finalizarDitado);
  $('#ditado-cancelar').addEventListener('click', cancelarDitado);
  $('#ditado-pausar').addEventListener('click', () => {
    DT.pausado = !DT.pausado;
    $('#ditado-pausar').textContent = DT.pausado ? '▶ Continuar' : '⏸ Pausar';
    $('#modal-ditado').classList.toggle('gravando', !DT.pausado);
    estadoDitado(DT.pausado ? 'Pausado' : 'Ouvindo…');
  });
  $('#ditado-sim').addEventListener('click', () => DT.responder?.('sim'));
  $('#ditado-nao').addEventListener('click', () => DT.responder?.('nao'));
  $('#btn-novo-registro').addEventListener('click', () => { $('#modal-sobre').classList.add('oculto'); abrirDitado(); });

  // ---------- transcrições salvas ----------
  const chaveMinhas = () => 'cta_trans_' + (meuUsuario || 'eu');
  const lerLista = k => { try { return JSON.parse(guardar.ler(k) || '[]'); } catch { return []; } };
  const gravarLista = (k, l) => guardar.salvar(k, JSON.stringify(l));
  const dataBR = d => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  function novaTranscricao(corpo) {
    const agora = new Date();
    const nomeCompleto = usuarioAtual?.nome || NOME || meuUsuario;
    const texto = `CTA CYBERBOT — TRANSCRIÇÃO DE CAMPO\nTécnico: ${nomeCompleto}${meuUsuario ? ` (${meuUsuario})` : ''}\nData: ${dataBR(agora)}\n${'-'.repeat(40)}\n\n${corpo}\n`;
    const item = { id: 'L' + agora.getTime(), titulo: `Transcrição de ${dataBR(agora)} — ${nomeCompleto}`, texto, criado_em: agora.toISOString(), usuario: meuUsuario, compartilhada: false };
    const l = lerLista(chaveMinhas()); l.unshift(item); gravarLista(chaveMinhas(), l.slice(0, 300));
    desenharTranscricoes();
    return item;
  }
  async function compartilharComEquipe(item, silencioso) {
    const l = lerLista(chaveMinhas()); const x = l.find(i => i.id === item.id) || item;
    x.pendente = true; gravarLista(chaveMinhas(), l);
    try {
      const r = await api('/api/transcricoes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ titulo: x.titulo, texto: x.texto }) });
      Object.assign(x, { compartilhada: true, pendente: false, servidorId: r.id });
      gravarLista(chaveMinhas(), l);
      return true;
    } catch (e) {
      if (!silencioso) throw e;
      return false; // fica pendente e é reenviada na próxima sincronização
    } finally { desenharTranscricoes(); }
  }
  // Sincronização em segundo plano, sem avisos: envia as pendentes e baixa as novas da equipe
  let sincronizando = false;
  async function sincronizarTranscricoes() {
    if (sincronizando || !token || !meuUsuario) return;
    sincronizando = true;
    try {
      for (const x of lerLista(chaveMinhas()).filter(i => i.pendente)) await compartilharComEquipe(x, true);
      const desde = guardar.ler('cta_trans_desde') || '';
      const r = await api('/api/transcricoes' + (desde ? '?desde=' + encodeURIComponent(desde) : ''));
      const novas = r.transcricoes || [];
      if (novas.length) {
        const equipe = lerLista('cta_trans_equipe');
        const ids = new Set(equipe.map(i => i.id));
        novas.forEach(n => { if (!ids.has(n.id)) equipe.unshift({ id: n.id, titulo: n.titulo, texto: n.texto, criado_em: n.criado_em, usuario: n.usuario }); });
        equipe.sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
        gravarLista('cta_trans_equipe', equipe.slice(0, 500));
        guardar.salvar('cta_trans_desde', novas[novas.length - 1].criado_em);
        desenharTranscricoes();
      }
    } catch {} finally { sincronizando = false; }
  }
  setInterval(sincronizarTranscricoes, 10 * 60_000);

  function itemTr(x, minha) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tr-item';
    const previa = x.texto.split(/-{10,}\n+/)[1] || x.texto;
    b.innerHTML = `<b>${esc(x.titulo)}</b><span>${esc(previa.slice(0, 110))}</span>
      <small>${minha ? (x.compartilhada ? '☁️ compartilhada com a equipe' : x.pendente ? '⏳ enviando para a equipe…' : '🔒 só no meu CyberBot') : '👤 ' + esc(x.usuario || '')} · ${dataBR(x.criado_em)}</small>`;
    b.addEventListener('click', () => verTranscricao(x, minha));
    return b;
  }
  function desenharTranscricoes() {
    const minhas = lerLista(chaveMinhas());
    const meusIds = new Set(minhas.map(i => i.servidorId).filter(Boolean));
    const equipe = lerLista('cta_trans_equipe').filter(i => !meusIds.has(i.id));
    $('#tr-minhas').replaceChildren(...(minhas.length ? minhas.map(x => itemTr(x, true)) : [Object.assign(document.createElement('div'), { className: 'tr-vazio', textContent: 'Nenhuma transcrição ainda.' })]));
    $('#tr-equipe').replaceChildren(...(equipe.length ? equipe.map(x => itemTr(x, false)) : [Object.assign(document.createElement('div'), { className: 'tr-vazio', textContent: 'Nenhuma transcrição compartilhada ainda.' })]));
  }
  let trAberta = null;
  function verTranscricao(x, minha) {
    trAberta = { x, minha };
    $('#tr-titulo').textContent = x.titulo; $('#tr-texto').textContent = x.texto; $('#tr-msg').textContent = '';
    $('#tr-equipe-btn').classList.toggle('oculto', !minha || x.compartilhada);
    $('#tr-apagar').classList.toggle('oculto', !minha);
    $('#modal-tr').classList.remove('oculto');
  }
  const nomeArquivoTr = x => 'Transcricao_' + new Date(x.criado_em).toISOString().slice(0, 16).replace(/[:T]/g, '-') + '_' + String(x.usuario || meuUsuario || '').replace(/\W+/g, '') + '.txt';
  async function salvarArquivoTr(x, compartilhar) {
    const nome = nomeArquivoTr(x);
    const fs = cap?.Plugins?.Filesystem, sh = cap?.Plugins?.Share;
    if (NATIVO && fs) {
      if (!compartilhar) {
        try { await fs.writeFile({ path: 'CTA/' + nome, data: x.texto, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true }); return `Salvo em Documentos/CTA/${nome}`; }
        catch (e) { console.warn('Documentos indisponível, usando compartilhar:', e.message); }
      }
      const r = await fs.writeFile({ path: nome, data: x.texto, directory: 'CACHE', encoding: 'utf8' });
      if (sh) { await sh.share({ title: x.titulo, files: [r.uri], dialogTitle: 'Compartilhar transcrição' }); return ''; }
    }
    const arquivo = new File([x.texto], nome, { type: 'text/plain' });
    if (compartilhar && navigator.canShare?.({ files: [arquivo] })) { await navigator.share({ title: x.titulo, files: [arquivo] }); return ''; }
    if (compartilhar && navigator.share) { await navigator.share({ title: x.titulo, text: x.texto }); return ''; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(arquivo); a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    return compartilhar ? 'Arquivo salvo: anexe-o onde quiser compartilhar.' : `Arquivo salvo: ${nome}`;
  }
  $('#tr-salvar').addEventListener('click', async () => { try { $('#tr-msg').textContent = await salvarArquivoTr(trAberta.x, false); } catch (e) { $('#tr-msg').textContent = e.message; } });
  $('#tr-compartilhar').addEventListener('click', async () => { try { $('#tr-msg').textContent = await salvarArquivoTr(trAberta.x, true); } catch (e) { if (e.name !== 'AbortError') $('#tr-msg').textContent = e.message; } });
  $('#tr-equipe-btn').addEventListener('click', async () => {
    $('#tr-msg').textContent = 'Enviando…';
    try { await compartilharComEquipe(trAberta.x, false); $('#tr-msg').textContent = 'Compartilhada com toda a equipe.'; $('#tr-equipe-btn').classList.add('oculto'); }
    catch (e) { $('#tr-msg').textContent = 'Não foi possível enviar agora: ' + e.message; }
  });
  $('#tr-apagar').addEventListener('click', () => {
    if (!confirmarApagar()) return;
    gravarLista(chaveMinhas(), lerLista(chaveMinhas()).filter(i => i.id !== trAberta.x.id));
    $('#modal-tr').classList.add('oculto'); desenharTranscricoes();
  });
  function confirmarApagar() { try { return window.confirm('Apagar esta transcrição do seu CyberBot?'); } catch { return true; } }

  // Abas da configuração
  function abaCfg(aba) {
    document.querySelectorAll('#modal-sobre .cfg-aba').forEach(b => b.classList.toggle('ativa', b.dataset.cfg === aba));
    ['conta', 'assist', 'atual', 'backup', 'trans'].forEach(n => $('#cfg-' + n).classList.toggle('oculto', n !== aba));
    if (aba === 'trans') { desenharTranscricoes(); sincronizarTranscricoes(); }
  }
  document.querySelectorAll('#modal-sobre .cfg-aba').forEach(b => b.addEventListener('click', () => abaCfg(b.dataset.cfg)));

  function iniciarAssistente() {
    AS.ok = !souCliente && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder); // perfil Cliente: sem CyberBot
    document.body.dataset.logado = 'sim';
    atualizarFab(); retomarAtivacao();
    setTimeout(sincronizarTranscricoes, 4000);
  }

  // =====================================================================
  // V.76 — janela de confirmação, layout dos cartões, CTA Team, backup no aparelho, tela cheia
  // =====================================================================
  const HUB = { ok: true, abas: { geral: true, impl: true } };

  // ---------- janela de confirmação / senha (igual em Windows, Android e navegador) ----------
  let dlgFila = Promise.resolve();
  function dialogo(op) {
    const prox = dlgFila.then(() => new Promise(ok => {
      const m = $('#modal-dlg'), campo = $('#dlg-senha'), msg = $('#dlg-msg');
      $('#dlg-titulo').innerHTML = op.titulo || '';
      $('#dlg-texto').innerHTML = op.texto || '';
      $('#dlg-extra').innerHTML = op.extra || '';
      m.querySelector('.dlg-caixa').classList.toggle('cta-ui', !!op.ctaUi); // novo layout só nas janelas que pedirem
      campo.value = ''; campo.classList.toggle('oculto', !op.senha); msg.textContent = '';
      const box = $('#dlg-botoes'); box.innerHTML = '';
      const fechar = v => { m.classList.add('oculto'); document.removeEventListener('keydown', tecla); ok(v); };
      const tecla = ev => { if (ev.key === 'Escape') fechar('nao'); if (ev.key === 'Enter' && op.senha && document.activeElement === campo) box.querySelector('[data-v="sim"]')?.click(); };
      for (const [v, rot, cls] of op.botoes || [['ok', 'OK', 'primario']]) {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.v = v; b.textContent = rot;
        b.className = cls === 'primario' ? 'btn-primario' : cls === 'perigo' ? 'btn-primario perigo' : 'btn-sec';
        b.addEventListener('click', async () => {
          if (v === 'sim' && op.aoConfirmar) {
            if (op.senha && !campo.value) { msg.textContent = 'Digite a senha.'; campo.focus(); return; }
            box.querySelectorAll('button').forEach(x => { x.disabled = true; });
            try { await op.aoConfirmar(campo.value); fechar('sim'); }
            catch (e) { msg.textContent = e.message; campo.value = ''; box.querySelectorAll('button').forEach(x => { x.disabled = false; }); if (op.senha) campo.focus(); }
            return;
          }
          fechar(v);
        });
        box.appendChild(b);
      }
      document.addEventListener('keydown', tecla);
      m.classList.remove('oculto');
      setTimeout(() => (op.senha ? campo : box.lastElementChild)?.focus(), 60);
      if (op.aoAbrir) op.aoAbrir();
    }));
    dlgFila = prox.catch(() => {});
    return prox;
  }

  // ---------- layout dos cartões: o cantinho de cada cartão liga a edição; arrastar reorganiza ----------
  const LAYOUT = { editando: false };
  const chaveOrdem = () => 'cta_ordem_cartoes:' + (meuUsuario || '').toLowerCase();
  function aplicarOrdemCartoes(grade) {
    let ordem = []; try { ordem = JSON.parse(guardar.ler(chaveOrdem()) || '[]'); } catch {}
    if (!ordem.length) return;
    const cards = [...grade.querySelectorAll('.card-hub[data-chave]')];
    const pos = k => { const i = ordem.indexOf(k); return i < 0 ? 1000 + cards.findIndex(c => c.dataset.chave === k) : i; };
    const novo = grade.querySelector('.card-novo');
    cards.sort((a, b) => pos(a.dataset.chave) - pos(b.dataset.chave)).forEach(c => grade.insertBefore(c, novo || null));
  }
  function salvarOrdem() {
    guardar.salvar(chaveOrdem(), JSON.stringify([...$('#hub-grade').querySelectorAll('.card-hub[data-chave]')].map(c => c.dataset.chave)));
  }
  function alternarLayout(ligar = !LAYOUT.editando) {
    LAYOUT.editando = ligar;
    $('#hub-grade').classList.toggle('editando', ligar);
    $('#hub-layout-barra').classList.toggle('oculto', !ligar);
    if (!ligar) salvarOrdem();
  }
  $('#hub-layout-ok').addEventListener('click', () => alternarLayout(false));
  $('#hub-layout-padrao').addEventListener('click', () => { guardar.salvar(chaveOrdem(), null); desenharHub(); alternarLayout(true); });
  (() => {
    const grade = $('#hub-grade');
    let arr = null;
    grade.addEventListener('pointerdown', ev => {
      if (!LAYOUT.editando || ev.button > 0 || ev.target.closest('.card-canto')) return;
      const card = ev.target.closest('.card-hub[data-chave]'); if (!card) return;
      ev.preventDefault();
      arr = { card, x0: ev.clientX, y0: ev.clientY, id: ev.pointerId };
      card.classList.add('arrastando-card'); grade.setPointerCapture(ev.pointerId);
    });
    grade.addEventListener('pointermove', ev => {
      if (!arr || ev.pointerId !== arr.id) return;
      arr.card.style.transform = `translate(${ev.clientX - arr.x0}px, ${ev.clientY - arr.y0}px) scale(1.04)`;
      arr.card.style.pointerEvents = 'none';
      const alvo = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.card-hub[data-chave]');
      arr.card.style.pointerEvents = '';
      if (!alvo || alvo === arr.card) return;
      const r = alvo.getBoundingClientRect();
      const antes = ev.clientX < r.left + r.width / 2;
      const ref = antes ? alvo : alvo.nextElementSibling;
      if (ref !== arr.card && ref !== arr.card.nextElementSibling || (antes && alvo !== arr.card.nextElementSibling)) {
        const a0 = arr.card.getBoundingClientRect();
        grade.insertBefore(arr.card, ref);
        const a1 = arr.card.getBoundingClientRect();
        arr.x0 += a1.left - a0.left; arr.y0 += a1.top - a0.top;
        arr.card.style.transform = `translate(${ev.clientX - arr.x0}px, ${ev.clientY - arr.y0}px) scale(1.04)`;
      }
    });
    const soltar = ev => {
      if (!arr || (ev && ev.pointerId !== arr.id)) return;
      arr.card.classList.remove('arrastando-card'); arr.card.style.transform = '';
      arr = null; salvarOrdem();
    };
    grade.addEventListener('pointerup', soltar);
    grade.addEventListener('pointercancel', soltar);
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && LAYOUT.editando) alternarLayout(false); });
  })();

  // ---------- CTA TEAM ----------
  const TM = { dados: null, aba: null, nivel: null, sub: {} };
  // abas na ordem da hierarquia (maior → menor); cada uma lista quem está naquele nível, com toda a equipe abaixo
  // Team: Dashboard · Estrutura Operacional (Diretoria, Gerência, Coordenação, Supervisão) · Reuniões · Chamados
  const NIVEIS_TM = [['diretoria', '🏛️', 'Diretoria', 'diretor'], ['gerencia', '🏢', 'Gerência', 'gerente'], ['coordenacao', '🧭', 'Coordenação', 'coordenador'], ['supervisao', '🧑‍🔧', 'Supervisão', 'supervisor']];
  const SUBS = { diretoria: [['diretores', '🏛️ Diretores']], gerencia: [['gerentes', '🏢 Gerentes']], coordenacao: [['coordenadores', '🧭 Coordenadores']], supervisao: [['supervisores', '🧑‍🔧 Supervisores'], ['contratos', '📄 Contratos'], ['equipe', '👷 Equipe']] };
  async function abrirTeam() {
    $('#hub-msg').textContent = '';
    $('#tela-team').classList.remove('oculto');
    $('#tm-conteudo').innerHTML = '<div class="vazio">Carregando…</div>';
    await carregarTeam();
  }
  async function carregarTeam() {
    try {
      const semMz = MZ_ALERTA.sem && MZ_ALERTA.sem === meuUsuario; // sem a Matriz liberada: não pede (o servidor negaria)
      const [dt, av, mz] = await Promise.all([api('/api/team'), api('/api/avisos').catch(() => null), semMz ? null : api('/api/matriz').catch(() => null)]);
      TM.dados = dt; TM.av = av || { itens: [], pessoas: [], podeCriar: false }; TM.mz = mz || { tarefas: [] };
      $('#tm-msg').textContent = ''; desenharTeam();
    }
    catch (e) { $('#tm-conteudo').innerHTML = ''; $('#tm-msg').textContent = e.message; }
  }
  const tmK = s => String(s || '').toLowerCase();
  const tmPessoa = login => (TM.dados.pessoas || []).find(p => tmK(p.usuario) === tmK(login));
  // supervisores do contrato (principal + demais), sem repetir a mesma pessoa; "A e B" / "A, B e C"
  const tmDonos = c => { const v = []; for (const x of [c.supervisor, ...(Array.isArray(c.supervisores) ? c.supervisores : [])]) if (x && !v.some(y => tmK(y) === tmK(x))) v.push(x); return v; };
  const juntarNomes = l => l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];
  const tmNome = login => { const p = tmPessoa(login); return p ? (p.nome || p.usuario) : (login || '—'); };
  const tmFilhos = (login, nivel) => (TM.dados.pessoas || []).filter(p => tmK(p.superior) === tmK(login) && (!nivel || p.nivel === nivel));
  const tmAdmin = () => TM.dados.eu.nivel === 'admin';
  const tmContratosDe = sup => (TM.dados.contratos || []).filter(c => tmK(c.supervisor) === tmK(sup));
  const tmNivel = n => ((TM.dados && TM.dados.niveis) || {})[n] || niveisMod[n] || n;
  const tmCampo = n => (TM.dados.campo || ['tecnico']).includes(n);
  // ---------- 🪪 Crachás (CTA Team) ----------
  // Os crachás LEEM os cadastros (nome, nível, celular, login, foto): para mudar um crachá, edite o usuário.
  const CR = { sel: new Set(), ativo: null, busca: '', modo: 'cadastro', copias: 1,
    av: null, avs: [], avI: 0 };
  // crachás avulsos: até 10 diferentes, cada um com suas cópias (só na tela, nada é salvo)
  const crNovoAv = (nivel = 'tecnico') => ({ nome: '', sobrenome: '', setor: '', cel: '', id: '', foto: '', nivel, copias: 1 });
  // modelos do avulso por nível da hierarquia (as cores seguem o nível)
  const CR_NIVEIS_AV = ['diretor', 'gerente', 'coordenador', 'supervisor', 'gestor', 'gestor-tst', 'lider', 'tecnico', 'mecanico-especialista', 'mecanico', 'meio-oficial', 'assistente', 'auxiliar', 'auxiliar-administrativo', 'cliente'];
  CR.avs = [crNovoAv()]; CR.av = CR.avs[0]; // cartão de identificação avulso: só na tela, nada é salvo
  const crTotalAv = () => CR.avs.reduce((t, a) => t + (a.copias || 0), 0);
  const crDadosAvulso = (a = CR.av) => { const dig = celularDigitos(a.cel); return { nome: a.nome || 'Nome', sobrenome: a.sobrenome, setor: a.setor || tmNivel(a.nivel || 'tecnico'), tel: a.cel.trim(), cel: dig.length >= 10 ? dig : '', id: a.id.trim(), tema: crTemaDe(a.nivel || 'tecnico') }; };
  const crPartes = nome => { const p = String(nome || '').trim().split(/\s+/); return p.length < 2 ? [p[0] || '', ''] : [p[0], p.slice(1).join(' ')]; };
  const crId = p => 'ID: ' + String(p.usuario || '').toUpperCase();
  const crLinkWa = cel => { let d = String(cel || '').replace(/\D/g, ''); if (d.length === 10 || d.length === 11) d = '55' + d; return d.length >= 12 && d.length <= 15 ? 'https://wa.me/' + d : ''; };
  const crQrCache = new Map();
  function crQr(link, fundo = '#FFFFFF', cor = '#132744') { // QR dourado/azul igual ao modelo, como imagem (sai certo no PNG e no PDF)
    const ch = link + '|' + fundo + '|' + cor; if (!link) return ''; if (crQrCache.has(ch)) return crQrCache.get(ch);
    const m = CTAQR.matriz(link), n = m.length, q = 2, lado = 540, c = document.createElement('canvas'); c.width = c.height = lado;
    const x = c.getContext('2d'), cel = lado / (n + q * 2), r = lado * 0.06;
    x.fillStyle = fundo; x.beginPath(); x.moveTo(r, 0); x.arcTo(lado, 0, lado, lado, r); x.arcTo(lado, lado, 0, lado, r); x.arcTo(0, lado, 0, 0, r); x.arcTo(0, 0, lado, 0, r); x.fill();
    x.fillStyle = cor;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (m[i][j]) x.fillRect(Math.floor((j + q) * cel), Math.floor((i + q) * cel), Math.ceil(cel), Math.ceil(cel));
    const url = c.toDataURL('image/png'); crQrCache.set(ch, url); return url;
  }
  let crFontes = false;
  function crCarregarFontes() {
    if (crFontes) return; crFontes = true;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Montserrat:wght@500;600;700;800&display=swap'; document.head.appendChild(l);
  }
  const crMedidor = document.createElement('canvas').getContext('2d');
  function crTam(texto, base, maxW, peso, familia, maiusc, esp = 0) {
    const t = maiusc ? String(texto).toUpperCase() : String(texto);
    crMedidor.font = `${peso} ${base}px ${familia}`;
    const w = crMedidor.measureText(t).width + esp * t.length;
    return w > maxW ? Math.max(12, Math.floor(base * maxW / w)) : base;
  }
  // Cores do crachá por nível (paleta Arpol: 1 azul-marinho, 2 azul-petróleo, 3 amarelo-dourado, 5 branco)
  // A = nome · B = fundo · C = faixa · D = texto da faixa
  const CR_P = { 1: '#2B347B', 2: '#FBCB03', 3: '#FBA82F', 4: '#F48A0D', 5: '#FFFFFF' }; // paleta Arpol
  // tema: a nome, b fundo, c faixa, d texto da faixa (números da paleta); os detalhes acompanham o fundo
  const crTema = (a, b, c, d) => {
    const escuro = b === 1, fundo = { 1: ['#3a4594', '#2B347B', '#1d2458'], 2: ['#ffd93a', '#FBCB03', '#d9ae00'], 3: ['#fdbb55', '#FBA82F', '#e08d14'] }[b] || ['#fff', CR_P[b], CR_P[b]];
    const ac = escuro ? CR_P[2] : CR_P[1];
    return { nome: CR_P[a], sobrenome: CR_P[a], fundo: `radial-gradient(ellipse 70% 80% at 42% 48%, ${fundo[0]} 0%, ${fundo[1]} 50%, ${fundo[2]} 100%)`, faixa: CR_P[c], setor: CR_P[d],
      destaque: ac, cab: escuro ? 'rgba(80,92,170,.45)' : 'rgba(255,255,255,.25)',
      // círculos (anel da foto e ícone do telefone) seguem a cor da faixa
      anel: { 1: `radial-gradient(circle at 35% 30%, #4a54a0, ${CR_P[1]} 55%, #1a2050 100%)`, 2: `radial-gradient(circle at 35% 30%, #ffe066, ${CR_P[2]} 45%, #d4a900 100%)`,
        3: `radial-gradient(circle at 35% 30%, #fdc778, ${CR_P[3]} 50%, #e08d14 100%)`, 4: `radial-gradient(circle at 35% 30%, #f9a94a, ${CR_P[4]} 50%, #c96f05 100%)`, 5: 'radial-gradient(circle at 35% 30%, #ffffff, #f4f5f8 55%, #d9dce6 100%)' }[c],
      tel: ac, telIc: CR_P[c], telIcCor: CR_P[d], id: ac, qrFundo: CR_P[5], qrCor: CR_P[1],
      // impressão: cores lisas (sem o degradê que, impresso, vira sombra)
      fundoLiso: fundo[1], anelLiso: CR_P[c] };
  };
  const CR_TEMAS = {
    padrao: null, // modelo original (só para níveis sem modelo próprio)
    gestao: crTema(1, 3, 1, 5),     // Diretor, Gerente, Coordenador, Gestor e Gestor TST
    supervisor: crTema(1, 2, 1, 5), // Supervisor e CTA Administrador
    campo: crTema(5, 1, 2, 1),      // Mecânico de Ref., Mec. Especialista, 1/2 Oficial de Ref., Assistente, Auxiliar
    lider: crTema(5, 1, 5, 1),      // Líder e Técnico
    cliente: crTema(1, 5, 2, 1),    // Cliente: nome azul-marinho, fundo branco, faixa amarela, texto da faixa azul-marinho
  };
  const CR_TEMA_NIVEL = { gestor: 'gestao', 'gestor-tst': 'gestao', 'auxiliar-administrativo': 'campo', tecnico: 'lider' };   // mesmo cartão de: Coordenador, Coordenador, Auxiliar, Líder
  const crTemaDe = nivel => CR_TEMA_NIVEL[nivel] || (nivel === 'cliente' ? 'cliente' : ['diretor', 'gerente', 'coordenador'].includes(nivel) ? 'gestao' : (nivel === 'supervisor' || nivel === 'admin') ? 'supervisor' : nivel === 'lider' ? 'lider' : (TM.dados && (TM.dados.campo || []).includes(nivel)) || ['tecnico', 'mecanico', 'mecanico-especialista', 'meio-oficial', 'assistente', 'auxiliar'].includes(nivel) ? 'campo' : 'padrao');
  function htmlCracha(p, foto) {
    const [nome, sobrenome] = crPartes(p.nome || p.usuario);
    return htmlCrachaDados({ nome, sobrenome, setor: tmNivel(p.nivel), tel: formatarCel(p.celular), cel: p.celular, id: crId(p), tema: crTemaDe(p.nivel) }, foto);
  }
  function htmlCrachaDados(d, foto) {
    const { nome = '', sobrenome = '', setor = '', tel = '' } = d, t = CR_TEMAS[d.tema] || null, qr = crQr(crLinkWa(d.cel), t ? t.qrFundo : undefined, t ? t.qrCor : undefined);
    const st = (k, prop) => t ? ` style="${prop}:${t[k]}"` : '';
    const fN = crTam(nome, 70, 540, 400, "'DM Serif Display', Georgia, serif"), fS = crTam(sobrenome, 50, 540, 500, 'Montserrat, sans-serif'),
      fD = crTam(setor, 31, 520, 800, 'Montserrat, sans-serif', true, .5), fT = crTam(tel, 38, 320, 600, 'Montserrat, sans-serif');
    return `<div class="cr-card" data-liso="${t ? t.fundoLiso : '#1d3961'}" data-anel-liso="${t ? t.anelLiso : '#f3c316'}"${t ? ` style="background:${t.fundo}"` : ''}>
      <div class="cr-top"${st('destaque', 'background')}></div>
      <svg class="cr-cab" viewBox="0 0 1012 150"><defs><linearGradient id="crh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t ? t.cab : '#2a4b7e'}" stop-opacity="${t ? 1 : .55}"/><stop offset="1" stop-color="#1d3961" stop-opacity="0"/></linearGradient></defs>
        <path d="M0,9 H1012 V76 H650 C612,76 604,84 584,104 C565,123 556,130 524,130 H488 C456,130 447,123 428,104 C408,84 400,76 362,76 H0 Z" fill="url(#crh)"/>
        <path d="M0,76 H362 C400,76 408,84 428,104 C447,123 456,130 488,130 H524 C556,130 565,123 584,104 C604,84 612,76 650,76 H1012" fill="none" stroke="${t ? t.destaque : '#f3c316'}" stroke-width="4"/></svg>
      <img class="cr-logo" src="assets/cracha-logo.png" alt="">
      <div class="cr-faixa"${st('faixa', 'background')}></div>
      <div class="cr-anel"${st('anel', 'background')}><div class="cr-anel-in">${foto ? `<img class="cr-foto" src="${foto}" alt="">` : `<div class="cr-sem-foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>Sem foto</div>`}</div></div>
      <div class="cr-nome" style="font-size:${fN}px${t ? `;color:${t.nome};text-shadow:none` : ''}">${esc(nome)}</div>
      <div class="cr-sobrenome" style="font-size:${fS}px${t ? `;color:${t.sobrenome}` : ''}">${esc(sobrenome)}</div>
      <div class="cr-setor" style="font-size:${fD}px${t ? `;color:${t.setor}` : ''}">${esc(setor)}</div>
      ${tel ? `<div class="cr-tel-ic"${st('telIc', 'background')}><svg viewBox="0 0 24 24"><path style="fill:${t ? t.telIcCor : '#1a2d4f'};stroke:none" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/></svg></div><div class="cr-tel" style="font-size:${fT}px${t ? `;color:${t.tel}` : ''}">${esc(tel)}</div>` : ''}
      ${qr ? `<img class="cr-qr" src="${qr}" alt="">` : ''}
      <div class="cr-id"${st('id', 'color')}>${esc(d.id || '')}</div>
      <div class="cr-linha"${st('destaque', 'background')}></div><div class="cr-sombra"></div>
    </div>`;
  }
  // lista completa de usuários (vem do servidor ao abrir a aba Crachás)
  const crPessoas = () => (CR.pessoas || TM.dados.pessoas || []).slice().sort((a, b) => String(a.nome || a.usuario).localeCompare(String(b.nome || b.usuario), 'pt-BR'));
  async function desenharCrachas(box) {
    crCarregarFontes();
    await Promise.all([carregarIndiceFotos(), api('/api/team/crachas').then(r => { CR.pessoas = r.pessoas; }).catch(() => {})]);
    const todos = crPessoas();
    if (!CR.ativo || !todos.some(p => tmK(p.usuario) === tmK(CR.ativo))) CR.ativo = (todos[0] || {}).usuario || null;
    for (const u of [...CR.sel]) if (!todos.some(p => tmK(p.usuario) === u)) CR.sel.delete(u);
    box.innerHTML = `<div class="cr-tela">
      <aside class="cr-lado">
        <div class="cr-modos"><button type="button" class="${CR.modo === 'cadastro' ? 'ativo' : ''}" data-cr-modo="cadastro">👥 Cadastrados</button><button type="button" class="${CR.modo === 'avulso' ? 'ativo' : ''}" data-cr-modo="avulso">➕ Cartão de identificação avulso</button></div>
        ${CR.modo === 'avulso' ? `<div class="cr-avulso">
          <div class="cr-av-lista">${CR.avs.map((a, i) => `<button type="button" data-av-i="${i}" class="${i === CR.avI ? 'ativo' : ''}" title="Editar este cartão de identificação">${i + 1}. ${esc((a.nome || 'Sem nome').slice(0, 14))}${a.copias > 1 ? ` ×${a.copias}` : ''}</button>`).join('')}${CR.avs.length < 10 ? '<button type="button" data-crav-novo class="novo">➕ Novo cartão de identificação</button>' : ''}</div>
          <div class="cr-av-total">Cartão de identificação ${CR.avI + 1} de ${CR.avs.length} · ${crTotalAv()} para imprimir${crTotalAv() > 10 ? ` (${Math.ceil(crTotalAv() / 10)} folhas)` : ''}${CR.avs.length > 1 ? ' · <button type="button" class="link-mini" id="cr-av-remover">🗑️ Remover este</button>' : ''}</div>
          <label class="cr-av-foto" title="Carregar foto"><input type="file" id="cr-av-arq" accept="image/*" hidden>${CR.av.foto ? `<img src="${CR.av.foto}" alt="">` : '<span>📷<br>Carregar foto</span>'}</label>
          ${CR.av.foto ? '<button type="button" class="btn-mini" id="cr-av-tirar">Remover foto</button>' : ''}
          <div class="cr-av-grade">
            <label>Nome <input data-av="nome" maxlength="30" value="${esc(CR.av.nome)}" placeholder="Ex.: Mariana"></label>
            <label>Sobrenome <input data-av="sobrenome" maxlength="40" value="${esc(CR.av.sobrenome)}" placeholder="Ex.: Costa Almeida"></label>
          </div>
          <label>Setor / Cargo <input data-av="setor" maxlength="40" value="${esc(CR.av.setor)}" placeholder="Ex.: Visitante, Comercial…"></label>
          <div class="cr-av-grade">
            <label>Telefone (WhatsApp) <input data-av="cel" maxlength="16" inputmode="tel" value="${esc(CR.av.cel)}" placeholder="(11) 98765-4321"></label>
            <label>ID <input data-av="id" maxlength="30" value="${esc(CR.av.id)}" placeholder="ID: BR-SP-104"></label>
          </div>
          <label>Modelo (nível da hierarquia) <select data-av="nivel">${CR_NIVEIS_AV.map(v => `<option value="${v}" ${CR.av.nivel === v ? 'selected' : ''}>${esc(tmNivel(v))}</option>`).join('')}</select></label>
          <label>Cópias deste cartão de identificação <input type="number" id="cr-copias" min="0" max="10" value="${CR.av.copias}"></label>
          <div class="cr-nota">🗒️ O cartão de identificação avulso <b>não é salvo</b> e não cria usuário. Os dados e a foto ficam só nesta tela e somem ao fechar o CTA.</div>
          <button type="button" class="btn-mini" id="cr-av-limpar">Limpar tudo</button>
        </div>` : `
        <div class="cr-lado-cab"><b>Colaboradores</b><span>${todos.length} cadastro(s)</span></div>
        <input type="search" id="cr-busca" placeholder="🔎 Pesquisar nome, login ou nível…" value="${esc(CR.busca)}">
        <div class="cr-sel-acoes"><button type="button" class="btn-mini" id="cr-todos">Marcar todos</button><button type="button" class="btn-mini" id="cr-nenhum">Limpar</button><span id="cr-nsel"></span></div>
        <div id="cr-lista" class="cr-lista"></div>
        <div class="cr-nota">ℹ️ Os dados do cartão de identificação vêm do <b>cadastro do usuário</b> (nome, nível, celular, login e foto). Para alterar um cartão de identificação, edite o usuário em <b>Cadastros</b>.</div>`}
      </aside>
      <section class="cr-palco">
        <div class="cr-palco-cab"><span id="cr-quem"></span>
          <div class="cr-botoes"><button type="button" class="btn-mini" id="cr-png">⬇️ Baixar PNG</button><button type="button" class="btn-primario" id="cr-pdf">🖨️ ${CR.modo === 'avulso' ? `Imprimir todos (${crTotalAv()})` : 'Imprimir selecionados (A4)'}</button></div></div>
        <div class="cr-escala" id="cr-escala"><div class="cr-escala-in" id="cr-previa"></div></div>
        <div class="cr-dica">${CR.modo === 'avulso' ? 'Até 10 cartões de identificação avulsos diferentes, cada um com suas cópias. Folha A4 com até 10 cartões de identificação (85,6 × 54 mm) e linhas de corte.' : 'Folha A4 com até 10 cartões de identificação (85,6 × 54 mm) e linhas de corte. Marque os colaboradores na lista para imprimir em lote.'}</div>
      </section>
    </div>`;
    box.querySelectorAll('[data-cr-modo]').forEach(b => b.addEventListener('click', () => { if (CR.modo !== b.dataset.crModo) { CR.modo = b.dataset.crModo; desenharCrachas(box); } }));
    const ajustarAv = () => { const e = $('#cr-escala'); if (!e) return; const s = Math.min(1, (e.clientWidth || 1012) / 1012); $('#cr-previa').style.transform = `scale(${s})`; e.style.height = (638 * s) + 'px'; };
    if (CR.modo === 'avulso') {
      const previaAv = () => { $('#cr-quem').innerHTML = '<b>Cartão de identificação avulso</b> · não é salvo'; $('#cr-previa').innerHTML = htmlCrachaDados(crDadosAvulso(), CR.av.foto); ajustarAv(); };
      box.querySelectorAll('[data-av]').forEach(i => { if (i.dataset.av === 'cel') mascararCel(i); i.addEventListener('input', () => {
        // ao trocar o nível, o setor acompanha (se ainda estiver vazio ou com o nome do nível anterior)
        if (i.dataset.av === 'nivel') { const ant = tmNivel(CR.av.nivel); if (!CR.av.setor || CR.av.setor === ant) { CR.av.setor = tmNivel(i.value); const st = box.querySelector('[data-av="setor"]'); if (st) st.value = CR.av.setor; } }
        CR.av[i.dataset.av] = i.value; previaAv(); }); });
      $('#cr-copias').addEventListener('change', e => { const v = parseInt(e.target.value, 10); CR.av.copias = Math.max(0, Math.min(10, Number.isFinite(v) ? v : 1)); desenharCrachas(box); });
      box.querySelectorAll('[data-av-i]').forEach(b => b.addEventListener('click', () => { CR.avI = Number(b.dataset.avI); CR.av = CR.avs[CR.avI]; desenharCrachas(box); }));
      box.querySelector('[data-crav-novo]')?.addEventListener('click', () => { if (CR.avs.length >= 10) return; const n = crNovoAv(CR.av.nivel); CR.avs.push(n); CR.avI = CR.avs.length - 1; CR.av = n; desenharCrachas(box); });
      $('#cr-av-remover')?.addEventListener('click', () => { CR.avs.splice(CR.avI, 1); CR.avI = Math.min(CR.avI, CR.avs.length - 1); CR.av = CR.avs[CR.avI]; desenharCrachas(box); });
      $('#cr-av-arq').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return;
        try { CR.av.foto = await fotoParaDataUrl(f, 640); desenharCrachas(box); } catch (er) { $('#tm-msg').textContent = er.message; } });
      $('#cr-av-tirar')?.addEventListener('click', () => { CR.av.foto = ''; desenharCrachas(box); });
      $('#cr-av-limpar').addEventListener('click', () => { CR.avs = [crNovoAv()]; CR.avI = 0; CR.av = CR.avs[0]; desenharCrachas(box); });
      $('#cr-png').addEventListener('click', () => crExportar('png', $('#cr-png')));
      $('#cr-pdf').addEventListener('click', () => crExportar('pdf', $('#cr-pdf')));
      window.removeEventListener('resize', CR.redim || (() => {})); CR.redim = ajustarAv; window.addEventListener('resize', ajustarAv);
      return previaAv();
    }
    const lista = $('#cr-lista');
    const pinta = () => {
      const t = semAcento(CR.busca.toLowerCase());
      const vis = todos.filter(p => !t || semAcento(`${p.nome} ${p.usuario} ${tmNivel(p.nivel)}`.toLowerCase()).includes(t));
      lista.innerHTML = vis.map(p => `<div class="cr-item ${tmK(p.usuario) === tmK(CR.ativo) ? 'ativo' : ''}" data-u="${esc(p.usuario)}">
        <input type="checkbox" ${CR.sel.has(tmK(p.usuario)) ? 'checked' : ''} title="Incluir na impressão">
        <span class="cr-av" data-av="${esc(p.usuario)}">${esc(String(p.nome || p.usuario).charAt(0).toUpperCase())}</span>
        <span class="cr-item-txt"><b>${esc(p.nome || p.usuario)}</b><small>${esc(tmNivel(p.nivel))}${p.celular ? '' : ' · <i>sem celular</i>'}${FOTOS[tmK(p.usuario)] ? '' : ' · <i>sem foto</i>'}</small></span></div>`).join('') || '<div class="vazio">Ninguém encontrado.</div>';
      lista.querySelectorAll('[data-av]').forEach(el => fotoDe(el.dataset.av).then(u => { if (u) { el.style.backgroundImage = `url(${u})`; el.textContent = ''; } }));
      $('#cr-nsel').textContent = CR.sel.size ? `${CR.sel.size} selecionado(s)` : '';
    };
    const previa = async () => {
      const p = todos.find(x => tmK(x.usuario) === tmK(CR.ativo));
      $('#cr-quem').innerHTML = p ? `<b>${esc(p.nome || p.usuario)}</b> · ${esc(tmNivel(p.nivel))}` : '';
      $('#cr-previa').innerHTML = p ? htmlCracha(p, await fotoDe(p.usuario)) : '<div class="vazio">Nenhum colaborador.</div>';
      ajustar();
    };
    const ajustar = () => { const e = $('#cr-escala'); if (!e) return; const s = Math.min(1, (e.clientWidth || 1012) / 1012); $('#cr-previa').style.transform = `scale(${s})`; e.style.height = (638 * s) + 'px'; };
    window.removeEventListener('resize', CR.redim || (() => {})); CR.redim = ajustar; window.addEventListener('resize', ajustar);
    lista.addEventListener('click', e => {
      const it = e.target.closest('.cr-item'); if (!it) return; const u = tmK(it.dataset.u);
      if (e.target.type === 'checkbox') { if (e.target.checked) CR.sel.add(u); else CR.sel.delete(u); $('#cr-nsel').textContent = CR.sel.size ? `${CR.sel.size} selecionado(s)` : ''; return; }
      CR.ativo = it.dataset.u; lista.querySelectorAll('.cr-item').forEach(x => x.classList.toggle('ativo', x === it)); previa();
    });
    $('#cr-busca').addEventListener('input', e => { CR.busca = e.target.value; pinta(); });
    $('#cr-todos').addEventListener('click', () => { lista.querySelectorAll('.cr-item').forEach(x => CR.sel.add(tmK(x.dataset.u))); pinta(); });
    $('#cr-nenhum').addEventListener('click', () => { CR.sel.clear(); pinta(); });
    $('#cr-png').addEventListener('click', () => crExportar('png', $('#cr-png')));
    $('#cr-pdf').addEventListener('click', () => crExportar('pdf', $('#cr-pdf')));
    pinta(); await previa();
  }
  // desenha cada crachá fora da tela em tamanho real (1012×638 ≈ 300 dpi em 85,6 mm) e captura
  // impressao = true: sem sombras e com cores lisas (folha impressa, PDF e PNG; a visualização no CTA continua igual)
  async function crCapturar(p, impressao = false) {
    const area = document.createElement('div'); area.className = 'cr-captura' + (impressao ? ' cr-impressao' : '');
    area.innerHTML = p.avulso ? htmlCrachaDados(p.dados, p.foto) : htmlCracha(p, await fotoDe(p.usuario)); document.body.appendChild(area);
    if (impressao) {   // fundo e anel em cor lisa: sem degradê escurecendo o cartão de identificação impresso
      const card = area.querySelector('.cr-card'), anel = area.querySelector('.cr-anel'), faixa = area.querySelector('.cr-faixa');
      card.style.background = card.dataset.liso; if (anel) anel.style.background = card.dataset.anelLiso;
      if (faixa && !faixa.getAttribute('style')) faixa.style.background = '#f3c316';
    }
    try {
      await Promise.all([...area.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      return await html2canvas(area.firstElementChild, { scale: 1, backgroundColor: null, useCORS: true, logging: false });
    } finally { area.remove(); }
  }
  async function crExportar(tipo, botao) {
    const todos = crPessoas();
    const itemAv = a => ({ avulso: true, dados: crDadosAvulso(a), foto: a.foto, nome: `${a.nome} ${a.sobrenome}`.trim() || 'avulso' });
    const alvo = CR.modo === 'avulso' ? (tipo === 'png' ? [itemAv(CR.av)] : CR.avs.flatMap(a => Array(a.copias || 0).fill(0).map(() => itemAv(a)))) : tipo === 'png' ? todos.filter(p => tmK(p.usuario) === tmK(CR.ativo)) : (CR.sel.size ? todos.filter(p => CR.sel.has(tmK(p.usuario))) : todos.filter(p => tmK(p.usuario) === tmK(CR.ativo)));
    if (!alvo.length) return;
    const txt = botao.textContent; botao.disabled = true; botao.textContent = 'Gerando…';
    try {
      await carregarScript(['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js']);
      const nomeArq = s => semAcento(String(s)).replace(/[^A-Za-z0-9_-]+/g, '_');
      if (tipo === 'png') {
        const c = await crCapturar(alvo[0], true); const a = document.createElement('a');   // PNG também sem sombra interna
        a.href = c.toDataURL('image/png'); a.download = `Cracha_${nomeArq(alvo[0].nome || alvo[0].usuario)}.png`; a.click(); return;
      }
      const W = 85.6, H = 54, gap = 3, x0 = 17.9, y0 = 7.5;
      // computador e navegador: abre a janela de impressão com as folhas A4 prontas
      // (no app Android não há janela de impressão: gera o PDF para imprimir pelo celular)
      const nativo = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
      if (!nativo) {
        const imgs = [];
        for (let i = 0; i < alvo.length; i++) { botao.textContent = `Preparando ${i + 1}/${alvo.length}…`; imgs.push((await crCapturar(alvo[i], true)).toDataURL('image/png')); }
        const folhas = [];
        for (let i = 0; i < imgs.length; i += 10) folhas.push(imgs.slice(i, i + 10));
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cartões de identificação</title><style>
          @page { size: A4 portrait; margin: 0 } html, body { margin: 0 } * { -webkit-print-color-adjust: exact; print-color-adjust: exact }
          .folha { width: 210mm; height: 297mm; position: relative; overflow: hidden; page-break-after: always; break-after: page }
          .folha:last-child { page-break-after: auto; break-after: auto }
          .folha img { position: absolute; width: ${W}mm; height: ${H}mm; outline: 0.15mm dashed #9ca3af }
        </style></head><body>${folhas.map(f => `<div class="folha">${f.map((src, j) => `<img src="${src}" style="left:${x0 + (j % 2) * (W + gap)}mm;top:${y0 + Math.floor(j / 2) * (H + gap)}mm">`).join('')}</div>`).join('')}</body></html>`;
        const fr = document.createElement('iframe');
        fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
        document.body.appendChild(fr);
        const doc = fr.contentWindow.document; doc.open(); doc.write(html); doc.close();
        await Promise.all([...doc.images].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
        const tirar = () => setTimeout(() => fr.remove(), 1000);
        fr.contentWindow.addEventListener('afterprint', tirar);
        fr.contentWindow.focus(); fr.contentWindow.print();
        setTimeout(() => fr.isConnected && fr.remove(), 120000);
        return;
      }
      await carregarScript(['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js']);
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      for (let i = 0; i < alvo.length; i++) {
        if (i && i % 10 === 0) pdf.addPage();
        botao.textContent = `Gerando ${i + 1}/${alvo.length}…`;
        const c = await crCapturar(alvo[i], true), col = i % 2, lin = Math.floor((i % 10) / 2), x = x0 + col * (W + gap), y = y0 + lin * (H + gap);
        pdf.addImage(c.toDataURL('image/jpeg', 0.95), 'JPEG', x, y, W, H);
        pdf.setDrawColor(160); pdf.setLineWidth(0.15); pdf.setLineDashPattern([1, 1], 0); pdf.rect(x, y, W, H);
      }
      if (CR.modo === 'avulso') pdf.save(CR.avs.length > 1 ? `Crachas_avulsos_${alvo.length}.pdf` : `Cracha_${nomeArq(CR.av.nome || 'avulso')}.pdf`); else pdf.save(alvo.length === 1 ? `Cracha_${nomeArq(alvo[0].nome || alvo[0].usuario)}.pdf` : `Crachas_${alvo.length}.pdf`);
    } catch (e) { $('#tm-msg').textContent = 'Não consegui gerar: ' + e.message; }
    finally { botao.disabled = false; botao.textContent = txt; }
  }
  // ---------- Crachá ampliado: falar o nome de um colaborador mostra o crachá dele na tela ----------
  const CRZ = { lista: null, em: 0 };
  async function pessoasCracha() {
    if (CRZ.lista && Date.now() - CRZ.em < 120000) return CRZ.lista;
    let lista = [];
    try { lista = (await api('/api/team/crachas')).pessoas || []; }
    catch { try { lista = (await api('/api/team')).pessoas || []; } catch { lista = []; } }
    CRZ.lista = lista; CRZ.em = Date.now(); return lista;
  }
  // nota de 0 a 1: nome completo, nome + sobrenome, só o primeiro nome ou o login
  function acharColaborador(frase, lista) {
    const ws = semAcento(frase || '').replace(/[^a-z0-9_ ]+/g, ' ').split(/\s+/).filter(w => w.length >= 2 && !/^(o|a|do|da|de|dos|das|e|crach[a]?|cracha|cartao|cartoes|identificacao|mostra|mostre|abre|abra|ver|veja|quem|eh|e|me|mostrar|exibe|exiba|foto|colaborador|funcionario|tecnico)$/.test(w));
    if (!ws.length) return { melhor: null, outros: [] };
    const nota = (g, alvo) => !alvo ? 0 : alvo.length < 4 ? (g === alvo ? 1 : 0) : 1 - distTxt(g, alvo) / Math.max(g.length, alvo.length);
    const res = lista.map(p => {
      const nomes = semAcento(p.nome || '').split(/\s+/).filter(Boolean), login = semAcento(p.usuario || '').replace(/[^a-z0-9]/g, '');
      const formas = [nomes.join(''), nomes.slice(0, 2).join(''), nomes[0] + (nomes[nomes.length - 1] || ''), login].filter(Boolean);
      let s = 0;
      for (let i = 0; i < ws.length; i++) for (let k = 1; k <= 4 && i + k <= ws.length; k++) {
        const g = ws.slice(i, i + k).join('');
        for (const f of formas) s = Math.max(s, nota(g, f));
        if (k === 1 && nomes[0]) s = Math.max(s, nota(g, nomes[0]) * 0.9);   // só o primeiro nome vale um pouco menos
      }
      return { p, s };
    }).filter(x => x.s >= 0.8).sort((a, b) => b.s - a.s);
    const topo = res.length ? res[0].s : 0;
    return { melhor: res.length ? res[0].p : null, outros: res.filter(x => x !== res[0] && topo - x.s < 0.05).map(x => x.p) };
  }
  // "voltar", "fecha", "fechar", "fechar crachá" (o reconhecimento às vezes ouve "carrão") fecham o crachá ampliado
  const RX_FECHAR_CRZ = /^(?:(?:bot|cyberbot|one|ok)[, ]+)?(?:pode\s+|por favor\s+)?(?:volta|voltar|fecha|fechar|fechou|sair|sai|tira|tirar)(?:\s+(?:o|a|esse|essa|este|esta))?(?:\s+(?:cracha|crachas|cartao|cartoes|carrao|carao|craxa|crach|tela|janela|isso|foto|imagem|matriz|quadrante|quadro))?(?:\s+(?:por favor|ai|aí))?[.!]*$/;
  const crachaAberto = () => !$('#modal-crz').classList.contains('oculto') || !$('#modal-eisz').classList.contains('oculto');
  function fecharCrachaSePedir(texto) {
    if (!crachaAberto() || !RX_FECHAR_CRZ.test(semAcento(String(texto || '').trim()).replace(/[.!?,]+$/, ''))) return false;
    $('#modal-crz').classList.add('oculto'); $('#modal-eisz').classList.add('oculto'); return true;
  }
  async function mostrarCrachaDe(frase) {
    const [lista] = await Promise.all([pessoasCracha(), carregarIndiceFotos()]);
    const { melhor, outros } = acharColaborador(frase, lista);
    if (!melhor) return { ok: false, motivo: 'registro não localizado' };
    return exibirCracha(melhor, outros);
  }
  // abre o cartão de identificação ampliado de uma pessoa (p = { usuario, nome, nivel, celular })
  async function exibirCracha(p, outros = []) {
    $('#modal-crz').classList.remove('lateral'); crCarregarFontes(); await carregarIndiceFotos();
    $('#crz-in').innerHTML = htmlCracha(p, await fotoDe(p.usuario));
    $('#crz-nome').innerHTML = `<b>${esc(p.nome || p.usuario)}</b> · ${esc(tmNivel(p.nivel))}${outros.length ? ` · também parecidos: ${outros.slice(0, 3).map(o => `<button type="button" class="link-arq" data-crz="${esc(o.usuario)}">${esc(o.nome || o.usuario)}</button>`).join(' ')}` : ''}`;
    $('#modal-crz').classList.remove('oculto'); ajustarCrz();
    return { ok: true, nome: p.nome || p.usuario, nivel: tmNivel(p.nivel), parecidos: outros.map(o => o.nome || o.usuario).slice(0, 3) };
  }
  // Cartão de identificação em tamanho reduzido, aberto para o lado (usa o mesmo cartão e a mesma foto do bot); clicar fora fecha
  async function cartaoLateral(p) {
    const m = $('#modal-crz'); m.classList.add('lateral');
    await exibirCracha({ usuario: p.usuario, nome: p.nome, nivel: p.nivel || 'tecnico', celular: p.celular || '' });
    m.classList.add('lateral'); ajustarCrz();
  }
  $('#modal-crz').addEventListener('click', e => { if (e.target === $('#modal-crz')) $('#modal-crz').classList.add('oculto'); if (e.target === $('#modal-crz') || e.target.closest('[data-fechar]')) $('#modal-crz').classList.remove('lateral'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal-crz').classList.contains('oculto')) { $('#modal-crz').classList.add('oculto'); $('#modal-crz').classList.remove('lateral'); } });
  function ajustarCrz() {
    const caixa = $('#crz-escala'); if (!caixa || $('#modal-crz').classList.contains('oculto')) return;
    const lat = $('#modal-crz').classList.contains('lateral'), s = lat ? Math.min(Math.min(window.innerWidth - 40, 460) / 1012, (window.innerHeight * 0.6) / 638) : Math.min((window.innerWidth * 0.92) / 1012, (window.innerHeight * 0.78) / 638, 1.4);
    $('#crz-in').style.transform = `scale(${s})`; caixa.style.width = 1012 * s + 'px'; caixa.style.height = 638 * s + 'px';
  }
  window.addEventListener('resize', ajustarCrz);
  $('#crz-nome').addEventListener('click', e => { const b = e.target.closest('[data-crz]'); if (b) { const p = (CRZ.lista || []).find(x => x.usuario === b.dataset.crz); if (p) mostrarCrachaDe(p.nome || p.usuario); } });
  function desenharTeam() {
    const d = TM.dados, niveis = NIVEIS_TM.filter(n => (d.abas || []).includes(n[0]));
    // abas liberadas no cadastro da pessoa (Estrutura e Dashboard dependem também do nível)
    const lib = d.abasTeam || ['estrutura', 'reunioes', 'chamados', 'matriz', 'crachas'];
    if (lib.includes('matriz') && MZ_ALERTA.sem) { MZ_ALERTA.sem = null; mzCarregarAlertas(); carregarTeam(); return; } // a Matriz foi liberada nesta sessão
    const abas = [...(niveis.length ? ['dashboard'] : []), ...(niveis.length && lib.includes('estrutura') ? ['estrutura'] : []), ...['reunioes', 'chamados', 'matriz', 'crachas'].filter(a => lib.includes(a))];
    { const n = eisItens().filter(a => eisClassificar(a).q === 'q1').length + mzObsPend().length, el = document.querySelector('[data-tm-n15]');
      if (el) { el.textContent = n; el.classList.toggle('oculto', !n); el.title = n + ' para os próximos 15 dias'; } }
    // número de reuniões e chamados abertos nas abas
    for (const el of document.querySelectorAll('[data-tm-n]')) { const n = ((TM.av || {}).itens || []).filter(a => a.tipo === el.dataset.tmN && !a.encerrado).length; el.textContent = n; el.classList.toggle('oculto', !n); }
    $('#tm-sub').textContent = `${d.eu.nome || d.eu.usuario} · ${tmNivel(d.eu.nivel)}`;
    document.querySelectorAll('#tm-abas .tm-aba').forEach(b => b.classList.toggle('oculto', !abas.includes(b.dataset.tm)));
    $('#tm-abas').classList.toggle('oculto', !abas.length);
    if (!abas.length) {
      $('#tm-sub-abas').innerHTML = '';
      $('#tm-conteudo').innerHTML = `<div class="tm-vazio">Nenhuma aba do CTA Team está liberada para você.<br>Seu cadastro é de <b>${esc(tmNivel(d.eu.nivel))}</b>. Se precisar de acesso, fale com o seu superior imediato.</div>`;
      return;
    }
    if (!abas.includes(TM.aba)) TM.aba = abas[0];
    // alertas da matriz (prazos e observações do administrador) aparecem em todo o CTA Team
    $('#tm-alertas-mz').innerHTML = lib.includes('matriz') && TM.aba !== 'matriz' ? htmlAlertasMz('hub') : '';
    document.querySelectorAll('#tm-abas .tm-aba').forEach(b => b.classList.toggle('ativa', b.dataset.tm === TM.aba));
    const box = $('#tm-conteudo');
    $('#tela-team').dataset.aba = TM.aba;
    $('#tela-team').classList.toggle('cta-ui', TM.aba === 'estrutura'); // piloto do novo layout (web/cta-ui.css)
    if (TM.aba === 'dashboard') { $('#tm-sub-abas').innerHTML = ''; box.innerHTML = htmlDashboardTeam(); return; }
    if (TM.aba === 'crachas') { $('#tm-sub-abas').innerHTML = ''; return desenharCrachas(box); }
    if (TM.aba === 'matriz') { $('#tm-sub-abas').innerHTML = ''; return desenharMatrizTeam(box); }
    if (TM.aba === 'reunioes' || TM.aba === 'chamados') { $('#tm-sub-abas').innerHTML = ''; return desenharAvisosTeam(TM.aba === 'reunioes' ? 'reuniao' : 'chamado', box); }
    // Estrutura Operacional: nível (cartões) + sub-abas do nível
    if (!niveis.some(n => n[0] === TM.nivel)) TM.nivel = niveis[niveis.length - 1][0];
    const subs = SUBS[TM.nivel];
    if (!subs.some(s => s[0] === TM.sub[TM.nivel])) TM.sub[TM.nivel] = subs[0][0];
    const conta = nv => (d.pessoas || []).filter(p => p.nivel === nv).length;
    $('#tm-sub-abas').innerHTML = `<div class="tm-niveis">${niveis.map(([k, ic, nome, nv]) => `<button type="button" class="tm-nivel ${TM.nivel === k ? 'ativa' : ''}" data-nivel="${k}">
        <span class="tm-nivel-ic">${ic}</span><span class="tm-nivel-tx"><b>${nome}</b><small>${conta(nv)} ${conta(nv) === 1 ? 'pessoa' : 'pessoas'}</small></span></button>`).join('')}</div>`
      + (subs.length > 1 ? `<div class="tm-subs">${subs.map(([k, r]) => `<button type="button" class="tm-sub ${TM.sub[TM.nivel] === k ? 'ativa' : ''}" data-sub="${k}">${r}</button>`).join('')}</div>` : '');
    const sub = TM.sub[TM.nivel];
    if (sub === 'contratos') box.innerHTML = htmlContratos();
    else if (sub === 'equipe') box.innerHTML = htmlEquipe();
    else if (sub === 'supervisores') box.innerHTML = htmlPessoasNivel('supervisor');
    else if (sub === 'diretores') box.innerHTML = htmlPessoasNivel('diretor');
    else if (sub === 'gerentes') box.innerHTML = htmlPessoasNivel('gerente');
    else box.innerHTML = htmlPessoasNivel('coordenador');
  }
  // ---------- CTA TEAM · Reuniões e Chamados ----------
  const NIVEL_AV_COR = { verde: 'Mínimo', amarelo: 'Regular', vermelho: 'Crítico', extremo: 'Extrema urgência' };
  function desenharAvisosTeam(tipo, box) {
    const A = TM.av || { itens: [] }, reu = tipo === 'reuniao';
    const F = { extremo: 4, vermelho: 3, amarelo: 2, verde: 1 };
    const lista = (A.itens || []).filter(a => a.tipo === tipo && !a.encerrado)
      .sort((a, b) => reu ? String(a.quando).localeCompare(String(b.quando)) : (F[b.nivel] - F[a.nivel] || String(b.criadoEm).localeCompare(String(a.criadoEm))));
    const fechados = (A.itens || []).filter(a => a.tipo === tipo && a.encerrado).slice(0, 10);
    const botao = A.podeCriar ? `<button type="button" class="btn-primario" data-av-novo="${tipo}">${reu ? '📅 Marcar reunião' : '🛠️ Abrir ação / providência'}</button>` : '';
    const card = a => `<div class="tav ${a.nivel}${a.encerrado ? ' fechado' : ''}">
        ${a.encerrado && (a.meu || tmAdmin()) ? `<button type="button" class="tav-x" data-av-apagar="${esc(a.id)}" title="Excluir registro" aria-label="Excluir registro">×</button>` : ''}
        <div class="tav-top"><span class="tav-nivel ${a.nivel}">${reu ? (a.nivel === 'vermelho' ? '🔴 Diretoria' : '📅 Reunião') : (a.criticidade === 'extremo' ? '🚨 Extrema urgência' : `${a.criticidade} · ${esc(a.criticidadeNome)}`)}</span>
          <span class="tav-quando">${a.quando ? '🕒 ' + quandoTxt(a.quando) : 'aberta ' + new Date(a.criadoEm).toLocaleDateString('pt-BR')}</span></div>
        <div class="tav-tit">${esc(a.titulo)}</div>
        ${a.texto ? `<div class="tav-txt">${esc(a.texto)}</div>` : ''}
        <div class="tav-meta">${a.local ? '📍 ' + esc(a.local) + ' · ' : ''}por ${esc(a.de?.nome || '')} · <b>${a.cientes}/${a.total}</b> ciente${a.total === 1 ? '' : 's'}</div>
        ${a.participantes ? `<div class="tav-part">${a.participantes.map(p => `<span class="tav-p ${p.ciente ? 'ok' : ''}" title="${p.ciente ? 'Ciente em ' + new Date(p.ciente).toLocaleString('pt-BR') : 'Ainda não deu ciente'}">${p.ciente ? '✓' : '•'} ${esc(p.nome)}</span>`).join('')}</div>` : ''}
        <div class="tav-acoes">${a.pendente ? `<button type="button" class="btn-ciente" data-ciente="${esc(a.id)}">✅ Ciente</button>` : ''}
          ${!a.encerrado && (a.meu || tmAdmin()) ? `<button type="button" class="btn-mini" data-av-encerrar="${esc(a.id)}">${reu ? 'Encerrar reunião' : 'Encerrar ação / providência'}</button>` : ''}</div></div>`;
    box.innerHTML = `<div class="tav-cab"><div><b>${reu ? '📅 Reuniões' : '🛠️ Ações / Providências'}</b><span>${reu ? 'Os convidados recebem um alerta e o cartão do Team vibra. Reunião marcada por Diretor: alerta máximo (vermelho).'
        : 'O alerta segue a criticidade: 2 verde, 1 amarelo, 0 vermelho, Extrema urgência (só Diretor) com sirene.'}</span></div>${botao}</div>
      <div id="tav-form"></div>
      <div class="tav-lista">${lista.length ? lista.map(card).join('') : `<div class="tm-nada">${reu ? 'Nenhuma reunião marcada.' : 'Nenhuma ação / providência aberta.'}</div>`}</div>
      ${reu ? '' : `<div class="tav-rel"><span class="tav-rel-t">📄 Relatório de ações / providências</span>
        <select id="tav-rel-dias" aria-label="Período do relatório"><option value="30">Últimos 30 dias</option><option value="60">Últimos 60 dias</option><option value="90">Últimos 90 dias</option><option value="180">Últimos 6 meses</option><option value="365">Último ano</option><option value="ano">Por ano…</option><option value="datas">Por data…</option></select>
        <select id="tav-rel-ano" class="oculto" aria-label="Ano do relatório">${(() => { const a0 = new Date().getFullYear(); let o = ''; for (let a = a0; a >= a0 - 5; a--) o += `<option value="${a}">${a}</option>`; return o; })()}</select>
        <span id="tav-rel-datas" class="tav-rel-datas oculto"><label>De <input type="date" id="tav-rel-de"></label><label>Até <input type="date" id="tav-rel-ate"></label></span>
        <button type="button" class="btn-sec" data-av-relatorio="ver">👁️ Visualizar relatório</button>
        <button type="button" class="btn-primario" data-av-relatorio>Gerar PDF</button></div>`}
      ${fechados.length ? `<details class="tav-fechados"><summary>${reu ? 'Reuniões encerradas' : 'Ações / Providências encerradas'} (${fechados.length})</summary>${fechados.map(card).join('')}</details>` : ''}`;
  }
  // ---------- CTA TEAM · Matriz de Eisenhower (Ações / Providências) ----------
  // Estrutura por prazo: 1 (sup. esq.) até 15 dias · 2 (sup. dir.) até 30 · 3 (inf. esq.) até 60 · 4 (inf. dir.) até 90 dias.
  // Vencidas ficam no 1. Sem prazo: Extrema/0 → 15 dias, 1 → 30 dias, 2 → 60 dias.
  // Mover um cartão de quadrante ajusta o prazo para o fim daquela janela (só quem abriu, Diretor ou Administrador).
  const EIS = {
    q1: { n: 1, d: 15, de: 0, ic: '🔥', t: 'Até 15 dias', s: 'Fazer agora', dica: 'Prioridade máxima: vencidas e o que vence nas próximas 2 semanas.' },
    q2: { n: 2, d: 30, de: 16, ic: '📅', t: 'Até 30 dias', s: 'Programar', dica: 'Vence de 16 a 30 dias: programe equipe e material.' },
    q3: { n: 3, d: 60, de: 31, ic: '🗓️', t: 'Até 60 dias', s: 'Planejar', dica: 'Vence de 31 a 60 dias: planeje e acompanhe.' },
    q4: { n: 4, d: 90, de: 61, ic: '🧭', t: 'Até 90 dias', s: 'Acompanhar', dica: 'Vence de 61 a 90 dias (ou mais): mantenha no radar.' },
  };
  const EIS_ST = { filtro: 'todas', busca: '' };
  const eisQDias = d => d <= 15 ? 'q1' : d <= 30 ? 'q2' : d <= 60 ? 'q3' : 'q4';
  function eisClassificar(a) {
    const agora = Date.now(), c = String(a.criticidade ?? '');
    const prazo = a.quando ? new Date(a.quando).getTime() : null, dias = prazo != null ? (prazo - agora) / 864e5 : null;
    const idade = Math.max(0, (agora - new Date(a.criadoEm).getTime()) / 864e5);
    let q, motivo;
    if (dias != null) {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d1 = new Date(prazo); d1.setHours(0, 0, 0, 0);
      const cal = Math.round((d1 - d0) / 864e5);   // dias de calendário até o prazo
      q = eisQDias(cal); motivo = dias < 0 ? 'Prazo vencido' : cal === 0 ? 'Prazo hoje' : `Prazo em ${cal} dia${cal === 1 ? '' : 's'}`;
    }
    else { q = c === 'extremo' || c === '0' ? 'q1' : c === '1' ? 'q2' : 'q3'; motivo = `Sem prazo: criticidade ${c === 'extremo' ? 'Extrema' : c} → ${EIS[q].t.toLowerCase()}`; }
    const peso = { extremo: 4, 0: 3, 1: 2, 2: 1 }[c] || 0;
    return { q, auto: q, manual: false, motivo, dias, idade,
      ordem: (dias != null ? 1e6 - dias * 1e3 : 1e6 - EIS[q].d * 1e3) + peso * 100 + Math.min(idade, 99) };
  }
  function eisPrazo(dias) {
    if (dias == null) return ['sem', '🗓️ Sem prazo'];
    const h = Math.round(Math.abs(dias) * 24), d = Math.round(Math.abs(dias));
    if (dias < 0) return ['vencido', `⏰ Vencido há ${h < 24 ? h + ' h' : d + (d === 1 ? ' dia' : ' dias')}`];
    if (h < 24) return ['hoje', `⏳ Vence em ${Math.max(1, h)} h`];
    if (dias <= 2) return ['logo', `⏳ Vence em ${d} ${d === 1 ? 'dia' : 'dias'}`];
    return ['folga', `📆 ${new Date(Date.now() + dias * 864e5).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} · ${d} dias`];
  }
  const eisIniciais = n => String(n || '?').trim().split(/\s+/).filter(Boolean).map((w, i, a) => i === 0 || i === a.length - 1 ? w[0] : '').join('').slice(0, 2).toUpperCase();
  const eisCor = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h} 55% 45%)`; };
  const eisAv = (login, nome, ok) => `<span class="eis-av${ok === true ? ' ok' : ok === false ? ' pend' : ''}" data-foto="${esc(tmK(login))}" style="--c:${eisCor(login)}" title="${esc(nome)}${ok === true ? ' · ciente' : ok === false ? ' · ainda sem ciente' : ''}">${esc(eisIniciais(nome))}</span>`;
  function eisCard(a, k) {
    const [pc, pt] = eisPrazo(k.dias), pct = a.total ? Math.round(a.cientes * 100 / a.total) : 0;
    const crit = a.criticidade === 'extremo' ? '🚨 Extrema' : `${a.criticidade} · ${esc(a.criticidadeNome)}`;
    const pess = a.participantes || [];
    const avs = [eisAv(a.de?.usuario, 'Aberta por ' + (a.de?.nome || ''), undefined).replace('class="eis-av', 'class="eis-av autor'),
      ...pess.slice(0, 4).map(p => eisAv(p.usuario, p.nome, !!p.ciente))].join('') + (pess.length > 4 ? `<span class="eis-av mais">+${pess.length - 4}</span>` : '');
    return `<article class="eis-card ${a.nivel}${pc === 'vencido' ? ' vencido' : ''}" data-eis-id="${esc(a.id)}" ${a.podeMover ? 'draggable="true"' : ''} tabindex="0">
      <div class="eis-card-top"><span class="eis-crit ${a.nivel}">${crit}</span><span class="eis-prazo ${pc}">${pt}</span></div>
      <div class="eis-card-tit">${esc(a.titulo)}</div>
      <div class="eis-motivo ${k.manual ? 'manual' : ''}">${k.manual ? `✋ Movida por ${esc(a.quadPor || '')}` : '🤖 ' + esc(k.motivo)}</div>
      <div class="eis-rod"><span class="eis-avs">${avs}</span>
        <span class="eis-ci" style="--p:${pct}" title="${a.cientes} de ${a.total} deram ciente"><i></i>${a.cientes}/${a.total}</span></div>
      <div class="eis-det">
        ${a.texto ? `<p>${esc(a.texto)}</p>` : ''}
        <div class="eis-det-m">${a.local ? '📍 ' + esc(a.local) + ' · ' : ''}aberta por <b>${esc(a.de?.nome || '')}</b> em ${new Date(a.criadoEm).toLocaleDateString('pt-BR')}${a.quando ? ' · prazo ' + new Date(a.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</div>
        ${pess.length ? `<div class="tav-part">${pess.map(p => `<span class="tav-p ${p.ciente ? 'ok' : ''}">${p.ciente ? '✓' : '•'} ${esc(p.nome)}</span>`).join('')}</div>` : ''}
        <div class="eis-bts">${a.pendente ? `<button type="button" class="btn-ciente" data-ciente="${esc(a.id)}">✅ Ciente</button>` : ''}
          ${a.podeMover ? `<button type="button" class="btn-mini" data-eis-prazo="${esc(a.id)}">📅 Prazo</button><button type="button" class="btn-mini" data-eis-mover="${esc(a.id)}">↔️ Mover</button>` : ''}
          ${a.meu || tmAdmin() ? `<button type="button" class="btn-mini" data-av-encerrar="${esc(a.id)}">Encerrar</button>` : ''}</div>
      </div></article>`;
  }
  // Matriz individual: só as tarefas da própria pessoa (as Ações / Providências NÃO entram)
  const MZ_PRI = { alta: ['0', 'vermelho', '🔴 Alta'], media: ['1', 'amarelo', '🟡 Média'], baixa: ['2', 'verde', '🟢 Baixa'] };
  const mzTarefa = t => ({ ...t, _tarefa: true, criticidade: (MZ_PRI[t.prioridade] || MZ_PRI.media)[0], nivel: (MZ_PRI[t.prioridade] || MZ_PRI.media)[1] });
  const eisItens = () => ((TM.mz || {}).tarefas || []).filter(t => !t.feito).map(mzTarefa);
  function htmlMatrizEis() {
    const q = semAcento(EIS_ST.busca || '');
    const lista = eisItens().filter(a => !q || semAcento(`${a.titulo} ${a.texto} ${a.local || ''} ${a.de?.nome || ''}`).includes(q));
    const grupos = { q1: [], q2: [], q3: [], q4: [] };
    for (const a of lista) { const k = eisClassificar(a); grupos[k.q].push([a, k]); }
    for (const g of Object.values(grupos)) g.sort((x, y) => y[1].ordem - x[1].ordem);
    const n = Object.fromEntries(Object.entries(grupos).map(([k, v]) => [k, v.length])), tot = lista.length;
    const venc = lista.filter(a => a.quando && new Date(a.quando) < new Date()).length, semPrazo = lista.filter(a => !a.quando).length;
    const feitas30 = ((TM.mz || {}).tarefas || []).filter(t => t.feito && t.feitoEm && Date.now() - new Date(t.feitoEm) < 30 * 864e5).length;
    const saude = !tot ? '' : venc ? `<span class="eis-saude alerta">⚠️ ${venc} ${venc === 1 ? 'item vencido' : 'itens vencidos'}: estão no quadro de 15 dias. Resolva ou ajuste o prazo.</span>`
      : `<span class="eis-saude ok">✅ Nada vencido. ${n.q1} ${n.q1 === 1 ? 'item' : 'itens'} para os próximos 15 dias.</span>`;
    const quad = id => `<section class="eis-q ${id}" data-eis-q="${id}" aria-label="${EIS[id].t}">
        <header class="eis-q-cab"><span class="eis-q-n">${EIS[id].n}</span><div class="eis-q-t"><b>${EIS[id].ic} ${EIS[id].t}</b><small>${EIS[id].s} · ${EIS[id].de ? EIS[id].de + ' a ' + EIS[id].d + ' dias' : 'vencidas até 15 dias'}</small></div><span class="eis-q-cont">${n[id]}</span><button type="button" class="eis-q-mais" data-mz-nova="${id}" title="Incluir tarefa em ${EIS[id].t.toLowerCase()}" aria-label="Incluir tarefa em ${EIS[id].t.toLowerCase()}">+</button></header>
        <div class="eis-q-dica">${EIS[id].dica}</div>
        <div class="eis-q-lista">${grupos[id].length ? grupos[id].map(([a, k]) => a._tarefa ? mzCard(a, k) : eisCard(a, k)).join('') : `<button type="button" class="eis-vazio mz-vazio" data-mz-nova="${id}"><span>➕</span>Toque para incluir uma tarefa ${id === 'q1' ? 'para os próximos 15 dias' : 'aqui'}</button>`}</div>
      </section>`;
    return `<div class="eis-resumo">
        <div class="eis-kpis">${['q1', 'q2', 'q3', 'q4'].map(id => `<button type="button" class="eis-kpi ${id}" data-eis-foco="${id}"><b>${n[id]}</b><span>${EIS[id].ic} ${EIS[id].t}</span></button>`).join('')}
          <div class="eis-kpi neutro"><b>${venc}</b><span>⏰ Vencidas</span></div><div class="eis-kpi neutro"><b>${semPrazo}</b><span>🗓️ Sem prazo</span></div><div class="eis-kpi neutro"><b>${feitas30}</b><span>✅ Concluídas em 30 dias</span></div></div>
        ${tot ? `<div class="eis-barra-dist" role="img" aria-label="Distribuição por quadrante">${['q1', 'q2', 'q3', 'q4'].filter(id => n[id]).map(id => `<span class="${id}" style="flex:${n[id]}" title="${EIS[id].t}: ${n[id]} (${Math.round(n[id] * 100 / tot)}%)">${Math.round(n[id] * 100 / tot)}%</span>`).join('')}</div>` : ''}
        ${saude}</div>
      <div class="eis-linha-tempo" aria-hidden="true"><span class="q1">Hoje</span><span class="q1">15 dias</span><span class="q2">30 dias</span><span class="q3">60 dias</span><span class="q4">90 dias</span></div>
      <div class="eis-grade">
        ${quad('q1')}${quad('q2')}${quad('q3')}${quad('q4')}
      </div>
      <details class="eis-regras"><summary>Como a matriz classifica</summary><ul>
        <li><b>1 · Até 15 dias</b> (superior esquerdo): vencidas e o que vence em até 15 dias.</li>
        <li><b>2 · Até 30 dias</b> (superior direito): vence de 16 a 30 dias.</li>
        <li><b>3 · Até 60 dias</b> (inferior esquerdo): vence de 31 a 60 dias.</li>
        <li><b>4 · Até 90 dias</b> (inferior direito): vence de 61 a 90 dias ou mais.</li>
        <li><b>Sem prazo</b>: prioridade Alta vai para 15 dias, Média para 30 dias e Baixa para 60 dias.</li>
        <li><b>Arraste o cartão</b> (ou use ↔️ Mover) para outro quadro: o prazo passa a ser o fim daquela janela. Também dá para definir o 📅 prazo exato.</li>
        <li>A matriz é <b>individual</b>: cada um preenche a sua e ninguém mais vê. As Ações / Providências não entram aqui, ficam só na aba delas.</li></ul></details>
      ${mzConcluidas()}`;
  }
  // ---------- Alertas de prazo da matriz: 5 dias antes (amarelo) e no último dia / vencida (vermelho) ----------
  // O alerta só some com "Ciente"; o ciente fica registrado como observação da tarefa.
  const MZ_ALERTA = { tarefas: null, obs: [] };
  const mzObsPend = () => ((TM.mz && TM.mz.observacoes) || MZ_ALERTA.obs || []);
  function mzDiasCal(q) { const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d1 = new Date(q); d1.setHours(0, 0, 0, 0); return Math.round((d1 - d0) / 864e5); }
  function mzAlertaDe(t) {
    if (t.feito || !t.quando) return null;
    const dias = mzDiasCal(t.quando), al = t.alertas || {};
    if (dias <= 0) return al.d0 ? null : { tipo: 'd0', dias, cor: 'vermelho', txt: dias < 0 ? `Prazo vencido há ${-dias} dia${dias === -1 ? '' : 's'}` : 'Último dia do prazo: vence hoje' };
    if (dias <= 5) return al.d5 ? null : { tipo: 'd5', dias, cor: 'amarelo', txt: `Faltam ${dias} dia${dias === 1 ? '' : 's'} para o prazo` };
    return null;
  }
  const mzPendentes = () => ((TM.mz || {}).tarefas || MZ_ALERTA.tarefas || []).map(t => ({ t, a: mzAlertaDe(t) })).filter(x => x.a)
    .sort((x, y) => (x.a.tipo === 'd0' ? 0 : 1) - (y.a.tipo === 'd0' ? 0 : 1) || x.a.dias - y.a.dias);
  function htmlAlertasMz(onde) {
    const l = mzPendentes(), ob = mzObsPend(); if (!l.length && !ob.length) return '';
    const vermelho = l.some(x => x.a.cor === 'vermelho');
    const titulo = [l.length ? `${l.length} alerta${l.length === 1 ? '' : 's'} de prazo` : '', ob.length ? `${ob.length} observaç${ob.length === 1 ? 'ão' : 'ões'} do administrador` : ''].filter(Boolean).join(' e ');
    return `<div class="mz-alertas ${vermelho ? 'vermelho' : 'amarelo'}"><div class="mz-al-cab"><span>${vermelho ? '⏰' : '🔔'}</span><b>Matriz de Eisenhower: ${titulo}</b><small>Toque em "Ciente" para confirmar que viu.</small></div>
      ${ob.map(o => `<div class="mz-al-item azul"><span><b>👁️ ${esc(o.de)} (administrador)${o.titulo ? ' · ' + esc(o.titulo) : ' · sua matriz'}</b><small>${esc(o.texto)} · ${new Date(o.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></span>
        ${onde === 'hub' ? `<button type="button" class="btn-mini" data-mz-ir="${esc(o.tarefaId || '')}">Ver</button>` : ''}<button type="button" class="btn-ciente" data-mz-ciente-obs="${esc(o.id)}">✅ Ciente</button></div>`).join('')}
      ${l.slice(0, 8).map(({ t, a }) => `<div class="mz-al-item ${a.cor}"><span><b>${esc(t.titulo)}</b><small>${a.txt} · prazo ${new Date(t.quando).toLocaleDateString('pt-BR')}</small></span>
        ${onde === 'hub' ? `<button type="button" class="btn-mini" data-mz-ir="${esc(t.id)}">Ver</button>` : ''}<button type="button" class="btn-ciente" data-mz-ciente="${esc(t.id)}" data-tipo="${a.tipo}">✅ Ciente</button></div>`).join('')}</div>`;
  }
  async function mzCarregarAlertas() {
    // quem não tem a Matriz liberada não fica pedindo os alertas a cada tela (o servidor responde "sem acesso")
    if (MZ_ALERTA.sem && MZ_ALERTA.sem === meuUsuario) { MZ_ALERTA.tarefas = []; MZ_ALERTA.obs = []; return mzMarcarCartaoHub(); }
    try { const r = await api('/api/matriz'); MZ_ALERTA.tarefas = r.tarefas || []; MZ_ALERTA.obs = r.observacoes || []; MZ_ALERTA.sem = null; }
    catch (e) { MZ_ALERTA.tarefas = []; MZ_ALERTA.obs = []; if (e.status === 403) MZ_ALERTA.sem = meuUsuario; }
    mzMarcarCartaoHub();
  }
  function mzMarcarCartaoHub() {
    const l = [...(MZ_ALERTA.tarefas || []).map(mzAlertaDe).filter(Boolean), ...(MZ_ALERTA.obs || []).map(() => ({ cor: 'amarelo' }))], cor = l.some(a => a.cor === 'vermelho') ? 'vermelho' : l.length ? 'amarelo' : '';
    document.querySelectorAll('.card-hub[data-chave="field"]').forEach(c => { c.classList.toggle('mz-borda-amarelo', cor === 'amarelo'); c.classList.toggle('mz-borda-vermelho', cor === 'vermelho');
      c.querySelector('.selo-mz')?.remove(); if (cor) c.insertAdjacentHTML('beforeend', `<span class="selo-mz ${cor}">${cor === 'vermelho' ? '⏰' : '🔔'} Matriz · ${l.length}</span>`); });
    const box = $('#hub-mz-alertas'); if (box) { const h = htmlAlertasMz('hub'); box.innerHTML = h; box.classList.toggle('oculto', !h); }
  }
  document.addEventListener('click', async e => {
    const c = e.target.closest('[data-mz-ciente]');
    if (c) {
      c.disabled = true;
      try { await api('/api/matriz', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'ciente', id: c.dataset.mzCiente, tipo: c.dataset.tipo }) }); }
      catch (er) { c.disabled = false; return; }
      if (!$('#tela-team').classList.contains('oculto')) await carregarTeam();
      await mzCarregarAlertas();
      return;
    }
    const co = e.target.closest('[data-mz-ciente-obs]');
    if (co) {
      co.disabled = true;
      try { await api('/api/matriz', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'ciente-obs', id: co.dataset.mzCienteObs }) }); } catch { co.disabled = false; return; }
      if (!$('#tela-team').classList.contains('oculto')) await carregarTeam();
      await mzCarregarAlertas(); return;
    }
    const ir = e.target.closest('[data-mz-ir]');
    if (ir) { TM.aba = 'matriz'; if (!$('#tela-team').classList.contains('oculto')) desenharTeam(); else abrirTeam(); }
  });
  function mzCard(t, k) {
    const [pc, pt] = eisPrazo(k.dias), pr = MZ_PRI[t.prioridade] || MZ_PRI.media, al = mzAlertaDe(t), obs = t.obs || [];
    return `<article class="eis-card mz-card ${t.nivel}${pc === 'vencido' ? ' vencido' : ''}${al ? ' mz-al-' + al.cor : ''}" data-eis-id="${esc(t.id)}" draggable="true" tabindex="0">
      ${al ? `<div class="mz-card-al ${al.cor}"><span>${al.cor === 'vermelho' ? '⏰' : '🔔'} ${al.txt}</span><button type="button" class="btn-ciente" data-mz-ciente="${esc(t.id)}" data-tipo="${al.tipo}">✅ Ciente</button></div>` : ''}
      <div class="eis-card-top"><span class="eis-crit mz-tag">${t.notaId ? '📅 Cronograma CTA Admin' : '📝 Minha tarefa'} · ${pr[2]}</span><span class="eis-prazo ${pc}">${pt}</span></div>
      <div class="eis-card-tit">${esc(t.titulo)}</div>
      <div class="eis-motivo">🤖 ${esc(k.motivo)}</div>
      ${obs.length ? `<div class="mz-obs-ult" title="Observações">📌 ${esc(obs[obs.length - 1].texto)}${obs.length > 1 ? ` <small>(+${obs.length - 1})</small>` : ''}</div>` : ''}
      <div class="eis-rod mz-rod"><span class="mz-ico"><button type="button" data-mz-editar="${esc(t.id)}" title="Editar" aria-label="Editar">✏️</button><button type="button" data-mz-apagar="${esc(t.id)}" title="Excluir" aria-label="Excluir">🗑️</button></span>
        <button type="button" class="mz-feito" data-mz-concluir="${esc(t.id)}" title="Marcar como concluída">✓ Concluir</button></div>
      <div class="eis-det">
        ${t.texto ? `<p>${esc(t.texto)}</p>` : ''}
        <div class="eis-det-m">criada em ${new Date(t.criadoEm).toLocaleDateString('pt-BR')}${t.quando ? ' · prazo ' + new Date(t.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</div>
        ${obs.length ? `<div class="mz-obs"><b>Observações</b>${obs.slice().reverse().map(o => `<div>${esc(o.texto)}</div>`).join('')}</div>` : ''}
        <div class="eis-bts"><button type="button" class="btn-mini" data-eis-prazo="${esc(t.id)}">📅 Prazo</button><button type="button" class="btn-mini" data-eis-mover="${esc(t.id)}">↔️ Mover</button></div>
      </div></article>`;
  }
  function mzConcluidas() {
    const f = ((TM.mz || {}).tarefas || []).filter(t => t.feito).sort((a, b) => String(b.feitoEm).localeCompare(String(a.feitoEm)));
    if (!f.length) return '';
    return `<details class="tav-fechados mz-feitas"><summary>✅ Tarefas concluídas (${f.length})</summary>${f.slice(0, 60).map(t => `<div class="mz-feita"><span><b>${esc(t.titulo)}</b><small>concluída em ${new Date(t.feitoEm).toLocaleDateString('pt-BR')}</small></span>
      <button type="button" class="btn-mini" data-mz-reabrir="${esc(t.id)}">↩️ Reabrir</button><button type="button" class="btn-mini" data-mz-apagar="${esc(t.id)}">🗑️</button></div>`).join('')}</details>`;
  }
  function mzForm(t, janela) {
    const q0 = t?.quando ? new Date(t.quando) : EIS[janela] ? eisFimJanela(janela) : null;
    const loc = q0 ? new Date(q0.getTime() - q0.getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
    const pri = t?.prioridade || 'media';
    $('#mz-form').innerHTML = `<form class="tav-novo mz-novo" id="mz-novo" autocomplete="off">
      <div class="tav-tit2">${t ? '✏️ Editar tarefa' : '📝 Nova tarefa na minha matriz'}</div>
      <input id="mz-titulo" maxlength="120" placeholder="O que precisa ser feito? (ex.: Revisar orçamento do contrato Norte)" value="${esc(t?.titulo || '')}" required>
      <textarea id="mz-texto" rows="2" maxlength="1000" placeholder="Detalhes (opcional)">${esc(t?.texto || '')}</textarea>
      <div class="tav-linha"><label>Prazo (opcional) <input type="datetime-local" id="mz-quando" value="${loc}"></label>
        <label>Prioridade <span class="eis-seg peq mz-pri">${Object.entries(MZ_PRI).map(([v, p]) => `<button type="button" data-mz-pri="${v}" class="${v === pri ? 'ativa' : ''}">${p[2]}</button>`).join('')}</span></label></div>
      <div class="mz-atalhos"><span>Prazo rápido:</span>${['q1', 'q2', 'q3', 'q4'].map(q => `<button type="button" data-mz-janela="${q}">${EIS[q].ic} ${EIS[q].d} dias</button>`).join('')}<button type="button" data-mz-janela="">Sem prazo</button></div>
      <div class="tav-botoes"><button type="button" class="btn-sec" data-mz-cancelar>Cancelar</button><button type="submit" class="btn-primario">${t ? 'Salvar' : 'Incluir na matriz'}</button></div>
      <div id="mz-msg" class="mod-msg"></div></form>`;
    const f = $('#mz-novo'); f.dataset.pri = pri;
    f.addEventListener('click', e => {
      const b = e.target.closest('[data-mz-pri]'); if (b) { f.dataset.pri = b.dataset.mzPri; f.querySelectorAll('[data-mz-pri]').forEach(x => x.classList.toggle('ativa', x === b)); return; }
      const j = e.target.closest('[data-mz-janela]'); if (j) { const d = j.dataset.mzJanela ? eisFimJanela(j.dataset.mzJanela) : null;
        $('#mz-quando').value = d ? new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : ''; return; }
      if (e.target.closest('[data-mz-cancelar]')) $('#mz-form').innerHTML = '';
    });
    f.addEventListener('submit', async e => {
      e.preventDefault(); const q = $('#mz-quando').value;
      try { await api('/api/matriz', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: t ? 'editar' : 'criar', id: t?.id, titulo: $('#mz-titulo').value, texto: $('#mz-texto').value, quando: q ? new Date(q).toISOString() : '', prioridade: f.dataset.pri }) });
        await carregarTeam(); $('#tm-msg').textContent = t ? 'Tarefa salva.' : '✅ Tarefa incluída na sua matriz.'; }
      catch (er) { $('#mz-msg').textContent = er.message; }
    });
    f.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('#mz-titulo').focus();
  }
  function eisPreencherFotos(box) {
    const fazer = () => box.querySelectorAll('.eis-av[data-foto]').forEach(async el => { const url = await fotoDe(el.dataset.foto); if (url) { el.style.backgroundImage = `url("${url}")`; el.classList.add('foto'); } });
    if (Object.keys(FOTOS).length) fazer(); else carregarIndiceFotos().then(fazer);
  }
  function desenharMatrizEis() { const box = $('#eis-box'); if (!box) return; box.innerHTML = htmlMatrizEis(); eisPreencherFotos(box); }
  async function eisMudar(corpo, msgOk, url = '/api/avisos') {
    try { await api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); await carregarTeam(); if (msgOk) $('#tm-msg').textContent = msgOk; }
    catch (er) { $('#tm-msg').textContent = er.message; carregarTeam(); }
  }
  // Bot: identifica o quadrante pedido ("matriz de 15 dias", "primeiro quadrante", "superior direito", "planejar"…)
  function eisQuadranteDe(frase) {
    const m = /^\s*([1-4])\b/.exec(String(frase || '')); if (m) return 'q' + m[1];
    const t = ' ' + semAcento(String(frase || '')).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
    if (/ (15|quinze) /.test(t) || / (q ?1|1|um|primeiro|primeira) (quadrante|quadro)| (quadrante|quadro) (1|um) /.test(t) || /superior (a )?esquerd|cima (a )?esquerd|esquerd\w* (de )?cima|esquerd\w* superior|fazer agora|vencid|urgent/.test(t)) return 'q1';
    if (/ (30|trinta) /.test(t) || / (q ?2|2|dois|segundo|segunda) (quadrante|quadro)| (quadrante|quadro) (2|dois) /.test(t) || /superior (a )?direit|cima (a )?direit|direit\w* (de )?cima|direit\w* superior|programar/.test(t)) return 'q2';
    if (/ (60|sessenta) /.test(t) || / (q ?3|3|tres|terceiro|terceira) (quadrante|quadro)| (quadrante|quadro) (3|tres) /.test(t) || /inferior (a )?esquerd|baixo (a )?esquerd|esquerd\w* (de )?baixo|esquerd\w* inferior|planejar/.test(t)) return 'q3';
    if (/ (90|noventa) /.test(t) || / (q ?4|4|quatro|quarto|quarta|ultimo|ultima) (quadrante|quadro)| (quadrante|quadro) (4|quatro) /.test(t) || /inferior (a )?direit|baixo (a )?direit|direit\w* (de )?baixo|direit\w* inferior|acompanhar/.test(t)) return 'q4';
    return '';
  }
  async function mostrarQuadrante(frase) {
    const [dt, av, mz] = await Promise.all([api('/api/team').catch(() => null), api('/api/avisos').catch(() => null), api('/api/matriz').catch(e => ({ erro: e.message }))]);
    if ((dt && !(dt.abasTeam || []).includes('matriz')) || mz?.erro) return { ok: false, motivo: 'a Matriz de Eisenhower não está liberada no seu cadastro' };
    if (dt) TM.dados = dt; if (av) TM.av = av; TM.mz = mz;
    const q = eisQuadranteDe(frase), ids = q ? [q] : ['q1', 'q2', 'q3', 'q4'];
    const abertos = eisItens().map(a => [a, eisClassificar(a)]);
    const por = Object.fromEntries(ids.map(id => [id, abertos.filter(([, k]) => k.q === id).sort((x, y) => y[1].ordem - x[1].ordem)]));
    const venc = id => por[id].filter(([, k]) => k.dias != null && k.dias < 0).length;
    $('#eisz-in').innerHTML = `<div class="eisz-cab"><span class="eisz-tit">🎯 Matriz de Eisenhower</span>${q ? '' : '<span class="eisz-sub">Os 4 quadrantes</span>'}</div>
      <div class="eisz-grade ${q ? 'um' : ''}">${ids.map(id => `<section class="eis-q ${id}">
        <header class="eis-q-cab"><span class="eis-q-n">${EIS[id].n}</span><div class="eis-q-t"><b>${EIS[id].ic} ${EIS[id].t}</b><small>${EIS[id].s} · ${EIS[id].de ? EIS[id].de + ' a ' + EIS[id].d + ' dias' : 'vencidas até 15 dias'}</small></div>
          <span class="eis-q-cont">${por[id].length}</span></header>
        <div class="eis-q-dica">${EIS[id].dica}${venc(id) ? ` <b class="eisz-venc">⏰ ${venc(id)} vencida${venc(id) === 1 ? '' : 's'}</b>` : ''}</div>
        <div class="eis-q-lista">${por[id].length ? por[id].map(([a, k]) => a._tarefa ? mzCard(a, k) : eisCard(a, k)).join('') : '<div class="eis-vazio"><span>✨</span>Nada neste quadrante.</div>'}</div></section>`).join('')}</div>`;
    $('#modal-crz').classList.add('oculto'); $('#modal-eisz').classList.remove('oculto'); eisPreencherFotos($('#eisz-in'));
    const n = ids.reduce((s, id) => s + por[id].length, 0), v = ids.reduce((s, id) => s + venc(id), 0);
    const nome = q ? `o ${EIS[q].n}º quadrante (${EIS[q].t.toLowerCase()})` : 'a visão completa';
    return { ok: true, quadrante: q ? EIS[q].n : 'todos', nome: q ? EIS[q].t : 'Matriz completa', total: n, vencidas: v,
      titulos: ids.flatMap(id => por[id].slice(0, 5).map(([a]) => a.titulo)),
      resumo: `Aqui está ${nome} da sua matriz: ${n} ${n === 1 ? 'item' : 'itens'}${v ? `, ${v} vencido${v === 1 ? '' : 's'}` : ''}.` };
  }
  const eisFimJanela = q => { const d = new Date(); d.setDate(d.getDate() + EIS[q].d); d.setHours(18, 0, 0, 0); return d; };
  const eisAchar = id => ((TM.mz || {}).tarefas || []).find(x => x.id === id) || ((TM.av || {}).itens || []).find(x => x.id === id);
  function eisMoverPara(id, q) {
    const a = eisAchar(id); if (!a || !EIS[q]) return;
    const tarefa = !a.tipo;
    if (!tarefa && !a.podeMover) { $('#tm-msg').textContent = 'O prazo desta ação / providência só muda quem a abriu (ou o Diretor / CTA Administrador).'; return; }
    if (eisClassificar(tarefa ? mzTarefa(a) : a).q === q) return;
    const novo = eisFimJanela(q);
    a.quando = novo.toISOString(); desenharMatrizEis();
    eisMudar({ acao: 'prazo', id, quando: a.quando }, `Movida para ${EIS[q].ic} ${EIS[q].t}: prazo ${novo.toLocaleDateString('pt-BR')}.`, tarefa ? '/api/matriz' : '/api/avisos');
  }
  document.addEventListener('click', async e => {
    const t = e.target;
    const fil = t.closest('[data-eis-filtro]'); if (fil) { EIS_ST.filtro = fil.dataset.eisFiltro; document.querySelectorAll('[data-eis-filtro]').forEach(b => b.classList.toggle('ativa', b === fil)); desenharMatrizEis(); return; }
    const foco = t.closest('[data-eis-foco]'); if (foco) { const s = document.querySelector(`.eis-q.${foco.dataset.eisFoco}`); s?.scrollIntoView({ behavior: 'smooth', block: 'center' }); s?.classList.remove('pisca'); void s?.offsetWidth; s?.classList.add('pisca'); return; }
    const abrir = t.closest('[data-eis-abrir]'); if (abrir) { TM.aba = 'matriz'; desenharTeam(); setTimeout(() => document.querySelector(`[data-eis-foco="${abrir.dataset.eisAbrir}"]`)?.click(), 60); return; }
    const mv = t.closest('[data-eis-mover]');
    if (mv) {
      const a0 = eisAchar(mv.dataset.eisMover), a = a0.tipo ? a0 : mzTarefa(a0), k = eisClassificar(a);
      const v = await dialogo({ titulo: '↔️ Mover na matriz', texto: `<b>${esc(a.titulo)}</b><br><small>Agora: ${EIS[k.q].ic} ${EIS[k.q].t} (${esc(k.motivo)}). Ao mover, o prazo passa a ser o fim da janela escolhida.</small>`,
        botoes: [...['q1', 'q2', 'q3', 'q4'].filter(q => q !== k.q).map(q => [q, `${EIS[q].ic} ${EIS[q].t} · ${eisFimJanela(q).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`]), ['nao', 'Cancelar']] });
      if (v && v !== 'nao') eisMoverPara(a.id, v);
      return;
    }
    const pz = t.closest('[data-eis-prazo]');
    if (pz) {
      const a = eisAchar(pz.dataset.eisPrazo), url = a.tipo ? '/api/avisos' : '/api/matriz';
      const loc = a.quando ? new Date(new Date(a.quando).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
      const v = await dialogo({ titulo: a.tipo ? '📅 Prazo da ação / providência' : '📅 Prazo da tarefa', texto: esc(a.titulo), extra: `<input type="datetime-local" id="eis-prazo-in" class="eis-prazo-in" value="${loc}">`,
        botoes: [['nao', 'Cancelar'], ...(a.quando ? [['limpar', 'Remover prazo']] : []), ['sim', 'Salvar prazo', 'primario']] });
      const val = document.querySelector('#eis-prazo-in')?.value || '';
      if (v === 'sim' && val) eisMudar({ acao: 'prazo', id: a.id, quando: new Date(val).toISOString() }, 'Prazo atualizado.', url);
      else if (v === 'limpar') eisMudar({ acao: 'prazo', id: a.id, quando: '' }, 'Prazo removido.', url);
      return;
    }
    const nv = t.closest('[data-mz-nova]'); if (nv) return mzForm(null, nv.dataset.mzNova);
    const ed_ = t.closest('[data-mz-editar]'); if (ed_) return mzForm(eisAchar(ed_.dataset.mzEditar));
    const cc = t.closest('[data-mz-concluir]'); if (cc) { cc.disabled = true; return eisMudar({ acao: 'concluir', id: cc.dataset.mzConcluir }, '✅ Tarefa concluída.', '/api/matriz'); }
    const ra = t.closest('[data-mz-reabrir]'); if (ra) return eisMudar({ acao: 'reabrir', id: ra.dataset.mzReabrir }, 'Tarefa reaberta.', '/api/matriz');
    const ap = t.closest('[data-mz-apagar]');
    if (ap) { if (await dialogo({ titulo: 'Excluir tarefa', texto: 'Excluir esta tarefa da sua matriz?', botoes: [['nao', 'Não'], ['sim', 'Sim, excluir', 'perigo']] }) === 'sim') eisMudar({ acao: 'apagar', id: ap.dataset.mzApagar }, 'Tarefa excluída.', '/api/matriz'); return; }
    const card = t.closest('.eis-card');
    if (card && !t.closest('button, a, input')) card.classList.toggle('aberto');
  });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('eis-card')) { e.preventDefault(); e.target.classList.toggle('aberto'); } });
  document.addEventListener('input', e => { if (e.target.id === 'eis-busca') { EIS_ST.busca = e.target.value; desenharMatrizEis(); } });
  // arrastar e soltar entre quadrantes
  document.addEventListener('dragstart', e => { const c = e.target.closest?.('.eis-card[draggable="true"]'); if (!c) return; e.dataTransfer.setData('text/eis', c.dataset.eisId); e.dataTransfer.effectAllowed = 'move'; c.classList.add('arrastando'); document.querySelector('.eis-grade')?.classList.add('arrastando'); });
  document.addEventListener('dragend', () => { document.querySelectorAll('.arrastando, .eis-q.alvo').forEach(x => x.classList.remove('arrastando', 'alvo')); });
  document.addEventListener('dragover', e => { const q = e.target.closest?.('.eis-q'); if (!q || !e.dataTransfer.types.includes('text/eis')) return; e.preventDefault(); document.querySelectorAll('.eis-q.alvo').forEach(x => x !== q && x.classList.remove('alvo')); q.classList.add('alvo'); });
  document.addEventListener('drop', e => { const q = e.target.closest?.('.eis-q'); const id = e.dataTransfer.getData('text/eis'); if (!q || !id) return; e.preventDefault(); q.classList.remove('alvo'); eisMoverPara(id, q.dataset.eisQ); });
  function desenharMatrizTeam(box) {
    if (TM.mzVer) { MV.onde = 'team'; return MV.pessoa ? desenharMatrizAdm() : desenharMatrizesAdm(); }
    const vis = !!(TM.mz && TM.mz.visivel), eq = (TM.mz && TM.mz.equipe) || 0;
    box.innerHTML = `<div class="tav-cab eis-cab"><div><b>🎯 Matriz de Eisenhower</b><span>Controle individual: só você preenche. Suas tarefas separadas pelo prazo: 15, 30, 60 e 90 dias. Arraste um cartão para mudar o prazo.</span></div>
        <span class="mtz-acoes">${eq ? `<button type="button" class="btn-sec" data-mz-equipe>👥 Matrizes da equipe (${eq})</button>` : ''}<button type="button" class="btn-primario" data-mz-nova>📝 Nova tarefa</button></span></div>
      <label class="mz-visivel ${vis ? 'on' : ''}"><input type="checkbox" data-mz-visivel ${vis ? 'checked' : ''}><span><b>👁️ Autorizar visualização</b><small>${vis ? 'Seu superior imediato e quem está acima dele na hierarquia podem ver sua matriz (só leitura). Desmarque para voltar a ser só sua.' : 'Marque para que seu superior imediato e quem está acima dele na hierarquia possam ver sua matriz (só leitura).'}</small></span></label>
      ${htmlAlertasMz('matriz')}
      <div id="mz-form"></div>
      <div class="eis-barra">
        <input type="search" id="eis-busca" placeholder="🔎 Buscar na matriz…" value="${esc(EIS_ST.busca)}"></div>
      <div id="eis-box" class="eis">${htmlMatrizEis()}</div>`;
    eisPreencherFotos(box);
  }
  function formAvisoTeam(tipo, op = {}) {
    const A = op.av || TM.av, reu = tipo === 'reuniao' || tipo === 'curso', curso = tipo === 'curso', crits = A.criticidades || {};
    const alvo = op.alvo || '#tav-form', depois = op.depois || carregarTeam;
    const GRUPOS = [['diretor', 'Diretores'], ['gerente', 'Gerentes'], ['coordenador', 'Coordenadores'], ['supervisor', 'Supervisores'], ...(curso ? [['campo', 'Técnicos e campo']] : [])];
    const pessoas = (A.pessoas || []).filter(p => tmK(p.usuario) !== tmK(meuUsuario)).sort((a, b) => rankNivel(a.nivel) - rankNivel(b.nivel) || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
    const critHtml = ['2', '1', '0', 'extremo'].filter(c => crits[c] && (c !== 'extremo' || A.podeExtremo)).map(c => `<label class="tav-crit ${crits[c].nivel}">
        <input type="radio" name="tav-crit" value="${c}" ${c === '1' ? 'checked' : ''}><span class="tav-crit-t">${c === 'extremo' ? '🚨 Extrema urgência' : c + ' · ' + crits[c].nome}</span>
        <span class="tav-crit-d">${esc(crits[c].texto)}</span></label>`).join('');
    $(alvo).innerHTML = `<form class="tav-novo" id="tav-novo" autocomplete="off">
      <div class="tav-tit2">${curso ? '🏢 Novo curso pela Arpol' : reu ? '📅 Marcar reunião' : '🛠️ Abrir ação / providência'}</div>
      ${curso ? `<label class="tav-org">Organizador <input id="tav-org" maxlength="80" value="${esc(NOME || meuUsuario || '')}" required></label>` : ''}
      <input id="tav-titulo" maxlength="120" placeholder="${curso ? 'Nome do curso (ex.: NR-35 Trabalho em altura)' : reu ? 'Assunto da reunião' : 'Ocorrência (ex.: Chiller 2 parado — Hospital Central)'}" required>
      <textarea id="tav-texto" rows="2" maxlength="1500" placeholder="${curso ? 'Conteúdo, carga horária, o que levar (opcional)' : reu ? 'Pauta (opcional)' : 'Descrição da ocorrência'}"></textarea>
      <div class="tav-linha"><label>${reu ? 'Data e horário' : 'Prazo (opcional)'} <input type="datetime-local" id="tav-quando" ${reu ? 'required' : ''}></label>
        ${reu ? `<label>Local / link <input id="tav-local" maxlength="160" placeholder="Sala, endereço ou link da chamada"></label>` : '<label>Local <input id="tav-local" maxlength="160" placeholder="Contrato, cliente ou endereço"></label>'}</div>
      ${reu ? '' : `<div class="tav-crits">${critHtml}</div>`}
      <div class="tav-sel"><div class="tav-sel-cab"><b>Envolvidos</b> <span id="tav-cont">0 selecionados</span>
        <span class="tav-rapido">${GRUPOS.map(([n, r]) => `<button type="button" data-grupo="${n}">+ Todos ${r}</button>`).join('')}<button type="button" data-grupo="">Limpar</button></span></div>
        <input type="search" id="tav-busca" placeholder="Buscar pessoa…">
        <div class="tav-pessoas">${pessoas.map(p => `<label class="tav-pes" data-nivel="${p.nivel}"><input type="checkbox" value="${esc(p.usuario)}"><span>${esc(p.nome)}</span><small>${esc(TM.dados ? tmNivel(p.nivel) : nomeNivel(p.nivel))}</small></label>`).join('')}</div></div>
      <div class="tav-botoes"><button type="button" class="btn-sec" data-av-cancelar>Cancelar</button><button type="submit" class="btn-primario">${curso ? 'Publicar e avisar participantes' : reu ? 'Marcar e avisar' : 'Abrir ação / providência e avisar'}</button></div>
      <div id="tav-msg" class="mod-msg"></div></form>`;
    const f = $('#tav-novo'), cont = () => { $('#tav-cont').textContent = `${f.querySelectorAll('.tav-pes input:checked').length} selecionado(s)`; };
    f.addEventListener('change', cont);
    f.querySelector('.tav-rapido').addEventListener('click', e => { const b = e.target.closest('[data-grupo]'); if (!b) return;
      f.querySelectorAll('.tav-pes').forEach(l => { const i = l.querySelector('input'); if (!b.dataset.grupo) i.checked = false; else if (l.dataset.nivel === b.dataset.grupo || (b.dataset.grupo === 'campo' && rankNivel(l.dataset.nivel) >= 5)) i.checked = true; }); cont(); });
    $('#tav-busca').addEventListener('input', e => { const q = semAcento(e.target.value); f.querySelectorAll('.tav-pes').forEach(l => l.classList.toggle('oculto', q && !semAcento(l.textContent).includes(q))); });
    f.querySelector('[data-av-cancelar]').addEventListener('click', () => { $(alvo).innerHTML = ''; });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const para = [...f.querySelectorAll('.tav-pes input:checked')].map(i => i.value);
      const q = $('#tav-quando').value;
      const corpo = { acao: 'criar', tipo, organizador: curso ? $('#tav-org').value : undefined, titulo: $('#tav-titulo').value, texto: $('#tav-texto').value, local: $('#tav-local').value, quando: q ? new Date(q).toISOString() : '', para,
        criticidade: reu ? undefined : f.querySelector('input[name=tav-crit]:checked')?.value };
      try { await api('/api/avisos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); await depois(); const m = $(op.msg || '#tm-msg'); if (m) m.textContent = curso ? '✅ Curso publicado. Os participantes foram avisados.' : reu ? '✅ Reunião marcada. Os convidados foram avisados.' : '✅ Ação / Providência aberta. Os envolvidos foram avisados.'; }
      catch (er) { $('#tav-msg').textContent = er.message; }
    });
    f.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('#tav-titulo').focus();
  }
  document.addEventListener('click', async e => {
    const n = e.target.closest('[data-av-novo]'); if (n) return formAvisoTeam(n.dataset.avNovo);
    if (e.target.closest('[data-av-relatorio]')) {
      const modo = $('#tav-rel-dias').value, bt = e.target.closest('[data-av-relatorio]'), ver = bt.dataset.avRelatorio === 'ver';
      if (modo === 'ano') { const a = Number($('#tav-rel-ano').value); return relatorioChamados({ desde: new Date(a, 0, 1).getTime(), ate: new Date(a + 1, 0, 1).getTime() - 1, rotulo: 'ano de ' + a, arq: 'ano-' + a }, bt, ver); }
      if (modo === 'datas') {
        const de = $('#tav-rel-de').value, ate = $('#tav-rel-ate').value;
        if (!de || !ate) { $('#tm-msg').textContent = 'Escolha as duas datas (De e Até) no calendário.'; return; }
        const d1 = new Date(de + 'T00:00:00').getTime(), d2 = new Date(ate + 'T23:59:59').getTime();
        if (d2 < d1) { $('#tm-msg').textContent = 'A data "Até" precisa ser depois da data "De".'; return; }
        return relatorioChamados({ desde: d1, ate: d2, rotulo: 'período escolhido', arq: de + '_a_' + ate }, bt, ver);
      }
      const dias = Number(modo) || 30;
      return relatorioChamados({ desde: Date.now() - dias * 864e5, ate: Date.now(), rotulo: dias === 365 ? 'último ano' : dias === 180 ? 'últimos 6 meses' : 'últimos ' + dias + ' dias', arq: dias + 'dias' }, bt, ver);
    }
    const ap = e.target.closest('[data-av-apagar]');
    if (ap) {
      if (await dialogo({ titulo: 'Excluir registro', texto: 'Tem certeza que quer excluir?', botoes: [['nao', 'Não'], ['sim', 'Sim, excluir', 'perigo']] }) !== 'sim') return;
      try { await api('/api/avisos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'apagar', id: ap.dataset.avApagar }) }); $('#tm-msg').textContent = 'Registro excluído.'; carregarTeam(); }
      catch (er) { $('#tm-msg').textContent = er.message; }
      return;
    }
    const x = e.target.closest('[data-av-encerrar]'); if (!x) return;
    if (await dialogo({ titulo: 'Encerrar', texto: 'Encerrar e tirar o alerta de todos os envolvidos?', botoes: [['nao', 'Não'], ['sim', 'Sim, encerrar', 'perigo']] }) !== 'sim') return;
    try { await api('/api/avisos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'encerrar', id: x.dataset.avEncerrar }) }); carregarTeam(); }
    catch (er) { $('#tm-msg').textContent = er.message; }
  });
  // ---------- Relatório de chamados (PDF) do período escolhido ----------
  function carregarScript(urls) {
    return new Promise((ok, erro) => { let i = 0; const prox = () => { if (i >= urls.length) return erro(new Error('Não consegui baixar o gerador de PDF. Verifique a internet.'));
      const s = document.createElement('script'); s.src = urls[i++]; s.onload = ok; s.onerror = () => { s.remove(); prox(); }; document.head.appendChild(s); }; prox(); });
  }
  const imgDataUrl = src => fetch(src).then(r => r.blob()).then(b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); })).catch(() => null);
  // mostrar ano ou calendário conforme a escolha do período
  document.addEventListener('change', e => {
    if (e.target.id !== 'tav-rel-dias') return;
    $('#tav-rel-ano').classList.toggle('oculto', e.target.value !== 'ano');
    $('#tav-rel-datas').classList.toggle('oculto', e.target.value !== 'datas');
    if (e.target.value === 'datas' && !$('#tav-rel-de').value) {
      const hoje = new Date(), iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      $('#tav-rel-ate').value = iso(hoje); $('#tav-rel-de').value = iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
      try { $('#tav-rel-de').showPicker(); } catch {}
    }
  });
  async function relatorioChamados(per, botao, ver = false) {
    const msg = $('#tm-msg'); const txtBtn = botao ? botao.textContent : '';
    try {
      if (botao) { botao.disabled = true; botao.textContent = 'Gerando…'; }
      if (!window.jspdf) await carregarScript(['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', 'https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js']);
      const { desde, ate } = per;
      const lista = ((TM.av || {}).itens || []).filter(a => a.tipo === 'chamado' && Date.parse(a.criadoEm) >= desde && Date.parse(a.criadoEm) <= ate).sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm)));
      const { jsPDF } = window.jspdf; const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      const W = 210, M = 14; let y = 0;
      const dt = s => s ? new Date(s).toLocaleDateString('pt-BR') : '—';
      const dtH = s => s ? new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
      const horas = ms => { const h = ms / 36e5; return h < 24 ? `${Math.max(1, Math.round(h))} h` : `${(h / 24).toFixed(1).replace('.', ',')} dias`; };
      const COR = { extremo: [139, 30, 45], vermelho: [224, 71, 60], amarelo: [232, 184, 0], verde: [34, 163, 90] };
      const ROT = { extremo: 'Extrema urgência', vermelho: '0 · Crítico', amarelo: '1 · Regular', verde: '2 · Mínimo' };
      // cabeçalho
      const cab = () => {
        pdf.setFillColor(40, 56, 144); pdf.rect(0, 0, W, 26, 'F'); pdf.setFillColor(255, 206, 7); pdf.rect(0, 26, W, 1.5, 'F');
        if (logo) try { pdf.addImage(logo, 'PNG', M, 5, 32, 16); } catch {}
        pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text('Relatório de ações / providências', logo ? M + 38 : M, 12);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5);
        pdf.text(`CTA Team · Central Técnica Arpol · ${dt(desde)} a ${dt(Math.min(ate, Date.now()))} (${per.rotulo})`, logo ? M + 38 : M, 18.5);
        y = 36; pdf.setTextColor(29, 36, 51);
      };
      const logo = await imgDataUrl('assets/arpol-logo-branco.png');
      cab();
      // indicadores
      const fech = lista.filter(a => a.encerrado), abertos = lista.length - fech.length;
      const tempos = fech.filter(a => a.encerradoEm).map(a => Date.parse(a.encerradoEm) - Date.parse(a.criadoEm)).filter(x => x >= 0);
      const medio = tempos.length ? horas(tempos.reduce((s, x) => s + x, 0) / tempos.length) : '—';
      const totCi = lista.reduce((s, a) => s + (a.total || 0), 0), ci = lista.reduce((s, a) => s + (a.cientes || 0), 0);
      const kpis = [['Ações / Providências no período', lista.length], ['Encerradas', fech.length], ['Ainda abertas', abertos], ['Tempo médio até encerrar', medio], ['Ciência dos envolvidos', totCi ? Math.round(ci * 100 / totCi) + '%' : '—']];
      const kw = (W - 2 * M - 4 * 3) / 5;
      kpis.forEach(([r, v], i) => { const x = M + i * (kw + 3);
        pdf.setDrawColor(220, 226, 238); pdf.setFillColor(246, 248, 252); pdf.roundedRect(x, y, kw, 20, 2, 2, 'FD');
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.setTextColor(40, 56, 144); pdf.text(String(v), x + 3, y + 9);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(93, 101, 119); pdf.text(pdf.splitTextToSize(r, kw - 5), x + 3, y + 14); });
      y += 28;
      // por criticidade (barras)
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(40, 56, 144); pdf.text('Por criticidade', M, y); y += 5;
      const maxC = Math.max(1, ...Object.keys(ROT).map(nv => lista.filter(a => a.nivel === nv).length));
      for (const nv of ['extremo', 'vermelho', 'amarelo', 'verde']) {
        const n = lista.filter(a => a.nivel === nv).length, nf = lista.filter(a => a.nivel === nv && a.encerrado).length;
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(29, 36, 51); pdf.text(ROT[nv], M, y + 3.5);
        pdf.setFillColor(236, 240, 247); pdf.rect(M + 38, y, 110, 5, 'F');
        if (n) { pdf.setFillColor(...COR[nv]); pdf.rect(M + 38, y, Math.max(2, 110 * n / maxC), 5, 'F'); }
        pdf.text(`${n} (${nf} encerrado${nf === 1 ? '' : 's'})`, M + 152, y + 3.5); y += 8;
      }
      y += 4;
      // quem abriu
      const porQuem = {}; for (const a of lista) { const q = a.de?.nome || '—'; porQuem[q] = (porQuem[q] || 0) + 1; }
      const qs = Object.entries(porQuem).sort((a, b) => b[1] - a[1]).slice(0, 6);
      if (qs.length) { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(40, 56, 144); pdf.text('Quem mais abriu ações / providências', M, y); y += 5;
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(29, 36, 51); pdf.text(qs.map(([n, v]) => `${n}: ${v}`).join('   ·   '), M, y); y += 9; }
      // tabela
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(40, 56, 144); pdf.text('Ações / Providências do período', M, y); y += 4;
      const cols = [['Aberto em', 24], ['Ação / Providência', 62], ['Criticidade', 26], ['Aberto por', 30], ['Situação', 22], ['Ciente', 18]];
      const linhaCab = () => { let x = M; pdf.setFillColor(40, 56, 144); pdf.rect(M, y, W - 2 * M, 7, 'F'); pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5);
        for (const [t, w] of cols) { pdf.text(t, x + 2, y + 4.8); x += w; } y += 7; };
      linhaCab();
      if (!lista.length) { pdf.setTextColor(93, 101, 119); pdf.setFont('helvetica', 'italic'); pdf.setFontSize(9.5); pdf.text('Nenhuma ação / providência aberta neste período.', M + 2, y + 6); y += 10; }
      pdf.setFont('helvetica', 'normal');
      lista.forEach((a, i) => {
        const tit = pdf.splitTextToSize(a.titulo + (a.texto ? ' — ' + a.texto : ''), cols[1][1] - 4).slice(0, 3);
        const sit = a.encerrado ? `Encerrado ${dt(a.encerradoEm)}` : 'Aberto';
        const h = Math.max(7, tit.length * 3.8 + 3);
        if (y + h > 282) { pdf.addPage(); cab(); linhaCab(); pdf.setFont('helvetica', 'normal'); }
        if (i % 2) { pdf.setFillColor(246, 248, 252); pdf.rect(M, y, W - 2 * M, h, 'F'); }
        pdf.setFillColor(...(COR[a.nivel] || [150, 150, 150])); pdf.rect(M, y, 1.2, h, 'F');
        pdf.setTextColor(29, 36, 51); pdf.setFontSize(8.3); let x = M;
        const cel = [dtH(a.criadoEm), tit, ROT[a.nivel] || '', a.de?.nome || '', pdf.splitTextToSize(sit, cols[4][1] - 3), `${a.cientes}/${a.total}`];
        cel.forEach((c, j) => { pdf.text(c, x + 2, y + 4.5); x += cols[j][1]; });
        y += h;
      });
      // rodapé
      const n = pdf.getNumberOfPages();
      for (let p = 1; p <= n; p++) { pdf.setPage(p); pdf.setFontSize(7.5); pdf.setTextColor(140, 147, 160);
        pdf.text(`Gerado em ${dtH(Date.now())} por ${NOME || meuUsuario} · CTA – Central Técnica Arpol`, M, 292); pdf.text(`${p}/${n}`, W - M, 292, { align: 'right' }); }
      const nomeArq = `CTA-relatorio-providencias-${per.arq}-${new Date().toISOString().slice(0, 10)}.pdf`;
      if (ver && !NATIVO) {
        // visualizar na tela, sem baixar (dá para baixar de lá se quiser)
        const url = pdf.output('bloburl');
        $('#pdfv-frame').src = url; $('#pdfv-titulo').textContent = `📄 Relatório de ações / providências · ${per.rotulo}`;
        $('#pdfv-baixar').onclick = () => pdf.save(nomeArq);
        $('#modal-pdfv').classList.remove('oculto');
        msg.textContent = `Visualizando: ${lista.length} ${lista.length === 1 ? 'ação / providência' : 'ações / providências'} no período.`;
        return;
      }
      if (NATIVO && cap?.Plugins?.Filesystem && cap?.Plugins?.Share) {
        const b64 = pdf.output('datauristring').split(',')[1];
        const w = await cap.Plugins.Filesystem.writeFile({ path: nomeArq, data: b64, directory: 'CACHE' });
        await cap.Plugins.Share.share({ title: 'Relatório de ações / providências', files: [w.uri], dialogTitle: 'Salvar ou enviar o relatório' });
      } else pdf.save(nomeArq);
      msg.textContent = `Relatório gerado: ${lista.length} ${lista.length === 1 ? 'ação / providência' : 'ações / providências'} no período.`;
    } catch (e) { msg.textContent = e.message; }
    finally { if (botao) { botao.disabled = false; botao.textContent = txtBtn; } }
  }
  const chipsNomes = (lista, vazio) => lista.length ? lista.map(n => `<span class="tm-chip">${esc(n)}</span>`).join('') : `<span class="tm-nada">${vazio}</span>`;
  // ---------- CTA TEAM · Dashboard: indicadores e gráficos da equipe visível ----------
  function htmlDashboardTeam() {
    const d = TM.dados, eu = tmK(d.eu.usuario);
    const outros = d.pessoas.filter(p => tmK(p.usuario) !== eu && !['admin', 'cliente'].includes(p.nivel));
    const campo = outros.filter(p => tmCampo(p.nivel));
    const alocados = new Set(d.contratos.flatMap(c => c.tecnicos.map(tmK)));
    const comContrato = campo.filter(p => alocados.has(tmK(p.usuario))).length, semContrato = campo.length - comContrato;
    const online = outros.filter(p => p.online).length;
    const semana = Date.now() - 7 * 864e5;
    const ativos7 = outros.filter(p => p.ultimoAcesso && Date.parse(p.ultimoAcesso) > semana).length;
    const nunca = outros.filter(p => !p.ultimoAcesso).length;
    const sups = outros.filter(p => p.nivel === 'supervisor');
    const semChefe = outros.filter(p => p.nivel !== 'admin' && !p.superior);
    const pct = (a, b) => b ? Math.round(a * 100 / b) : 0;
    const kpi = (ic, valor, rot, det) => `<div class="tmd-kpi"><div class="tmd-kpi-ic">${ic}</div><div><div class="tmd-kpi-v">${valor}</div><div class="tmd-kpi-r">${rot}</div>${det ? `<div class="tmd-kpi-d">${det}</div>` : ''}</div></div>`;
    // barras horizontais de uma cor só (magnitude); dica ao passar o mouse em cada barra
    const barras = (itens, unid) => {
      if (!itens.length) return '<div class="tm-nada">Sem dados ainda.</div>';
      const max = Math.max(1, ...itens.map(i => i[1]));
      return '<div class="tmd-barras">' + itens.map(([rot, v, extra]) => `<div class="tmd-barra" title="${esc(rot)}: ${v} ${unid}${extra ? ' · ' + esc(extra) : ''}">
        <span class="tmd-barra-r">${esc(rot)}</span><span class="tmd-barra-t"><i style="width:${Math.max(v ? 3 : 0, v * 100 / max)}%"></i></span><b>${v}</b></div>`).join('') + '</div>';
    };
    // rosca: alocados em contrato x Cobertura de Férias
    const rosca = (a, b) => {
      const tot = a + b, r = 52, C = 2 * Math.PI * r, fa = tot ? a / tot : 0;
      return `<div class="tmd-rosca"><svg viewBox="0 0 140 140" role="img" aria-label="${a} alocados e ${b} em Cobertura de Férias">
        <circle cx="70" cy="70" r="${r}" class="tmd-r-fundo"><title>Cobertura de Férias: ${b}</title></circle>
        ${a ? `<circle cx="70" cy="70" r="${r}" class="tmd-r-val" stroke-dasharray="${Math.max(0, C * fa - (b ? 3 : 0))} ${C}" transform="rotate(-90 70 70)"><title>Em contrato: ${a}</title></circle>` : ''}
        <text x="70" y="68" class="tmd-r-num">${pct(a, tot)}%</text><text x="70" y="88" class="tmd-r-rot">alocados</text></svg>
        <div class="tmd-leg"><div><i class="tmd-l-val"></i>Em contrato <b>${a}</b></div><div><i class="tmd-l-fundo"></i>Cobertura de Férias <b>${b}</b></div></div></div>`;
    };
    const ordemNiveis = ['diretor', 'gerente', 'coordenador', 'supervisor', ...(d.campo || [])];
    const porNivel = ordemNiveis.map(n => [tmNivel(n), outros.filter(p => p.nivel === n).length]).filter(x => x[1]);
    // Por supervisor: quem está alocado em contrato e quem está disponível na Cobertura de Férias
    const porSup = sups.map(sp => {
      const eq = tmFilhos(sp.usuario).filter(p => tmCampo(p.nivel)).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
      return { sup: sp, aloc: eq.filter(p => alocados.has(tmK(p.usuario))), cob: eq.filter(p => !alocados.has(tmK(p.usuario))), cts: tmContratosDe(sp.usuario).length };
    }).sort((a, b) => (b.aloc.length + b.cob.length) - (a.aloc.length + a.cob.length));
    const maxSup = Math.max(1, ...porSup.map(x => x.aloc.length + x.cob.length));
    const nomes = l => l.map(p => esc(p.nome || p.usuario)).join(', ');
    const htmlPorSup = porSup.length ? `<div class="tmd-leg tmd-leg-linha"><div><i class="tmd-l-val"></i>Em contrato</div><div><i class="tmd-l-cob"></i>Cobertura de Férias</div></div>
      <div class="tmd-sups">` + porSup.map(x => `<details class="tmd-sup">
        <summary title="${esc(x.sup.nome || x.sup.usuario)}: ${x.aloc.length} em contrato, ${x.cob.length} em Cobertura de Férias">
          <span class="tmd-barra-r"><b>${esc(x.sup.nome || x.sup.usuario)}</b></span>
          <span class="tmd-pilha">${x.aloc.length ? `<i class="v" style="width:${x.aloc.length * 100 / maxSup}%"></i>` : ''}${x.cob.length ? `<i class="c" style="width:${x.cob.length * 100 / maxSup}%"></i>` : ''}</span>
          <span class="tmd-sup-n">${x.aloc.length} · ${x.cob.length}</span>
        </summary>
        <div class="tmd-sup-corpo">
          <div><span class="tmd-tag v">Em contrato (${x.aloc.length})</span> ${x.aloc.length ? nomes(x.aloc) : '<span class="tm-nada">ninguém</span>'}</div>
          <div><span class="tmd-tag c">Cobertura de Férias (${x.cob.length})</span> ${x.cob.length ? nomes(x.cob) : '<span class="tm-nada">ninguém disponível</span>'}</div>
          <div class="tmd-sup-ct">${x.cts} contrato${x.cts === 1 ? '' : 's'}</div>
        </div></details>`).join('') + '</div><div class="tmd-dica">Toque no supervisor para ver os nomes.</div>' : '';
    const porContrato = d.contratos.map(c => [c.nome, c.tecnicos.length, `Supervisor${tmDonos(c).length > 1 ? 'es' : ''}: ` + juntarNomes(tmDonos(c).map(tmNome))]).sort((a, b) => b[1] - a[1]).slice(0, 12);
    const topAcessos = [...outros].sort((a, b) => (b.acessos || 0) - (a.acessos || 0)).slice(0, 8).map(p => [p.nome || p.usuario, p.acessos || 0, tmNivel(p.nivel)]);
    const cartao = (tit, corpo, largo) => `<div class="tmd-card${largo ? ' largo' : ''}"><div class="tmd-card-t">${tit}</div>${corpo}</div>`;
    const alertas = [
      sups.filter(s => !tmContratosDe(s.usuario).length).length ? `<li>📄 <b>${sups.filter(s => !tmContratosDe(s.usuario).length).length}</b> supervisor(es) sem contrato</li>` : '',
      semChefe.length ? `<li>🧭 <b>${semChefe.length}</b> sem superior imediato: ${semChefe.slice(0, 6).map(p => esc(p.nome || p.usuario)).join(', ')}${semChefe.length > 6 ? '…' : ''}</li>` : '',
      nunca ? `<li>🔑 <b>${nunca}</b> ${nunca === 1 ? 'cadastro ainda não acessou' : 'cadastros ainda não acessaram'} o CTA</li>` : '',
    ].filter(Boolean).join('');
    // ---- Chamados no dashboard ----
    const chs = ((TM.av || {}).itens || []).filter(a => a.tipo === 'chamado');
    const abertos = chs.filter(a => !a.encerrado), fechadosCh = chs.filter(a => a.encerrado);
    const CRIT = [['extremo', '🚨 Extrema urgência'], ['vermelho', '0 · Crítico'], ['amarelo', '1 · Regular'], ['verde', '2 · Mínimo']];
    const porCrit = CRIT.map(([nv, rot]) => [rot, abertos.filter(a => a.nivel === nv).length, nv]);
    const semCiente = abertos.filter(a => a.cientes < a.total).length;
    const F = { extremo: 4, vermelho: 3, amarelo: 2, verde: 1 };
    const listaAb = [...abertos].sort((a, b) => (F[b.nivel] - F[a.nivel]) || String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 6);
    const htmlChamados = `<div class="tmd-ch">
        <div class="tmd-ch-crit">${porCrit.map(([rot, v, nv]) => `<div class="tmd-ch-c ${nv}" title="${esc(rot)}: ${v} aberta(s)"><b>${v}</b><span>${esc(rot)}</span></div>`).join('')}</div>
        ${listaAb.length ? `<div class="tmd-ch-lista">${listaAb.map(a => `<div class="tmd-ch-l ${a.nivel}"><span class="tmd-ch-dot"></span><span class="tmd-ch-t"><b>${esc(a.titulo)}</b><small>por ${esc(a.de?.nome || '')} · ${new Date(a.criadoEm).toLocaleDateString('pt-BR')}</small></span><span class="tmd-ch-ci" title="Cientes">${a.cientes}/${a.total} ✓</span></div>`).join('')}</div>`
          : '<div class="tm-nada">✅ Nenhuma ação / providência aberta.</div>'}
        <button type="button" class="btn-mini tmd-ch-ir" data-tm-ir="chamados">Ver todas as ações / providências →</button></div>`;
    return `<div class="tmd">
      <div class="tmd-kpis">
        ${kpi('🛠️', abertos.length, 'Ações / Providências abertas', `${semCiente} sem ciente`)}
        ${kpi('👥', outros.length, 'Pessoas na equipe', `${sups.length} supervisor${sups.length === 1 ? '' : 'es'} · ${campo.length} de campo`)}
        ${kpi('<span class="tmd-on"></span>', online, 'Online agora', `${pct(online, outros.length)}% da equipe`)}
        ${kpi('📄', d.contratos.length, 'Contratos', `${d.contratos.reduce((s, c) => s + c.tecnicos.length, 0)} alocações`)}
        ${kpi('✅', pct(comContrato, campo.length) + '%', 'Campo alocado', `${comContrato} de ${campo.length}`)}
        ${kpi('🏖️', semContrato, 'Cobertura de Férias', 'disponíveis')}
        ${kpi('📅', ativos7, 'Ativos em 7 dias', `${nunca} nunca acessaram`)}
      </div>
      <div class="tmd-grade">
        ${cartao('🛠️ Ações / Providências abertas por criticidade', htmlChamados, true)}
        ${(d.abasTeam || []).includes('matriz') ? cartao('🎯 Matriz de Eisenhower', htmlEisMini(eisItens())) : ''}
        ${cartao('Alocação do pessoal de campo', rosca(comContrato, semContrato))}
        ${cartao('Equipe por nível', barras(porNivel, 'pessoas'))}
        ${porSup.length ? cartao('Alocados × Cobertura de Férias por supervisor', htmlPorSup, true) : ''}
        ${porContrato.length ? cartao('Técnicos por contrato', barras(porContrato, 'técnicos')) : ''}
        ${cartao('Quem mais acessa o CTA', barras(topAcessos, 'acessos'))}
        ${cartao('Pontos de atenção', alertas ? `<ul class="tmd-alertas">${alertas}</ul>` : '<div class="tm-nada">✅ Tudo em ordem.</div>')}
      </div></div>`;
  }
  function htmlEisMini(abertos) {
    const n = { q1: 0, q2: 0, q3: 0, q4: 0 }; for (const a of abertos) n[eisClassificar(a).q]++;
    return `<div class="eis-mini">
      ${['q1', 'q2', 'q3', 'q4'].map(q => `<button type="button" class="eis-mini-q ${q}" data-eis-abrir="${q}" title="${EIS[q].dica}"><b>${n[q]}</b><span>${EIS[q].ic} ${EIS[q].t}</span><small>${EIS[q].s}</small></button>`).join('')}</div>
      <button type="button" class="btn-mini tmd-ch-ir" data-eis-abrir="q1">Abrir a Matriz de Eisenhower →</button>`;
  }
  // PCs do contrato: vêm do cadastro de PCs (nada digitado no contrato); a busca de contratos também acha pelo número da PC
  const tmPcsTxt = c => (c.pcs || []).length ? (c.pcs || []).map(p => `<span class="chip-mod marcado" title="${esc(p.status || '')}${p.dupla ? ' · vale para 2 contratos' : ''}">${esc(p.numero)}${p.status && p.status !== 'Aberta' ? ' · ' + esc(p.status) : ''}${p.dupla ? ' ⇄' : ''}</span>`).join('') : '<span class="tm-vazio-mini">nenhuma PC ligada</span>';
  function tmCartoesContratos(lista, pode) {
    const q = semAcento(TM.bc || '').trim(), dig = (TM.bc || '').replace(/\D/g, '').replace(/^0+/, '');
    const ok = c => !q || semAcento([c.nome, c.cliente, c.local].join(' ')).includes(q) || (dig.length >= 3 && (c.pcs || []).some(p => String(p.numero).replace(/\D/g, '').replace(/^0+/, '').includes(dig))) || (c.pcs || []).some(p => semAcento(p.numero).includes(q));
    const v = lista.filter(ok);
    return v.length ? '<div class="tm-grade">' + v.map(c => `<div class="tm-card"><div class="tm-t">📄 ${esc(c.nome)}</div>
        <div class="tm-l">${c.cliente ? '<b>Cliente:</b> ' + esc(c.cliente) : ''}${c.local ? `<br><b>Local:</b> ${esc(c.local)}` : ''}</div>
        <div class="tm-l"><b>Supervisor${tmDonos(c).length > 1 ? 'es' : ''}:</b> ${esc(juntarNomes(tmDonos(c).map(tmNome)))}</div>
        <div class="tm-l"><b>PCs (${(c.pcs || []).length}):</b></div><div class="tm-chips">${tmPcsTxt(c)}</div>
        <div class="tm-l"><b>Equipe (${c.tecnicos.length}):</b></div><div class="tm-chips">${chipsNomes(c.tecnicos.map(tmNome), 'nenhum técnico alocado')}</div>
        ${c.obs ? `<div class="tm-obs">${esc(c.obs)}</div>` : ''}
        ${pode ? `<div class="tm-acoes"><button type="button" class="btn-sec" data-tm-editar="${esc(c.id)}">✏️ Editar</button><button type="button" class="btn-sec perigo" data-tm-apagar="${esc(c.id)}">🗑️</button></div>` : ''}</div>`).join('') + '</div>'
      : `<div class="tm-vazio">${q ? 'Nenhum contrato encontrado para essa busca (nome, cliente, local ou número de PC).' : 'Nenhum contrato cadastrado ainda. Toque em <b>+ Novo contrato</b>.'}</div>`;
  }
  function htmlContratos() {
    const d = TM.dados, eu = d.eu.usuario;
    const lista = tmAdmin() ? d.contratos : d.contratos.filter(c => tmDonos(c).some(x => tmK(x) === tmK(eu)));
    const pode = ['admin', 'supervisor', 'coordenador', 'gerente', 'diretor'].includes(d.eu.nivel);
    TM.listaCt = lista; TM.podeCt = pode;
    return `<div class="tm-barra"><span class="tm-cont">${tmAdmin() ? 'Todos os contratos' : 'Contratos sob sua supervisão'}</span>${pode ? '<button type="button" class="btn-primario" data-tm-novo>+ Novo contrato</button>' : ''}</div>
      <div class="tm-busca"><input id="tm-bc" type="search" class="tm-busca-campo" placeholder="Buscar contrato por nome, cliente, local ou número da PC..." autocomplete="off" aria-label="Buscar contrato" value="${esc(TM.bc || '')}"></div>
      <div id="tm-lista-ct">${tmCartoesContratos(lista, pode)}</div>`;
  }
  function htmlEquipe() {
    const d = TM.dados;
    const sups = tmAdmin() ? d.pessoas.filter(p => p.nivel === 'supervisor') : [d.eu];
    const card = p => { const cts = d.contratos.filter(c => c.tecnicos.some(t => tmK(t) === tmK(p.usuario))).map(c => c.nome);
      return `<div class="tm-card pessoa"><div class="tm-t">👷 ${esc(p.nome)}</div><div class="tm-l">${esc(p.usuario)} · ${esc(tmNivel(p.nivel))}</div><div class="tm-l"><b>Contratos:</b></div><div class="tm-chips">${chipsNomes(cts, 'Cobertura de Férias')}</div></div>`; };
    let html = '';
    for (const s of sups) {
      const eq = tmFilhos(s.usuario).filter(p => tmCampo(p.nivel));
      html += `${tmAdmin() ? `<h4 class="tm-grupo">Supervisor: ${esc(s.nome || s.usuario)}</h4>` : ''}` + (eq.length ? `<div class="tm-grade">${eq.map(card).join('')}</div>` : `<div class="tm-vazio">Nenhum técnico tem ${tmAdmin() ? 'este supervisor' : 'você'} como superior imediato. O CTA Administrador define isso em <b>Painel do CTA Administrador › Cadastros</b>.</div>`);
    }
    if (tmAdmin()) {
      const soltos = d.pessoas.filter(p => tmCampo(p.nivel) && !sups.some(s => tmK(s.usuario) === tmK(p.superior)));
      if (soltos.length) html += `<h4 class="tm-grupo">Técnicos sem supervisor</h4><div class="tm-grade">${soltos.map(card).join('')}</div>`;
      if (!sups.length && !soltos.length) html = '<div class="tm-vazio">Nenhum técnico cadastrado.</div>';
    }
    return html;
  }
  // Coordenação / Gerência: uma linha recolhida por pessoa (sempre com o nível escrito);
  // ao abrir, mostra toda a hierarquia abaixo dela em cadeias: Lucas (Coordenador) › Thiago (Supervisor) › Francisco (Técnico)
  const TM_ICONE = { gerente: '🏢', coordenador: '🧭', supervisor: '🧑‍🔧' };
  function tmCadeias(login, visto = new Set()) {
    const k = tmK(login); if (visto.has(k)) return [[]]; visto.add(k);
    const filhos = tmFilhos(login);
    if (!filhos.length) return [[]];
    return filhos.flatMap(f => tmCadeias(f.usuario, new Set(visto)).map(c => [f, ...c]));
  }
  const tmNomeNivel = p => `<span class="tm-elo"><b>${esc(p.nome || p.usuario)}</b> <i class="tm-nv nv-${esc(p.nivel)}">${esc(tmNivel(p.nivel))}</i></span>`;
  function htmlPessoasNivel(nivel) {
    const d = TM.dados;
    // quem está neste nível (o servidor já manda só a própria pessoa e quem está abaixo dela; o administrador vê todos)
    const lista = d.pessoas.filter(p => p.nivel === nivel).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
    const titulo = tmNivel(nivel).toLowerCase();
    if (!lista.length) return `<div class="tm-vazio">Nenhum ${titulo} cadastrado${tmAdmin() ? '' : ' na sua equipe'}. O CTA Administrador define o nível e o superior imediato em <b>Painel do CTA Administrador › Cadastros</b>.</div>`;
    TM.abertos = TM.abertos || new Set();
    const plural = { diretor: 'Diretores', gerente: 'Gerentes', coordenador: 'Coordenadores', supervisor: 'Supervisores' }[nivel] || tmNivel(nivel);
    // Árvore recuada: cada pessoa em negrito com "v" para abrir; quem está abaixo aparece recuado logo embaixo.
    // Primeiro quem tem equipe (supervisores, coordenadores…), depois um espaço e quem é de campo.
    const no = (q, prof, visto) => {
      const k = tmK(q.usuario); if (visto.has(k)) return ''; const vis = new Set(visto).add(k);
      const filhos = tmFilhos(q.usuario).sort((x, y) => String(x.nome).localeCompare(String(y.nome), 'pt-BR'));
      const comEquipe = filhos.filter(f => !tmCampo(f.nivel)), campo = filhos.filter(f => tmCampo(f.nivel));
      const aberto = TM.abertos.has(k);
      const cab = `<div class="tm-arv-linha${filhos.length ? ' tem' : ''}" ${filhos.length ? `data-tm-hier="${esc(q.usuario)}"` : ''}>
          <span class="tm-av nv-${esc(q.nivel)}">${esc(String(q.nome || q.usuario).trim().charAt(0).toUpperCase())}</span>
          <span class="tm-arv-nome">${esc(q.nome || q.usuario)}</span>
          ${!prof && filhos.length ? `<span class="tm-arv-qtd">${filhos.length} na equipe</span>` : ''}
          ${filhos.length ? '<svg viewBox="0 0 24 24" class="tm-hier-seta"><path d="M6 9l6 6 6-6"/></svg>' : ''}
          ${prof ? `<i class="tm-arv-nv">${esc(tmNivel(q.nivel))}</i>` : ''}
        </div>`;
      if (!filhos.length) return `<div class="tm-arv-no folha">${cab}</div>`;
      const PLURAL = { diretor: 'Diretores', gerente: 'Gerentes', coordenador: 'Coordenadores', supervisor: 'Supervisores' };
      const rotulo = prof === 0 && comEquipe.length ? `<div class="tm-arv-grupo">${PLURAL[comEquipe[0].nivel] || ''}</div>` : '';
      const sub = rotulo + comEquipe.map(f => no(f, prof + 1, vis)).join('')
        + (campo.length ? `<div class="tm-arv-campo${comEquipe.length ? ' sep' : ''}">${prof === 0 ? '<div class="tm-arv-grupo">Equipe</div>' : ''}${campo.map(f => no(f, prof + 1, vis)).join('')}</div>` : '');
      return `<div class="tm-arv-no ${aberto ? 'aberto' : ''}">${cab}<div class="tm-arv-filhos">${sub}</div></div>`;
    };
    return `<div class="tm-arv"><div class="tm-arv-titulo">${plural} <span>· ${lista.length} · toque no nome para abrir a equipe</span></div>`
      + lista.map(p => no(p, 0, new Set())).join('') + '</div>';
  }
  // Busca da equipe alocada (Editar contrato): só esconde/mostra as caixas; as marcações ficam sempre no formulário e vão no Salvar
  function filtrarEquipeContrato() {
    const raiz = $('#dlg-extra'); if (!raiz) return;
    const campo = raiz.querySelector('#tc-busca'); if (!campo) return;
    const q = semAcento(campo.value).trim();
    const chips = [...raiz.querySelectorAll('.tm-tecs .chip-mod')];
    let achou = 0;
    for (const ch of chips) { const ok = !q || semAcento(ch.dataset.busca || ch.textContent).includes(q); ch.hidden = !ok; if (ok) achou++; }
    const marcados = chips.filter(ch => ch.querySelector('input').checked).length;
    raiz.querySelector('#tc-busca-x').hidden = !campo.value;
    raiz.querySelector('#tc-busca-vazio').hidden = !(q && !achou);
    raiz.querySelector('#tc-busca-info').textContent = `${marcados} alocado${marcados === 1 ? '' : 's'}` + (q ? ` · ${achou} pessoa${achou === 1 ? '' : 's'} encontrada${achou === 1 ? '' : 's'}` : '');
  }
  function ligarBuscaEquipeContrato() {
    const campo = $('#dlg-extra #tc-busca'); if (!campo) return;
    campo.addEventListener('input', filtrarEquipeContrato);
    campo.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    $('#dlg-extra #tc-busca-x').addEventListener('click', () => { campo.value = ''; filtrarEquipeContrato(); campo.focus(); });
    filtrarEquipeContrato();
  }
  // PCs do contrato no diálogo de edição: cada ação grava na hora no cadastro de PCs (o servidor confere quem pode); nada é copiado para o contrato
  function ligarPcsContrato(c) {
    const box = $('#dlg-extra #tc-pcs-lista'), msg = $('#dlg-extra #tc-pc-msg'); if (!box) return;
    const oid = 't:' + c.id, ST = ['Aberta', 'Em execução', 'Aguardando material', 'Concluída', 'Cancelada'], pode = !!c.podePcs;
    const desenhar = () => { box.innerHTML = (c.pcs || []).length ? c.pcs.map(p => `<div class="tm-pc-lin" data-pc="${esc(p.id)}"><b>${esc(p.numero)}</b>${p.dupla ? ' <span class="sutil">(vale para 2 contratos)</span>' : ''}
        ${pode ? `<select data-pc-st>${ST.map(x => `<option${x === p.status ? ' selected' : ''}>${x}</option>`).join('')}</select><button type="button" class="btn-sec perigo" data-pc-rem title="Remover o vínculo desta PC com o contrato">🗑️</button>` : `<span class="sutil">${esc(p.status)}</span>`}</div>`).join('') : '<div class="tm-vazio-mini">nenhuma PC ligada</div>'; };
    const atualizar = async () => { const r = await api('/api/pcs'); c.pcs = r.pcs.filter(p => p.contratos.some(x => x.id === oid)); desenhar(); };
    const post = async (rota, corpo) => { msg.textContent = ''; try { await api(rota, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); await atualizar(); } catch (e) { msg.textContent = e.message; await atualizar().catch(() => {}); } };
    desenhar();
    $('#dlg-extra #tc-pc-add')?.addEventListener('click', async () => { const i = $('#dlg-extra #tc-pc-num'); if (!i.value.trim()) return; await post('/api/pcs/criar', { numero: i.value, contratos: [oid] }); i.value = ''; });
    box.addEventListener('change', ev => { const s = ev.target.closest('[data-pc-st]'); if (s) post('/api/pcs/editar', { pc: s.closest('[data-pc]').dataset.pc, status: s.value }); });
    box.addEventListener('click', async ev => { const b = ev.target.closest('[data-pc-rem]'); if (!b) return; const n = b.closest('[data-pc]').querySelector('b').textContent;
      if (confirm(`Remover o vínculo da PC ${n} com este contrato? A PC continua cadastrada e fica como pendência.`)) post('/api/pcs/desvincular', { pc: b.closest('[data-pc]').dataset.pc, contrato: oid }); });
  }
  async function editarContrato(id) {
    const d = TM.dados, c = id ? d.contratos.find(x => x.id === id) : { nome: '', cliente: '', local: '', supervisor: d.eu.nivel === 'supervisor' ? d.eu.usuario : '', tecnicos: [], obs: '' };
    if (!c) return;
    const sups = tmAdmin() ? d.pessoas.filter(p => p.nivel === 'supervisor') : d.pessoas.filter(p => p.nivel === 'supervisor');
    const donosAtuais = tmDonos(c);
    const supsLista = [...sups.map(p => ({ usuario: p.usuario, nome: p.nome || p.usuario })), ...donosAtuais.filter(x => !sups.some(p => tmK(p.usuario) === tmK(x))).map(x => ({ usuario: x, nome: tmNome(x) }))];   // quem já é supervisor do contrato aparece sempre (não some ao salvar)
    const tecs = d.pessoas.filter(p => tmCampo(p.nivel));
    const extra = `<div class="form-mod tm-form">
      <input id="tc-nome" class="campo-largo" placeholder="Nome do contrato (ex.: Campus Melicidade)" maxlength="80" value="${esc(c.nome)}">
      <input id="tc-cliente" placeholder="Cliente" maxlength="80" value="${esc(c.cliente || '')}">
      <input id="tc-local" placeholder="Local / cidade" maxlength="120" value="${esc(c.local || '')}">
      <input id="tc-ccont" placeholder="Contato do cliente (nome, para os e-mails do Thermal Twin)" maxlength="120" value="${esc(c.contatoCliente || '')}">
      <input id="tc-cmail" type="email" placeholder="E-mail do cliente" maxlength="120" value="${esc(c.emailCliente || '')}">
      <div class="campo-largo tm-busca-bloco" id="tc-sups">
        <div class="rotulo-acessos">Supervisor(es) do contrato (pode marcar mais de um)</div>
        <div class="tm-busca"><input id="tc-sup-busca" type="search" class="tm-busca-campo" placeholder="Buscar supervisor pelo nome..." autocomplete="off" aria-label="Buscar supervisor pelo nome"></div>
        <div class="tm-sups-lista">${supsLista.map(p => `<label class="chip-mod ${donosAtuais.some(x => tmK(x) === tmK(p.usuario)) ? 'marcado' : ''}" data-busca="${esc(semAcento(p.nome + ' ' + p.usuario))}"><input type="checkbox" value="${esc(p.usuario)}" ${donosAtuais.some(x => tmK(x) === tmK(p.usuario)) ? 'checked' : ''}> ${esc(p.nome)}</label>`).join('')}</div>
      </div>
      ${id ? `<div class="campo-largo tm-busca-bloco" id="tc-pcs"><div class="rotulo-acessos">PCs do contrato (pedidos de compra; número fixo, só o administrador altera)</div><div id="tc-pcs-lista"></div>
        ${c.podePcs ? '<div class="tm-busca"><input id="tc-pc-num" class="tm-busca-campo" placeholder="Número da PC (ex.: 900000/25)" autocomplete="off" maxlength="30"><button type="button" id="tc-pc-add" class="btn-sec">+ Adicionar PC</button></div>' : '<div class="sutil peq">Só o supervisor, o coordenador do contrato ou o administrador mexem nas PCs.</div>'}<div id="tc-pc-msg" class="tm-busca-info" aria-live="polite"></div></div>` : ''}
      <div class="campo-largo tm-busca-bloco">
        <div class="rotulo-acessos">Equipe alocada (líderes, técnicos, mecânicos, 1/2 oficiais, assistentes, auxiliares)</div>
        ${tecs.length ? `<div class="tm-busca"><input id="tc-busca" type="search" class="tm-busca-campo" placeholder="Buscar pessoa pelo nome..." autocomplete="off" aria-label="Buscar pessoa pelo nome"><button type="button" id="tc-busca-x" class="tm-busca-x" aria-label="Limpar busca" hidden>✕</button></div>
        <div id="tc-busca-info" class="tm-busca-info" aria-live="polite"></div>` : ''}
      </div>
      <div class="campo-largo tm-tecs">${tecs.length ? tecs.map(p => `<label class="chip-mod ${c.tecnicos.some(t => tmK(t) === tmK(p.usuario)) ? 'marcado' : ''}" data-busca="${esc(semAcento(p.nome + ' ' + p.usuario))}"><input type="checkbox" value="${esc(p.usuario)}" ${c.tecnicos.some(t => tmK(t) === tmK(p.usuario)) ? 'checked' : ''}> ${esc(p.nome)}</label>`).join('') : '<span class="tm-nada">Nenhum técnico na sua equipe ainda.</span>'}<div id="tc-busca-vazio" class="tm-nada" hidden>Nenhuma pessoa encontrada para essa busca.</div></div>
      <textarea id="tc-obs" class="campo-largo" rows="2" maxlength="400" placeholder="Observações (opcional)">${esc(c.obs || '')}</textarea></div>`;
    await dialogo({ titulo: id ? '✏️ Editar contrato' : '📄 Novo contrato', extra, ctaUi: true, botoes: [['nao', 'Cancelar'], ['sim', 'Salvar', 'primario']],
      aoAbrir: () => { ligarPcsContrato(c); const bs = $('#dlg-extra #tc-sup-busca'); bs.addEventListener('input', () => { const t = semAcento(bs.value).trim(); $('#dlg-extra').querySelectorAll('.tm-sups-lista .chip-mod').forEach(l => { l.hidden = !!t && !l.dataset.busca.includes(t); }); }); bs.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
        $('#dlg-extra').querySelectorAll('.tm-sups-lista input').forEach(i => i.addEventListener('change', () => i.closest('.chip-mod').classList.toggle('marcado', i.checked)));
        $('#dlg-extra').querySelectorAll('.tm-tecs input').forEach(i => i.addEventListener('change', () => { i.closest('.chip-mod').classList.toggle('marcado', i.checked); filtrarEquipeContrato(); })); ligarBuscaEquipeContrato(); setTimeout(() => $('#tc-nome').focus(), 80); },
      aoConfirmar: async () => {
        const contrato = { id: c.id, nome: $('#tc-nome').value, cliente: $('#tc-cliente').value, local: $('#tc-local').value, contatoCliente: $('#tc-ccont').value, emailCliente: $('#tc-cmail').value, obs: $('#tc-obs').value,
          supervisores: [...$('#dlg-extra').querySelectorAll('.tm-sups-lista input:checked')].map(i => i.value), tecnicos: [...$('#dlg-extra').querySelectorAll('.tm-tecs input:checked')].map(i => i.value) };
        TM.dados = await api('/api/team/contrato', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'salvar', contrato }) });
        desenharTeam(); $('#tm-msg').textContent = 'Contrato salvo.';
      } });
  }
  async function apagarContrato(id) {
    const c = TM.dados.contratos.find(x => x.id === id); if (!c) return;
    if (await dialogo({ titulo: 'Excluir contrato', texto: `Tem certeza que quer excluir o contrato <b>${esc(c.nome)}</b>?`, botoes: [['nao', 'Não'], ['sim', 'Sim, excluir', 'perigo']] }) !== 'sim') return;
    try { TM.dados = await api('/api/team/contrato', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'apagar', contrato: { id } }) }); desenharTeam(); $('#tm-msg').textContent = 'Contrato excluído.'; }
    catch (e) { $('#tm-msg').textContent = e.message; }
  }
  $('#tela-team').addEventListener('input', ev => { if (ev.target.id !== 'tm-bc') return; TM.bc = ev.target.value; const box = $('#tm-lista-ct'); if (box) box.innerHTML = tmCartoesContratos(TM.listaCt || [], TM.podeCt); });
  $('#tela-team').addEventListener('change', async ev => {
    const cb = ev.target.closest('[data-mz-visivel]'); if (!cb) return;
    cb.disabled = true;
    try { await api('/api/matriz', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'visibilidade', ativo: cb.checked }) });
      TM.mz.visivel = cb.checked; desenharTeam(); $('#tm-msg').textContent = cb.checked ? '👁️ Visualização autorizada para os seus superiores.' : '🔒 Sua matriz voltou a ser só sua.'; }
    catch (e) { cb.checked = !cb.checked; cb.disabled = false; $('#tm-msg').textContent = e.message; }
  });
  $('#tela-team').addEventListener('click', ev => {
    const t = ev.target;
    // Matrizes da equipe (quem autorizou a visualização), só leitura
    if (t.closest('[data-mz-equipe]')) { TM.mzVer = true; MV.pessoa = null; return desenharTeam(); }
    if (t.closest('[data-mz-minha]')) { TM.mzVer = false; MV.pessoa = null; return desenharTeam(); }
    if (TM.mzVer && t.closest('#tm-conteudo')) {
      const mp = t.closest('[data-mtz-pessoa]'); if (mp) { MV.onde = 'team'; MV.pessoa = mp.dataset.mtzPessoa; return desenharMatrizAdm(); }
      if (t.closest('[data-mtz-voltar]')) { MV.onde = 'team'; MV.pessoa = null; return desenharMatrizesAdm(); }
    }
    const aba = t.closest('.tm-aba'); if (aba) { TM.aba = aba.dataset.tm; TM.mzVer = false; MV.pessoa = null; desenharTeam(); return; }
    const nv = t.closest('.tm-nivel'); if (nv) { TM.nivel = nv.dataset.nivel; desenharTeam(); return; }
    const ir = t.closest('[data-tm-ir]'); if (ir) { TM.aba = ir.dataset.tmIr; desenharTeam(); return; }
    const sub = t.closest('.tm-sub'); if (sub) { TM.sub[TM.nivel] = sub.dataset.sub; desenharTeam(); return; }
    if (t.closest('[data-tm-novo]')) return editarContrato(null);
    const ed = t.closest('[data-tm-editar]'); if (ed) return editarContrato(ed.dataset.tmEditar);
    const ap = t.closest('[data-tm-apagar]'); if (ap) return apagarContrato(ap.dataset.tmApagar);
    const hi = t.closest('[data-tm-hier]'); if (hi) { const k = tmK(hi.dataset.tmHier); TM.abertos = TM.abertos || new Set(); if (TM.abertos.has(k)) TM.abertos.delete(k); else TM.abertos.add(k); hi.closest('.tm-arv-no, .tm-hier').classList.toggle('aberto'); return; }
  });
  $('#btn-team-voltar').addEventListener('click', () => { $('#tela-team').classList.add('oculto'); abrirHub(); });

  // ---------- backup automático dos projetos neste aparelho ----------
  const BKP = { ultimo: {}, dir: null, permissao: false, pendente: null };
  const nomeSeguro = t => String(t || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'projeto';
  const carimbo = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}`; };
  const idb = (modo, fn) => new Promise((ok, erro) => {
    const r = indexedDB.open('cta-backup', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onerror = () => erro(r.error);
    r.onsuccess = () => { const tx = r.result.transaction('h', modo); const q = fn(tx.objectStore('h')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => erro(tx.error); };
  });
  async function pastaWeb(pedir) {
    if (!window.showDirectoryPicker) return null;
    if (!BKP.dir) { try { BKP.dir = await idb('readonly', st => st.get('pasta')); } catch {} }
    if (!BKP.dir) return null;
    try {
      let st = await BKP.dir.queryPermission({ mode: 'readwrite' });
      if (st !== 'granted' && pedir) st = await BKP.dir.requestPermission({ mode: 'readwrite' });
      BKP.permissao = st === 'granted';
    } catch { BKP.permissao = false; }
    return BKP.permissao ? BKP.dir : null;
  }
  function onde() {
    if (window.satDesktop?.salvarBackup) return 'Documentos › CTA › Backups';
    if (NATIVO) return 'Documentos › CTA › Backups (no celular)';
    return BKP.dir ? `a pasta “${BKP.dir.name}” que você escolheu` : '';
  }
  function statusBackup(texto, erro) {
    const st = $('#modulo-status'); if (!st) return;
    st.textContent = texto; st.style.color = erro ? '#ff9b8c' : '#7fe3a8'; st.title = onde();
  }
  async function salvarBackup(d, forcar) {
    if (!d || !d.id || !d.dados) return;
    const agora = Date.now();
    if (!forcar && BKP.ultimo[d.id] && agora - BKP.ultimo[d.id] < 120_000) { BKP.pendente = d; return; }
    BKP.ultimo[d.id] = agora; BKP.pendente = null;
    const pasta = nomeSeguro(d.nome || d.id), arquivo = `${pasta}_${carimbo()}.json`;
    const conteudo = JSON.stringify({ tipo: 'CTA-implantacao-backup', versao: 1, projeto: d.id, nome: d.nome, salvoEm: new Date().toISOString(), por: meuUsuario, dados: d.dados });
    try {
      if (window.satDesktop?.salvarBackup) {
        await window.satDesktop.salvarBackup({ pasta, arquivo, conteudo });
      } else if (NATIVO && cap?.Plugins?.Filesystem) {
        await cap.Plugins.Filesystem.writeFile({ path: `CTA/Backups/${pasta}/${arquivo}`, data: conteudo, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true });
      } else {
        const dir = await pastaWeb(false);
        if (!dir) { statusBackup(window.showDirectoryPicker ? '💾 Backup: escolha a pasta em ⚙ Configurações' : '', true); return; }
        const sub = await dir.getDirectoryHandle(pasta, { create: true });
        const fh = await sub.getFileHandle(arquivo, { create: true });
        const w = await fh.createWritable(); await w.write(conteudo); await w.close();
      }
      statusBackup('💾 Backup salvo ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
      // guarda o tamanho do backup atual (aparece em ⚙ Configurações, ao lado de "Escolher pasta")
      guardar.salvar('cta_bkp_ultimo', JSON.stringify({ projeto: d.nome || d.id, arquivo, bytes: new Blob([conteudo]).size, em: new Date().toISOString() }));
      mostrarTamanhoBackup();
    } catch (e) { statusBackup('⚠ Backup não salvo: ' + e.message, true); }
  }
  window.addEventListener('message', ev => {
    const d = ev.data || {};
    if (d.type !== 'cta-impl:backup' || ev.source !== $('#modulo-frame').contentWindow || d.id !== implAberto) return;
    const pj = projetosImpl.find(x => x.id === d.id);
    salvarBackup({ ...d, nome: (pj && pj.nome) || d.id }, !!d.agora);
  });
  // ao sair do projeto, grava o que ficou pendente
  setInterval(() => { if (BKP.pendente) salvarBackup(BKP.pendente, true); }, 60_000);
  const tamanho = b => b >= 1048576 ? (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(b / 1024)).toLocaleString('pt-BR') + ' KB';
  // tamanho do arquivo de backup atual (o mais recente); no navegador, se não houver registro, procura na pasta escolhida
  async function mostrarTamanhoBackup() {
    const el = $('#bkp-tamanho'); if (!el) return;
    let u = null; try { u = JSON.parse(guardar.ler('cta_bkp_ultimo') || 'null'); } catch {}
    if (!u && BKP.dir && BKP.permissao) {
      try {
        for await (const [, sub] of BKP.dir.entries()) {
          if (sub.kind !== 'directory') continue;
          for await (const [nome, fh] of sub.entries()) {
            if (fh.kind !== 'file' || !/\.json$/i.test(nome)) continue;
            const f = await fh.getFile();
            if (!u || f.lastModified > new Date(u.em).getTime()) u = { projeto: sub.name, arquivo: nome, bytes: f.size, em: new Date(f.lastModified).toISOString() };
          }
        }
      } catch {}
    }
    if (!u) { el.innerHTML = '<span class="bkp-vazio">Nenhum backup ainda</span>'; return; }
    const quando = new Date(u.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    el.innerHTML = `<b>${tamanho(u.bytes)}</b><small>${esc(u.projeto)} · ${quando}</small>`;
    el.title = `Backup atual: ${u.arquivo}`;
  }
  function prepararCfgBackup() {
    mostrarTamanhoBackup();
    const info = $('#bkp-info');
    if (window.satDesktop?.salvarBackup) {
      info.textContent = 'Cada projeto de implantação que você altera é salvo automaticamente em Documentos › CTA › Backups (uma cópia a cada 2 minutos de edição; as 100 mais novas de cada projeto ficam guardadas).';
      $('#bkp-pasta').classList.add('oculto'); $('#bkp-abrir').classList.toggle('oculto', !window.satDesktop.abrirBackups);
    } else if (NATIVO) {
      info.textContent = 'Cada projeto de implantação que você altera é salvo automaticamente em Documentos › CTA › Backups deste celular.';
      $('#bkp-pasta').classList.add('oculto'); $('#bkp-abrir').classList.add('oculto');
    } else if (window.showDirectoryPicker) {
      pastaWeb(false).then(() => { info.textContent = BKP.dir ? `Backup automático ligado: ${onde()}. Uma cópia a cada 2 minutos de edição.` : 'Escolha uma pasta do computador para guardar automaticamente uma cópia de cada projeto de implantação que você alterar.'; });
      $('#bkp-pasta').classList.remove('oculto'); $('#bkp-abrir').classList.add('oculto');
    } else {
      info.textContent = 'Este navegador não permite salvar em uma pasta automaticamente. Use o app do Windows (backup automático em Documentos) ou o Chrome/Edge no computador.';
      $('#bkp-pasta').classList.add('oculto'); $('#bkp-abrir').classList.add('oculto');
    }
  }
  $('#bkp-pasta').addEventListener('click', async () => {
    try {
      const dir = await window.showDirectoryPicker({ id: 'cta-backup', mode: 'readwrite' });
      BKP.dir = dir; BKP.permissao = true;
      await idb('readwrite', st => st.put(dir, 'pasta'));
      prepararCfgBackup();
    } catch (e) { if (e.name !== 'AbortError') $('#bkp-info').textContent = 'Não foi possível usar essa pasta: ' + e.message; }
  });
  $('#bkp-abrir').addEventListener('click', () => window.satDesktop?.abrirBackups?.());
  $('#btn-menu').addEventListener('click', prepararCfgBackup);
  // no navegador, a permissão da pasta precisa ser renovada com um toque após reabrir
  $('#modulo-status').addEventListener('click', async () => { if (!window.satDesktop && !NATIVO && BKP.dir && !BKP.permissao) { await pastaWeb(true); if (BKP.pendente) salvarBackup(BKP.pendente, true); } });

  // ---------- tela cheia e maximizar ----------
  const JAN = { desk: !!(window.satDesktop && window.satDesktop.janela) };
  function telaCheiaAtiva() { return JAN.desk ? !!JAN.cheia : !!document.fullscreenElement; }
  function atualizarBotoesJanela() {
    $('#btn-tela-cheia').classList.toggle('ativo', telaCheiaAtiva());
    $('#btn-tela-cheia').title = telaCheiaAtiva() ? 'Sair da tela cheia (Esc)' : 'Tela cheia (F11)';
    $('#btn-maximizar').classList.toggle('oculto', !JAN.desk || telaCheiaAtiva());
    $('#btn-maximizar').classList.toggle('ativo', !!JAN.max);
    $('#btn-maximizar').title = JAN.max ? 'Restaurar o tamanho da janela' : 'Maximizar a janela';
  }
  async function estadoJanela(acao) {
    try { const st = await window.satDesktop.janela(acao); JAN.cheia = st.telaCheia; JAN.max = st.maximizada; } catch {}
    atualizarBotoesJanela();
  }
  $('#btn-tela-cheia').addEventListener('click', async () => {
    if (JAN.desk) return estadoJanela('telaCheia');
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch {}
  });
  $('#btn-maximizar').addEventListener('click', () => estadoJanela('maximizar'));
  document.addEventListener('fullscreenchange', atualizarBotoesJanela);
  if (JAN.desk) { estadoJanela('estado'); window.satDesktop.aoMudarJanela?.(st => { JAN.cheia = st.telaCheia; JAN.max = st.maximizada; atualizarBotoesJanela(); }); }
  else if (NATIVO || !document.documentElement.requestFullscreen) $('#btn-tela-cheia').classList.add('oculto');
  atualizarBotoesJanela();

  // ---------- botão flutuante: "×" tira da tela; na tela principal ele fica apagado no lugar padrão ----------
  function dispensarFab(sim) {
    FABX.dispensado = sim; guardar.salvar('cta_fab_dispensado', sim ? '1' : null);
    if (sim) { guardar.salvar('cta_fab_pos', null); if (FLUT.ligado) desligarFlutuante(); }
    posicionarFab(); atualizarFab();
  }
  { const obs = new MutationObserver(() => atualizarFab());
    ['#tela-hub', '#tela-painel', '#tela-supply', '#tela-modulo', '#tela-team', '#tela-feedback', '#tela-activemind', '#tela-tst'].forEach(id => obs.observe($(id), { attributes: true, attributeFilter: ['class'] })); }

  // ---------- QR Code de acesso e cartão "usuário + senha padrão" para compartilhar ----------
  const SENHA_PADRAO = 'Cta@Arpol';
  // Olho nos campos de senha: toque para mostrar/ocultar o que foi digitado
  const OLHO = '<svg viewBox="0 0 24 24" class="olho-aberto"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><svg viewBox="0 0 24 24" class="olho-fechado"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.5-.6 4.9-1.4"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  function olhoSenha(inp) {
    if (!inp || inp.dataset.olho) return; inp.dataset.olho = '1';
    const caixa = document.createElement('span'); caixa.className = 'campo-senha';
    inp.parentNode.insertBefore(caixa, inp); caixa.appendChild(inp);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-olho'; b.tabIndex = -1; b.innerHTML = OLHO;
    const rot = () => { const vis = inp.type === 'text'; b.title = vis ? 'Ocultar senha' : 'Mostrar senha'; b.setAttribute('aria-label', b.title); caixa.classList.toggle('visivel', vis); };
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; rot(); inp.focus(); });
    rot(); caixa.appendChild(b);
    // ao enviar/fechar, volta a ocultar
    inp.form?.addEventListener('submit', () => { inp.type = 'password'; rot(); });
  }
  document.querySelectorAll('input[type="password"]').forEach(olhoSenha);
  const linkAcesso = () => (API || (location.protocol.startsWith('http') ? location.origin : '') || 'https://cta-arpol.onrender.com').replace(/\/$/, '');
  function qrSvg(texto, px) { const n = CTAQR.matriz(texto).length; return CTAQR.svg(texto, Math.max(3, Math.floor(px / (n + 8))), 4); }
  // Imagem (PNG) para mandar no WhatsApp / salvar: logo CTA, QR Code, link e, se houver, usuário e senha
  async function imagemAcesso(c) {
    const W = 1080, H = c.usuario ? 1500 : 1240, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const fundo = g.createLinearGradient(0, 0, 0, H); fundo.addColorStop(0, '#0f3d86'); fundo.addColorStop(1, '#030a1c'); g.fillStyle = fundo; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffce07'; g.fillRect(0, H - 22, W, 22);
    const img = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
    const logo = await img('assets/cta-oficial.jpg');
    if (logo) { g.save(); g.beginPath(); g.roundRect(W / 2 - 130, 50, 260, 260, 34); g.clip(); g.drawImage(logo, W / 2 - 130, 50, 260, 260); g.restore(); }
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = 'bold 54px "Segoe UI", Roboto, sans-serif'; g.fillText('CTA', W / 2, 380);
    g.fillStyle = '#9fc3f0'; g.font = '30px "Segoe UI", Roboto, sans-serif'; g.fillText('Central Técnica Arpol', W / 2, 424);
    const link = linkAcesso(), m = CTAQR.matriz(link), n = m.length, lado = 520, mod = Math.floor(lado / (n + 8)), tam = mod * (n + 8), x0 = (W - tam) / 2, y0 = 470;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x0 - 10, y0 - 10, tam + 20, tam + 20, 26); g.fill();
    g.fillStyle = '#0b2350'; m.forEach((linha, y) => linha.forEach((v, x) => { if (v) g.fillRect(x0 + (x + 4) * mod, y0 + (y + 4) * mod, mod, mod); }));
    let y = y0 + tam + 70;
    g.fillStyle = '#ffce07'; g.font = 'bold 32px "Segoe UI", Roboto, sans-serif'; g.fillText('Aponte a câmera para acessar', W / 2, y);
    g.fillStyle = '#fff'; g.font = '30px "Segoe UI", Roboto, sans-serif'; g.fillText(link.replace(/^https?:\/\//, ''), W / 2, y += 48);
    if (c.usuario) {
      y += 50; g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.roundRect(140, y, W - 280, 210, 24); g.fill();
      g.textAlign = 'left'; g.fillStyle = '#9fc3f0'; g.font = '30px "Segoe UI", Roboto, sans-serif';
      g.fillText('Usuário', 190, y + 70); g.fillText('Senha', 190, y + 150);
      g.fillStyle = '#fff'; g.font = 'bold 44px "Segoe UI", Roboto, sans-serif';
      g.fillText(c.usuario, 380, y + 72); g.fillText(SENHA_PADRAO, 380, y + 152);
      g.textAlign = 'center'; g.fillStyle = '#cfe0f6'; g.font = '26px "Segoe UI", Roboto, sans-serif';
      g.fillText('No primeiro acesso o CTA pede para você criar a sua senha pessoal.', W / 2, y + 260);
    }
    return new Promise(ok => cv.toBlob(ok, 'image/png'));
  }
  const textoAcesso = c => c.usuario
    ? `*CTA · Central Técnica Arpol*\n${c.nome ? `Olá, ${c.nome.split(/\s+/)[0]}! ` : ''}Seu acesso ao CTA:\n\n🔗 Link: ${linkAcesso()}\n👤 Usuário: ${c.usuario}\n${c.acessou ? '🔑 Senha: a sua senha pessoal (esqueceu? peça para restaurar)' : `🔑 Senha: ${SENHA_PADRAO}\n\nNo primeiro acesso o CTA pede para você criar a sua senha pessoal.`} O app para Windows e Android pode ser baixado na tela de entrada.`
    : `*CTA · Central Técnica Arpol*\nAcesse o CTA pelo link: ${linkAcesso()}`;
  async function compartilharAcesso(c, modo) {
    const texto = textoAcesso(c), nomeArq = c.usuario ? `CTA-acesso-${nomeSeguro(c.usuario)}.png` : 'CTA-QR-Code-acesso.jpg';
    if (modo === 'copiar') { try { await navigator.clipboard.writeText(texto); return 'Texto copiado. É só colar na conversa.'; } catch { return 'Não foi possível copiar neste aparelho.'; } }
    if (modo === 'whatsapp') { abrirLink(`https://wa.me/${c.celular || ''}?text=` + encodeURIComponent(texto)); return c.celular ? `WhatsApp aberto para ${formatarCel(c.celular)}: é só tocar em enviar.` : ''; }
    if (modo === 'email') { abrirLink(`mailto:${c.email}?subject=${encodeURIComponent('Seu acesso ao CTA – Central Técnica Arpol')}&body=${encodeURIComponent(texto)}`); return `E-mail preparado para ${c.email}.`; }
    // QR Code padrão: compartilha a arte oficial "Acesse o nosso portal"; cartão de usuário: imagem gerada com usuário e senha
    const blob = c.usuario ? await imagemAcesso(c) : await fetch(ARTE_PORTAL).then(r => r.ok ? r.blob() : null).catch(() => null) || await imagemAcesso(c);
    if (NATIVO && cap?.Plugins?.Filesystem && cap?.Plugins?.Share) {
      const b64 = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
      const w = await cap.Plugins.Filesystem.writeFile({ path: nomeArq, data: b64, directory: 'CACHE' });
      await cap.Plugins.Share.share({ title: 'Acesso ao CTA', text: texto, files: [w.uri], dialogTitle: 'Compartilhar acesso' }); return '';
    }
    const arq = new File([blob], nomeArq, { type: blob.type || 'image/png' });
    if (modo === 'compartilhar' && navigator.canShare?.({ files: [arq] })) { try { await navigator.share({ title: 'Acesso ao CTA', text: texto, files: [arq] }); return ''; } catch (e) { if (e.name === 'AbortError') return ''; } }
    if (modo === 'compartilhar' && navigator.share) { try { await navigator.share({ title: 'Acesso ao CTA', text: texto }); return ''; } catch (e) { if (e.name === 'AbortError') return ''; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(arq); a.download = nomeArq; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
    return modo === 'compartilhar' ? 'Imagem salva: anexe no WhatsApp ou e-mail. O texto também pode ser copiado.' : `Imagem salva: ${nomeArq}`;
  }
  const ARTE_PORTAL = 'assets/cta-portal-qr.jpg';
  // Celular: só dígitos com 55 na frente; exibição (11) 98765-4321
  function celularDigitos(c) { let d = String(c || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.length === 10 || d.length === 11) d = '55' + d; return d; }
  function formatarCel(d) { const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d || ''); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (d || ''); }
  function mascararCel(inp) { inp.addEventListener('input', () => { const d = inp.value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '').slice(0, 11);
    inp.value = d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}` : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d; }); }
  // Resultado do envio do primeiro acesso (cadastro novo): automático pelo WhatsApp/e-mail ou botão para enviar com um toque
  function htmlEnvio(c) {
    if (!c.celular && !c.email) return c.novo ? '<p class="envio-aviso">Sem celular nem e-mail no cadastro: use os botões abaixo para mandar o acesso.</p>' : '';
    const ev = c.envio || {}, linhas = [];
    if (c.celular) linhas.push(ev.whatsapp === 'enviado' ? `<div class="envio-ok">✅ Acesso enviado pelo WhatsApp para <b>${formatarCel(c.celular)}</b></div>`
      : `<button type="button" class="envio-btn wpp" data-ac="whatsapp">Enviar acesso pelo WhatsApp para <b>${formatarCel(c.celular)}</b></button>${ev.whatsapp === 'falhou' ? '<small class="envio-falha">O envio automático falhou; envie com um toque.</small>' : ''}`);
    if (c.email) linhas.push(ev.email === 'enviado' ? `<div class="envio-ok">✅ Acesso enviado por e-mail para <b>${esc(c.email)}</b></div>`
      : `<button type="button" class="envio-btn mail" data-ac="email">Enviar acesso por e-mail para <b>${esc(c.email)}</b></button>`);
    return `<div class="acesso-envio">${linhas.join('')}</div>`;
  }
  mascararCel($('#nu-celular'));
  function cartaoAcesso(c) {
    const comUsuario = !!c.usuario;
    const ic = { wpp: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z"/><path d="M8.8 8.5c.2-.5.5-.5.8-.5h.5c.2 0 .4 0 .6.5l.7 1.6c.1.2.1.4 0 .6l-.5.7c-.1.2-.1.4 0 .5.6 1 1.4 1.8 2.4 2.3.2.1.4.1.5 0l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.3.3.5 0 .9-.7 1.8-1.7 1.9-1 .1-2.4-.3-4-1.6-1.6-1.4-2.6-3-2.7-4.1 0-.6.1-1 .2-1.3z"/></svg>',
      copiar: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
      salvar: '<svg viewBox="0 0 24 24"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
      enviar: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>' };
    const extra = `<div class="acesso-cartao${comUsuario ? '' : ' acesso-padrao'}">
        ${comUsuario ? `<div class="acesso-qr">${qrSvg(linkAcesso(), 220)}</div>
        <div class="acesso-link">${esc(linkAcesso())}</div>
        <div class="acesso-dados"><div><span>Nome</span><b>${esc(c.nome || c.usuario)}</b></div><div><span>Usuário</span><b>${esc(c.usuario)}</b></div><div><span>Senha</span><b>${c.acessou ? 'pessoal' : SENHA_PADRAO}</b></div></div>
        <p class="texto-ajuda">No primeiro acesso o CTA pede para criar a senha pessoal.</p>${htmlEnvio(c)}`
        : `<img class="acesso-arte" src="${ARTE_PORTAL}" alt="Acesse o portal CTA: escaneie o QR Code">`}
        <div class="acesso-botoes">
          <button type="button" class="acesso-principal" data-ac="compartilhar">${ic.enviar}<span>Compartilhar</span></button>
          <div class="acesso-opcoes">
            <button type="button" data-ac="whatsapp">${ic.wpp}<span>WhatsApp</span></button>
            <button type="button" data-ac="copiar">${ic.copiar}<span>${comUsuario ? 'Copiar texto' : 'Copiar link'}</span></button>
            <button type="button" data-ac="imagem">${ic.salvar}<span>Salvar imagem</span></button>
          </div>
        </div><div class="mod-msg acesso-msg"></div></div>`;
    dialogo({ titulo: c.titulo || '📱 QR Code de acesso ao CTA', extra, botoes: [['ok', 'Fechar', 'primario']],
      aoAbrir: () => $('#dlg-extra').querySelectorAll('[data-ac]').forEach(b => b.addEventListener('click', async () => {
        const msg = $('#dlg-extra .acesso-msg'); msg.textContent = '';
        try { msg.textContent = await compartilharAcesso(c, b.dataset.ac); } catch (e) { msg.textContent = e.message; }
      })) });
  }
  $('#btn-qr-acesso').addEventListener('click', () => { $('#modal-sobre').classList.add('oculto'); cartaoAcesso({}); });
  $('#btn-qr-acesso-mod').addEventListener('click', () => cartaoAcesso({}));
  $('#link-qr-login').addEventListener('click', e => { e.preventDefault(); cartaoAcesso({}); });

  // ---------- Configurações: baixar o software (Windows) e o app (Android) ----------
  const baseDownload = () => linkAcesso();
  $('#cfg-baixar-windows').addEventListener('click', () => abrirLink(baseDownload() + '/baixar/windows'));
  $('#cfg-baixar-android').addEventListener('click', () => abrirLink(baseDownload() + '/baixar/android'));
  $('#cfg-baixar-pagina').addEventListener('click', () => abrirLink(baseDownload() + '/baixar'));
  // ---------- Tag NFC: grava o link /nfc (Web NFC, Chrome no Android) ----------
  const nfcUrl = () => baseDownload() + '/nfc';
  const nfcPode = () => 'NDEFReader' in window;
  function prepararNfc() {
    const el = $('#nfc-url'); if (!el) return;
    el.textContent = nfcUrl();
    $('#nfc-gravar').textContent = nfcPode() ? '📲 Gravar tag NFC agora' : '📲 Como gravar a tag';
  }
  $('#nfc-copiar')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(nfcUrl()); $('#nfc-msg').textContent = 'Link copiado.'; } catch { $('#nfc-msg').textContent = 'Copie o link acima.'; }
  });
  $('#nfc-gravar')?.addEventListener('click', async () => {
    const msg = $('#nfc-msg');
    if (!nfcPode()) {
      msg.innerHTML = 'Este aparelho não grava tag pelo CTA. Opções: abra o CTA no <b>Chrome do Android</b> (cta-arpol.onrender.com) e toque de novo aqui, ou use o app gratuito <b>NFC Tools</b>: Gravar › Adicionar registro › URL › cole o link acima › Gravar.';
      return;
    }
    try {
      msg.textContent = 'Encoste a tag NFC atrás do celular e segure até confirmar…';
      const nfc = new NDEFReader();
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
      await nfc.write({ records: [{ recordType: 'url', data: nfcUrl() }] }, { signal: ctl.signal });
      clearTimeout(t);
      msg.textContent = '✅ Tag gravada! Encoste um celular nela para abrir o CTA.';
    } catch (e) {
      msg.textContent = e.name === 'AbortError' ? 'Tempo esgotado. Toque em gravar e encoste a tag de novo.'
        : e.name === 'NotAllowedError' ? 'Permissão de NFC negada. Libere o NFC para o site nas configurações do Chrome.'
        : e.name === 'NotSupportedError' ? 'O NFC está desligado ou o aparelho não tem NFC. Ligue em Configurações › Conexões › NFC.'
        : 'Não consegui gravar: ' + e.message + '. Verifique se a tag não está bloqueada contra gravação.';
    }
  });
  prepararNfc();
  $('#btn-menu').addEventListener('click', () => {
    // gravar tag NFC: administrador e gerência
    document.querySelector('.nfc-caixa')?.classList.toggle('oculto', !(souAdmin || ['diretor', 'gerente', 'coordenador'].includes(meuNivel)));
    prepararNfc();
    fetch(baseDownload() + '/baixar/versao').then(r => r.json()).then(v => { if (v.rotulo) $('#cfg-baixar-versao').textContent = '· ' + v.rotulo; }).catch(() => {});
  });

  // ---------- janelas (Painel do moderador, Configurações…): botão maximizar ao lado do × ----------
  document.querySelectorAll('.modal > .caixa > button.fechar[data-fechar]').forEach(fx => {
    const caixa = fx.parentElement, modal = caixa.parentElement;
    if (!modal.id || modal.id === 'modal-video') return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-max-janela';
    b.innerHTML = '<svg viewBox="0 0 24 24" class="ic-max"><rect x="4" y="4" width="16" height="16" rx="2"/></svg><svg viewBox="0 0 24 24" class="ic-rest"><rect x="4" y="8" width="12" height="12" rx="2"/><path d="M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3"/></svg>';
    const chave = 'cta_max:' + modal.id;
    const aplicar = on => { caixa.classList.toggle('max', on); b.title = on ? 'Restaurar o tamanho da janela' : 'Maximizar a janela'; b.setAttribute('aria-label', b.title); };
    const sempreMax = ['modal-moderador', 'modal-sobre'].includes(modal.id);
    aplicar(sempreMax || guardar.ler(chave) === '1');
    if (sempreMax) new MutationObserver(() => { if (!modal.classList.contains('oculto')) aplicar(true); }).observe(modal, { attributes: true, attributeFilter: ['class'] });
    b.addEventListener('click', ev => { ev.stopPropagation(); const on = !caixa.classList.contains('max'); aplicar(on); guardar.salvar(chave, on ? '1' : null); });
    fx.before(b);
  });

  // ---------- CTA FEEDBACK: opiniões e sugestões de melhoria ----------
  const FB = { dados: null, aba: 'enviar', nota: 0 };
  const FB_ST_COR = { novo: '#1b74c4', analise: '#e08a00', planejado: '#7b5cff', concluido: '#16a34a', recusado: '#8a94a6' };
  const FB_TIPO_IC = { sugestao: '💡', opiniao: '💬', problema: '🐞' };
  // ---------- ACTIVE MIND: Dashboard (ranking dos 10 primeiros), Cursos e Game ----------
  const AM = { aba: 'dashboard', dados: null, rank: 'survival' };
  const AM_MODOS = { survival: 'Survival Técnico', avaliacao: 'Avaliação de Elite' };
  // tempo da partida (desempate); 86400 s marca lançamento manual, sem tempo conhecido
  const amTempo = x => { const t = Number(x && x.segundos); if (!x || !(t > 0) || t >= 86400) return ''; const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sg = Math.round(t % 60); return '⏱ ' + (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sg).padStart(2, '0'); };
  const amValor = (modo, v) => modo === 'avaliacao' ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Number(v).toLocaleString('pt-BR') + ' pts';
  async function abrirActiveMind() {
    $('#hub-msg').textContent = '';
    $('#tela-activemind').classList.remove('oculto');
    abaActiveMind('dashboard');
    api('/api/activemind', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'visto' }) }).then(() => { const am = projetosHub.find(p => p.chave === 'activemind'); if (am) am.alerta = null; }).catch(() => {});
    try { const [d, av] = await Promise.all([api('/api/activemind'), api('/api/avisos').catch(() => null)]); AM.dados = d; AM.av = av || { itens: [], pessoas: [] }; $('#am-msg').textContent = ''; }
    catch (e) { AM.dados = { ranking: [], rankingAvaliacao: [], cursos: [], participantes: 0, meus: {} }; AM.av = { itens: [] }; $('#am-msg').textContent = e.message; }
    abaActiveMind(AM.aba);
  }
  function abaActiveMind(aba) {
    AM.aba = aba;
    document.querySelectorAll('#am-abas .am-aba').forEach(b => b.classList.toggle('ativa', b.dataset.am === aba));
    const d = AM.dados;
    $('#am-conteudo').innerHTML = !d ? '<div class="tm-nada">Carregando…</div>' : aba === 'cursos' ? htmlAmCursos(d) : aba === 'game' ? htmlAmGame() : htmlAmRanking(d);
    if (d && aba === 'dashboard') amFotos();
  }
  // quem tem foto cadastrada aparece com a foto no lugar do círculo de iniciais
  async function amFotos() {
    const els = [...document.querySelectorAll('#am-conteudo [data-foto]')]; if (!els.length) return;
    if (!Object.keys(FOTOS).length) await carregarIndiceFotos();
    for (const el of els) { const url = await fotoDe(el.dataset.foto); if (url && el.isConnected) { el.style.backgroundImage = `url("${url}")`; el.classList.add('com-foto'); } }
  }
  const amIniciais = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  // Troféu realista (ouro, prata, bronze): taça de metal polido com reflexos, alças tubulares, haste com anel,
  // base de pedestal com placa e, no centro, o TRIÂNGULO IMPOSSÍVEL do CTA em relevo (sombra + luz + 3 faces).
  const AM_PENROSE = {"w":46.0,"h":39.8,"p":[[0,"42.7,39.8 36.1,39.8 39.4,34.1 46.0,34.1"],[1,"32.9,34.1 36.1,28.5 39.4,34.1 36.1,39.8"],[2,"42.7,28.5 36.1,28.5 39.4,34.1 46.0,34.1"],[0,"36.1,39.8 29.6,39.8 32.9,34.1 39.4,34.1"],[1,"26.3,34.1 29.6,28.5 32.9,34.1 29.6,39.8"],[2,"36.1,28.5 29.6,28.5 32.9,34.1 39.4,34.1"],[0,"29.6,39.8 23.0,39.8 26.3,34.1 32.9,34.1"],[1,"19.7,34.1 23.0,28.5 26.3,34.1 23.0,39.8"],[2,"29.6,28.5 23.0,28.5 26.3,34.1 32.9,34.1"],[0,"23.0,39.8 16.4,39.8 19.7,34.1 26.3,34.1"],[1,"13.1,34.1 16.4,28.5 19.7,34.1 16.4,39.8"],[2,"23.0,28.5 16.4,28.5 19.7,34.1 26.3,34.1"],[0,"16.4,39.8 9.9,39.8 13.1,34.1 19.7,34.1"],[1,"6.6,34.1 9.9,28.5 13.1,34.1 9.9,39.8"],[2,"16.4,28.5 9.9,28.5 13.1,34.1 19.7,34.1"],[0,"9.9,39.8 3.3,39.8 6.6,34.1 13.1,34.1"],[1,"0.0,34.1 3.3,28.5 6.6,34.1 3.3,39.8"],[2,"9.9,28.5 3.3,28.5 6.6,34.1 13.1,34.1"],[0,"13.1,34.1 6.6,34.1 9.9,28.5 16.4,28.5"],[1,"3.3,28.5 6.6,22.8 9.9,28.5 6.6,34.1"],[2,"13.1,22.8 6.6,22.8 9.9,28.5 16.4,28.5"],[0,"16.4,28.5 9.9,28.5 13.1,22.8 19.7,22.8"],[1,"6.6,22.8 9.9,17.1 13.1,22.8 9.9,28.5"],[2,"16.4,17.1 9.9,17.1 13.1,22.8 19.7,22.8"],[0,"19.7,22.8 13.1,22.8 16.4,17.1 23.0,17.1"],[1,"9.9,17.1 13.1,11.4 16.4,17.1 13.1,22.8"],[2,"19.7,11.4 13.1,11.4 16.4,17.1 23.0,17.1"],[0,"23.0,17.1 16.4,17.1 19.7,11.4 26.3,11.4"],[1,"13.1,11.4 16.4,5.7 19.7,11.4 16.4,17.1"],[2,"23.0,5.7 16.4,5.7 19.7,11.4 26.3,11.4"],[0,"26.3,11.4 19.7,11.4 23.0,5.7 29.6,5.7"],[1,"16.4,5.7 19.7,0.0 23.0,5.7 19.7,11.4"],[2,"26.3,0.0 19.7,0.0 23.0,5.7 29.6,5.7"],[0,"29.6,17.1 23.0,17.1 26.3,11.4 32.9,11.4"],[1,"19.7,11.4 23.0,5.7 26.3,11.4 23.0,17.1"],[2,"29.6,5.7 23.0,5.7 26.3,11.4 32.9,11.4"],[0,"32.9,22.8 26.3,22.8 29.6,17.1 36.1,17.1"],[1,"23.0,17.1 26.3,11.4 29.6,17.1 26.3,22.8"],[2,"32.9,11.4 26.3,11.4 29.6,17.1 36.1,17.1"],[0,"36.1,28.5 29.6,28.5 32.9,22.8 39.4,22.8"],[1,"26.3,22.8 29.6,17.1 32.9,22.8 29.6,28.5"],[2,"36.1,17.1 29.6,17.1 32.9,22.8 39.4,22.8"],[0,"39.4,34.1 32.9,34.1 36.1,28.5 42.7,28.5"],[1,"29.6,28.5 32.9,22.8 36.1,28.5 32.9,34.1"],[2,"39.4,22.8 32.9,22.8 36.1,28.5 42.7,28.5"],[0,"42.7,39.8 36.1,39.8 39.4,34.1 46.0,34.1"],[1,"32.9,34.1 36.1,28.5 39.4,34.1 36.1,39.8"],[2,"42.7,28.5 36.1,28.5 39.4,34.1 46.0,34.1"]]};
  const AM_METAL = { 1: ['#fff7cf', '#ffe27a', '#f2c14a', '#c8901f', '#8a5a10', '#5a3a06'], 2: ['#ffffff', '#f1f4f8', '#d3dae4', '#a3aebd', '#6d7887', '#3e4652'], 3: ['#ffe6cf', '#f6c08e', '#e09a5a', '#b56a2e', '#7d4418', '#4a260a'] };
  function amPenrose(cores, dx, dy, opac = 1) {
    return `<g transform="translate(${dx.toFixed(1)} ${dy.toFixed(1)})" opacity="${opac}">` + AM_PENROSE.p.map(([f, pts]) => { const c = cores[f]; return `<polygon points="${pts}" fill="${c}" stroke="${c}" stroke-width=".7" stroke-linejoin="round"/>`; }).join('') + '</g>';
  }
  function amTrofeu(pos) {
    const m = AM_METAL[pos], i = 'amt' + pos, ex = 80 - AM_PENROSE.w / 2, ey = 62 - AM_PENROSE.h / 2;
    return `<svg viewBox="0 0 160 210" class="am-trofeu" aria-hidden="true"><defs>
<linearGradient id="${i}m" x1="0" x2="1"><stop offset="0" stop-color="${m[4]}"/><stop offset=".12" stop-color="${m[3]}"/><stop offset=".3" stop-color="${m[0]}"/><stop offset=".42" stop-color="${m[1]}"/><stop offset=".7" stop-color="${m[3]}"/><stop offset=".88" stop-color="${m[4]}"/><stop offset="1" stop-color="${m[2]}"/></linearGradient>
<linearGradient id="${i}h" x1="0" x2="1"><stop offset="0" stop-color="${m[4]}"/><stop offset=".45" stop-color="${m[1]}"/><stop offset="1" stop-color="${m[4]}"/></linearGradient>
<radialGradient id="${i}b" cx=".5" cy=".3" r=".7"><stop offset="0" stop-color="${m[5]}"/><stop offset="1" stop-color="${m[4]}"/></radialGradient>
<linearGradient id="${i}p" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#1b3f7a"/><stop offset=".5" stop-color="#0b2552"/><stop offset="1" stop-color="#061634"/></linearGradient>
<radialGradient id="${i}c" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="80" cy="200" rx="58" ry="7" fill="url(#${i}c)"/>
<path d="M36 36c-26-2-30 40 6 52" fill="none" stroke="${m[5]}" stroke-width="10" stroke-linecap="round" opacity=".55"/>
<path d="M36 34c-26-2-30 40 6 52" fill="none" stroke="url(#${i}h)" stroke-width="8" stroke-linecap="round"/>
<path d="M33 40c-14 2-15 26 6 38" fill="none" stroke="${m[0]}" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>
<path d="M124 36c26-2 30 40-6 52" fill="none" stroke="${m[5]}" stroke-width="10" stroke-linecap="round" opacity=".55"/>
<path d="M124 34c26-2 30 40-6 52" fill="none" stroke="url(#${i}h)" stroke-width="8" stroke-linecap="round"/>
<path d="M30 24h100c0 46-18 78-50 82-32-4-50-36-50-82z" fill="url(#${i}m)"/>
<path d="M40 30c2 38 14 60 30 70-20-4-34-28-36-70z" fill="#fff" opacity=".28"/>
<path d="M114 30c-2 34-10 54-22 66 16-8 26-30 28-66z" fill="#000" opacity=".12"/>
<ellipse cx="80" cy="24" rx="50" ry="8" fill="url(#${i}h)"/>
<ellipse cx="80" cy="24" rx="45" ry="5.5" fill="url(#${i}b)"/>
${amPenrose([m[5], m[5], m[5]], ex + 1.6, ey + 2, .6)}${amPenrose([m[0], m[0], m[0]], ex - .9, ey - 1, .85)}${amPenrose([m[0], m[3], m[5]], ex, ey)}
<path d="M72 104h16c-2 8-3 14-3 20h-10c0-6-1-12-3-20z" fill="url(#${i}m)"/>
<ellipse cx="80" cy="128" rx="13" ry="6" fill="url(#${i}m)"/><ellipse cx="80" cy="126.5" rx="10" ry="2.4" fill="${m[0]}" opacity=".5"/>
<path d="M74 132h12l6 16H68z" fill="url(#${i}m)"/><rect x="56" y="146" width="48" height="8" rx="2" fill="url(#${i}m)"/>
<path d="M44 156h72l6 8H38z" fill="url(#${i}m)"/>
<rect x="36" y="164" width="88" height="32" rx="4" fill="url(#${i}p)"/><rect x="36" y="164" width="88" height="5" rx="2" fill="#fff" opacity=".12"/>
<rect x="54" y="171" width="52" height="18" rx="3" fill="url(#${i}m)"/><rect x="56" y="173" width="48" height="14" rx="2" fill="none" stroke="${m[4]}" stroke-width=".8" opacity=".7"/>
<text x="80" y="183.8" text-anchor="middle" font-size="9.5" font-weight="900" letter-spacing=".04em" fill="${m[5]}" font-family="Segoe UI,Roboto,sans-serif">${pos}º LUGAR</text>
<g fill="#fff"><path d="M50 18l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" opacity=".95"/><path d="M118 52l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" opacity=".8"/></g></svg>`;
  }
  const amArpol = () => ((AM.av || {}).itens || []).filter(a => a.tipo === 'curso' && !a.encerrado);
  function htmlAmRanking(d) {
    const modo = AM.rank, r = (modo === 'avaliacao' ? d.rankingAvaliacao : d.ranking) || [], top = [r[1], r[0], r[2]], ordem = [2, 1, 3];
    const podio = top.map((x, i) => { const pos = ordem[i];
      return `<div class="am-podio-col p${pos}${x && x.eu ? ' eu' : ''}">
        ${amTrofeu(pos)}
        <div class="am-avatar" ${x ? `data-foto="${esc(x.login)}"` : ''}><span>${x ? esc(amIniciais(x.nome)) : '?'}</span></div>
        <div class="am-nome">${x ? esc(x.nome) : 'A conquistar'}</div>
        <div class="am-pts">${x ? amValor(modo, x.valor) : '—'}</div>${x && amTempo(x) ? `<div class="am-tempo">${amTempo(x)}</div>` : ''}
        <div class="am-degrau"><span>${pos}º</span></div></div>`; }).join('');
    const resto = Array.from({ length: 7 }, (_, i) => { const x = r[i + 3], pos = i + 4;
      return `<div class="am-linha${x && x.eu ? ' eu' : ''}${x ? '' : ' vazia'}"><span class="am-pos">${pos}º</span>
        <span class="am-av-p" ${x ? `data-foto="${esc(x.login)}"` : ''}><span>${x ? esc(amIniciais(x.nome)) : ''}</span></span><span class="am-nm">${x ? esc(x.nome) : 'Posição livre'}</span>
        <span class="am-pt">${x ? amValor(modo, x.valor) : '—'}${x && amTempo(x) ? `<small class="am-tempo">${amTempo(x)}</small>` : ''}</span></div>`; }).join('');
    // ---- painel (esquerda): indicadores do módulo ----
    const cursos = d.cursos || [], arpol = amArpol();
    const hoje = d.hoje || new Date().toISOString().slice(0, 10);
    const diasAte = lim => Math.round((Date.parse(lim + 'T12:00:00') - Date.parse(hoje + 'T12:00:00')) / 864e5);
    const terminando = cursos.filter(c => c.limite && diasAte(c.limite) <= 3);
    const meusArpol = arpol.filter(a => a.pendente || (a.participantes || []).some(p => tmK(p.usuario) === tmK(meuUsuario)));
    const proximos = [...arpol].filter(a => a.quando).sort((a, b) => String(a.quando).localeCompare(String(b.quando))).slice(0, 4);
    const meu = (d.meus || {})[modo] || {}, minhaPos = meu.posicao;
    const kpi = (ic, v, rot, det) => `<div class="amd-kpi"><span class="amd-ic">${ic}</span><div><b>${v}</b><span>${rot}</span>${det ? `<small>${det}</small>` : ''}</div></div>`;
    const painel = `<div class="amd">
        <div class="amd-kpis">
          ${kpi('🎓', cursos.length, 'Cursos publicados', terminando.length ? `${terminando.length} com inscrição terminando` : 'inscrições abertas')}
          ${kpi('🏢', arpol.length, 'Cursos pela Arpol', meusArpol.filter(a => a.pendente).length ? `${meusArpol.filter(a => a.pendente).length} aguardando seu ciente` : 'agendados')}
          ${kpi('👥', d.participantes || 0, 'Participantes do game', 'Survival e Avaliação')}
          ${kpi('⭐', minhaPos ? minhaPos + 'º' : '—', 'Minha posição', meu.melhor ? `${AM_MODOS[modo]}: ${amValor(modo, meu.melhor)}` : `${AM_MODOS[modo]}: ainda não jogou`)}
        </div>
        <div class="amd-card"><div class="amd-tit">📅 Próximos cursos pela Arpol</div>
          ${proximos.length ? proximos.map(a => `<div class="amd-linha"><span class="amd-data"><b>${new Date(a.quando).toLocaleDateString('pt-BR', { day: '2-digit' })}</b>${new Date(a.quando).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span>
            <span class="amd-l-t"><b>${esc(a.titulo)}</b><small>${quandoTxt(a.quando)}${a.local ? ' · ' + esc(a.local) : ''} · Org.: ${esc(a.organizador || '')}</small></span>
            <span class="amd-l-s">${a.pendente ? `<button type="button" class="btn-ciente" data-ciente="${esc(a.id)}">Ciente</button>` : `<span class="amd-ok">${a.cientes}/${a.total} ✓</span>`}</span></div>`).join('')
            : '<div class="tm-nada">Nenhum curso pela Arpol agendado.</div>'}</div>
        <div class="amd-card"><div class="amd-tit">⏳ Inscrições abertas</div>
          ${cursos.length ? cursos.slice(0, 4).map(c => `<div class="amd-linha"><span class="amd-l-t"><b>${esc(c.titulo)}</b><small>${c.limite ? 'até ' + c.limite.split('-').reverse().join('/') : 'sem prazo'} · ${esc(c.publicadoPor || '')}</small></span>
            <span class="amd-l-s">${c.limite ? `<span class="amd-dias${diasAte(c.limite) <= 1 ? ' urg' : ''}">${diasAte(c.limite) <= 0 ? 'último dia' : diasAte(c.limite) + 'd'}</span>` : ''}</span></div>`).join('')
            : '<div class="tm-nada">Nenhum curso com inscrição aberta.</div>'}</div>
      </div>`;
    return `<div class="am-dash2">${painel}
      <div class="am-rank"><div class="am-rank-tit"><span>🏆 Ranking</span><small>Top 10</small></div>
        <div class="am-rank-modos" role="tablist">${Object.entries(AM_MODOS).map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === modo}" class="am-modo${k === modo ? ' ativo' : ''}" data-am-rank="${k}">${n}</button>`).join('')}</div>
        ${!r.length ? `<div class="am-aviso">🎮 Ninguém pontuou no ${AM_MODOS[modo]} ainda. Jogue na aba Game e seja o primeiro!</div>` : ''}
        <div class="am-podio">${podio}</div>
        <div class="am-lista">${resto}</div></div></div>`;
  }
  // prazo de inscrição: "Inscrições até 10/12 · faltam 3 dias" / "último dia"
  function amPrazo(lim, hoje) {
    const dias = Math.round((Date.parse(lim + 'T12:00:00') - Date.parse((hoje || lim) + 'T12:00:00')) / 864e5);
    const [a, m, d] = lim.split('-');
    const resto = dias <= 0 ? '<b>último dia!</b>' : dias === 1 ? 'termina amanhã' : `faltam ${dias} dias`;
    return `<div class="am-prazo${dias <= 1 ? ' urgente' : ''}">📅 Inscrições até ${d}/${m}/${a} · ${resto}</div>`;
  }
  function htmlAmArpol() {
    const A = AM.av || {}, lista = amArpol().sort((a, b) => String(a.quando).localeCompare(String(b.quando)));
    const card = a => `<div class="tav amarelo am-arpol-c">
        <div class="tav-top"><span class="tav-nivel">🏢 Curso pela Arpol</span><span class="tav-quando">🕒 ${quandoTxt(a.quando)}</span></div>
        <div class="tav-tit">${esc(a.titulo)}</div>${a.texto ? `<div class="tav-txt">${esc(a.texto)}</div>` : ''}
        <div class="tav-meta">Organizador: <b>${esc(a.organizador || '')}</b>${a.local ? ' · 📍 ' + esc(a.local) : ''} · <b>${a.cientes}/${a.total}</b> ciente${a.total === 1 ? '' : 's'}${a.lembrete ? ' · ⏰ é amanhã' : ''}</div>
        ${a.participantes ? `<div class="tav-part">${a.participantes.map(p => `<span class="tav-p ${p.ciente ? 'ok' : ''}" title="${p.ciente ? 'Ciente em ' + new Date(p.ciente).toLocaleString('pt-BR') : 'Aguardando ciente'}">${p.ciente ? '✓' : '•'} ${esc(p.nome)}</span>`).join('')}</div>` : ''}
        <div class="tav-acoes">${a.pendente ? `<button type="button" class="btn-ciente" data-ciente="${esc(a.id)}">✅ Ciente</button>` : ''}
          ${a.meu || souAdmin ? `<button type="button" class="btn-mini" data-am-encerrar="${esc(a.id)}">Encerrar curso</button>` : ''}</div></div>`;
    return `<div class="am-arpol"><div class="tav-cab"><div><b>🏢 Cursos pela Arpol</b><span>O organizador escolhe os participantes: todos recebem o alerta e um lembrete um dia antes. Cada um marca "Ciente" e a lista mostra ✓.</span></div>
        ${A.podeCriar ? '<button type="button" class="btn-primario" id="am-arpol-novo">🏢 Novo curso pela Arpol</button>' : ''}</div>
      <div id="am-arpol-form"></div>
      <div class="tav-lista">${lista.length ? lista.map(card).join('') : '<div class="tm-nada">Nenhum curso pela Arpol agendado.</div>'}</div></div>`;
  }
  async function recarregarAM() {
    const [d, av] = await Promise.all([api('/api/activemind'), api('/api/avisos').catch(() => null)]);
    AM.dados = d; AM.av = av || AM.av; abaActiveMind(AM.aba);
  }
  function htmlAmCursos(d) {
    const c = d.cursos || [];
    const form = d.podePublicar ? `<form class="am-card am-pub" id="am-form-curso" autocomplete="off">
        <div class="am-tit">📢 Publicar curso <small>todos recebem um alerta</small></div>
        <input id="am-c-titulo" maxlength="120" placeholder="Título do curso (ex.: NR-35 Trabalho em altura)" required>
        <textarea id="am-c-desc" maxlength="600" rows="2" placeholder="Descrição curta (opcional)"></textarea>
        <input id="am-c-url" maxlength="500" placeholder="Link do curso (opcional: vídeo, PDF, plataforma)">
        <label class="am-c-lim">📅 Inscrições até <input type="date" id="am-c-limite" min="${esc(d.hoje || '')}" required>
          <small>no dia seguinte a publicação é excluída automaticamente</small></label>
        <button type="submit" class="btn-primario">📢 Publicar curso</button><div id="am-c-msg" class="mod-msg"></div></form>` : '';
    const lista = c.length ? `<div class="am-cursos">${c.map(x => `<div class="am-card am-curso">
        <div class="am-curso-t"><b>${esc(x.titulo)}</b>${Date.now() - Date.parse(x.publicadoEm) < 7 * 864e5 ? '<span class="selo-novo mini">NOVO</span>' : ''}</div>
        ${x.descricao ? `<p>${esc(x.descricao)}</p>` : ''}
        ${x.limite ? amPrazo(x.limite, d.hoje) : ''}
        <div class="am-curso-rod"><span>${new Date(x.publicadoEm).toLocaleDateString('pt-BR')} · ${esc(x.publicadoPor || '')}</span>
          ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener" class="btn-mini">▶ Abrir curso</a>` : ''}
          ${d.podePublicar ? `<button type="button" class="btn-mini perigo" data-am-apagar="${esc(x.id)}">Apagar</button>` : ''}</div></div>`).join('')}</div>`
      : '';
    return htmlAmArpol() + `<div class="am-sep">🎓 Cursos publicados</div>` + form + lista;
  }
  // publicar / apagar curso
  $('#am-conteudo').addEventListener('submit', async e => {
    if (e.target.id !== 'am-form-curso') return; e.preventDefault();
    const msg = $('#am-c-msg');
    try {
      await api('/api/activemind', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'publicar', titulo: $('#am-c-titulo').value, descricao: $('#am-c-desc').value, url: $('#am-c-url').value, limite: $('#am-c-limite').value }) });
      AM.dados = await api('/api/activemind'); abaActiveMind('cursos');
      $('#am-c-msg').textContent = '✅ Curso publicado. Todos vão ver o alerta no cartão do Active Mind.';
    } catch (er) { msg.textContent = er.message; }
  });
  $('#am-conteudo').addEventListener('click', async e => {
    if (e.target.closest('#am-arpol-novo')) return formAvisoTeam('curso', { av: AM.av, alvo: '#am-arpol-form', depois: recarregarAM, msg: '#am-msg' });
    const en = e.target.closest('[data-am-encerrar]');
    if (en) {
      if (await dialogo({ titulo: 'Encerrar curso', texto: 'Encerrar o curso e tirar o alerta dos participantes?', botoes: [['nao', 'Não'], ['sim', 'Sim, encerrar', 'perigo']] }) !== 'sim') return;
      try { await api('/api/avisos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'encerrar', id: en.dataset.amEncerrar }) }); recarregarAM(); } catch (er) { $('#am-msg').textContent = er.message; }
      return;
    }
    const b = e.target.closest('[data-am-apagar]'); if (!b) return;
    if (await dialogo({ titulo: 'Apagar curso', texto: 'Apagar este curso da lista?', botoes: [['nao', 'Não'], ['sim', 'Sim, apagar', 'perigo']] }) !== 'sim') return;
    try { await api('/api/activemind', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'apagar', id: b.dataset.amApagar }) }); AM.dados = await api('/api/activemind'); abaActiveMind('cursos'); }
    catch (er) { $('#am-msg').textContent = er.message; }
  });
  // Game: o jogo roda num quadro (web/game/quiz.html). Ele manda o resultado por mensagem e o CTA grava no ranking.
  function htmlAmGame() {
    const nome = usuarioAtual?.nome || meuUsuario || '';
    return `<div class="am-game"><iframe id="am-game-frame" title="Game Active Mind" allow="fullscreen; autoplay" src="game/quiz.html?v=${encodeURIComponent(window.SAT_VERSAO || '')}#nome=${encodeURIComponent(nome)}"></iframe></div>`;
  }
  window.addEventListener('message', async e => {
    const fr = document.getElementById('am-game-frame');
    if (!fr || e.source !== fr.contentWindow || !e.data || e.data.tipo !== 'am-game-resultado') return;
    const d = e.data, responder = r => { try { fr.contentWindow.postMessage({ tipo: 'am-game-posicao', id: d.id, ...r }, '*'); } catch {} };
    try {
      const r = await api('/api/activemind', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'pontuar', modo: d.modo, valor: d.valor, acertos: d.acertos, total: d.total, segundos: d.segundos, porNivel: d.porNivel }) });
      responder(r);
      AM.rank = d.modo === 'avaliacao' ? 'avaliacao' : 'survival';
      api('/api/activemind').then(n => { AM.dados = n; }).catch(() => {});
    } catch (er) { responder({ ok: false, erro: er.message }); }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-am-rank]'); if (!b) return;
    AM.rank = b.dataset.amRank; abaActiveMind('dashboard');
  });
  $('#am-abas').addEventListener('click', e => { const b = e.target.closest('[data-am]'); if (b) abaActiveMind(b.dataset.am); });
  $('#btn-am-voltar').addEventListener('click', () => { $('#tela-activemind').classList.add('oculto'); abrirHub(); });
  // ---------- TST: treinamentos EAD, certificado e dashboard do moderador ----------
  // O treinamento roda num iframe (tst/treinamento.html) que conversa com este código por mensagens.
  // Se a internet cair, o andamento fica guardado no aparelho e é enviado quando voltar: a pessoa retoma de onde parou.
  const TS = { aba: 'treinamentos', dados: null, mod: false, dash: null, filtro: '', busca: '', player: null };
  const tsChave = (sufixo) => 'tst_' + String(meuUsuario || '').toLowerCase() + '_' + sufixo;
  const tsLer = (sufixo, padrao) => { try { return JSON.parse(localStorage.getItem(tsChave(sufixo)) || 'null') ?? padrao; } catch { return padrao; } };
  const tsGravar = (sufixo, v) => { try { if (v == null) localStorage.removeItem(tsChave(sufixo)); else localStorage.setItem(tsChave(sufixo), JSON.stringify(v)); } catch {} };
  const TS_ST = { 'nao-iniciado': ['Não iniciado', 'cinza'], andamento: ['Em andamento', 'ou'], reprovado: ['Refazer avaliação', 'at'], concluido: ['Concluído', 'ok'] };
  const tsPost = corpo => api('/api/tst', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const tsGet = q => api('/api/tst?' + new URLSearchParams(q));
  let tsDocs = null;
  const tsCarregarDocs = () => tsDocs || (tsDocs = new Promise((ok, no) => {
    if (window.TSTDoc) return ok();
    const s = document.createElement('script'); s.src = 'tst/documentos.js?v=' + VERSAO; s.onload = ok; s.onerror = () => { tsDocs = null; no(new Error('Não consegui carregar o gerador de documentos.')); }; document.head.appendChild(s);
  }));
  const tsMsg = (t, erro) => { const m = $('#tst-msg'); m.textContent = t || ''; m.classList.toggle('erro', !!erro); };

  // Envio do andamento: guarda o último estado de cada treinamento e reenvia até dar certo
  function tsEstado(online, pendente) { const f = $('#tst-frame'); if (f && f.contentWindow) f.contentWindow.postMessage({ tst: 'estado', online, pendente }, '*'); }
  let tsEnviando = null;
  function tsEnviar() {
    if (tsEnviando) return tsEnviando;
    tsEnviando = (async () => {
      let ok = true;
      for (const [curso, snap] of Object.entries(tsLer('fila', {}))) {
        try {
          await tsPost({ acao: 'salvar', curso, ...snap });
          const atual = tsLer('fila', {}); if (JSON.stringify(atual[curso]) === JSON.stringify(snap)) { delete atual[curso]; tsGravar('fila', Object.keys(atual).length ? atual : null); }
        } catch (e) {
          if (e.status && e.status < 500 && e.status !== 401) { const atual = tsLer('fila', {}); delete atual[curso]; tsGravar('fila', Object.keys(atual).length ? atual : null); }   // o servidor recusou: não adianta insistir
          else ok = false;
        }
      }
      tsEstado(ok && navigator.onLine !== false, !ok ? false : !!Object.keys(tsLer('fila', {})).length);
      return ok;
    })().finally(() => { tsEnviando = null; });
    return tsEnviando;
  }
  window.addEventListener('online', () => { if (token && meuUsuario) tsEnviar(); });
  setInterval(() => { if (token && meuUsuario && Object.keys(tsLer('fila', {})).length) tsEnviar(); }, 30000);

  // Chamadas do treinamento (iframe) → servidor
  async function tsRpc(metodo, a) {
    const curso = String(a.curso || 'nr6');
    if (metodo === 'iniciar') {
      const fila = Object.keys(tsLer('fila', {})).length ? await tsEnviar().catch(() => false) : true;
      let d;
      try { d = await tsGet({ curso }); tsGravar('inicio_' + curso, d); }
      catch (e) {
        if (e.status) throw e;
        d = tsLer('inicio_' + curso, null);   // sem internet: usa o que ficou guardado neste aparelho
        if (!d) throw Object.assign(new Error('Sem conexão. Abra o treinamento uma vez com internet para poder continuar offline.'), { rede: true });
      }
      const loc = tsLer('snap_' + curso, null), srv = d.andamento;
      if (loc && (!srv || loc.quando > (srv.atualizado || 0))) d = { ...d, andamento: { ...(srv || {}), modulo: loc.modulo, aba: loc.aba, feitos: [...new Set([...(srv ? srv.feitos : []), ...loc.feitos])], tempo: Math.max(loc.tempo, srv ? srv.tempo : 0) } };
      return d;
    }
    if (metodo === 'salvar') {
      const snap = { modulo: a.modulo, aba: a.aba, feitos: a.feitos, tempo: a.tempo, quando: a.quando };
      tsGravar('snap_' + curso, snap); const fila = tsLer('fila', {}); fila[curso] = snap; tsGravar('fila', fila);
      tsEstado(navigator.onLine !== false, true); tsEnviar();
      return { ok: true };
    }
    if (metodo === 'prova-iniciar') { if (!(await tsEnviar())) throw Object.assign(new Error('Sem conexão com o servidor.'), { rede: true }); return tsPost({ acao: 'prova-iniciar', curso }); }
    if (metodo === 'responder') return tsPost({ acao: 'responder', curso, q: a.q, i: a.i });
    if (metodo === 'andamento') return tsGet({ curso });
    if (metodo === 'certificado') return tsGet({ visao: 'certificado', curso });
    throw new Error('Pedido desconhecido.');
  }
  window.addEventListener('message', async e => {
    const f = $('#tst-frame'); if (!f || e.source !== f.contentWindow || !e.data || e.data.tst !== 'rpc') return;
    const { id, metodo, args } = e.data;
    const resp = (ok, dados, erro, rede) => f.contentWindow && f.contentWindow.postMessage({ tst: 'rpc-res', id, ok, dados, erro, rede }, '*');
    try { resp(true, await tsRpc(metodo, args || {})); } catch (er) { resp(false, null, er.message, !!er.rede || er.status == null); }
  });

  async function abrirTST() {
    $('#hub-msg').textContent = ''; tsMsg('');
    $('#tela-tst').classList.remove('oculto');
    TS.player = null; TS.aba = 'treinamentos'; abaTST('treinamentos');
    tsEnviar();
    try { TS.dados = await tsGet({}); tsGravar('lista', TS.dados); }
    catch (e) { TS.dados = e.status ? null : tsLer('lista', null); if (!TS.dados) tsMsg(e.message, true); else tsMsg('Sem conexão: mostrando o que está guardado neste aparelho.'); }
    TS.mod = !!(TS.dados && TS.dados.moderador);
    const P = TS.perm = (TS.dados && TS.dados.perm) || { treinamentos: true, certificados: true };
    const vis = { treinamentos: !!P.treinamentos, certificados: !!P.certificados || !!P.treinamentos, dashboard: !!P.dashboard, liberar: !!P.liberar };
    Object.entries(vis).forEach(([a, v]) => $(`#tst-abas [data-tst="${a}"]`).classList.toggle('oculto', !v));
    if (!vis[TS.aba]) TS.aba = Object.keys(vis).find(a => vis[a]) || 'treinamentos';
    abaTST(TS.aba);
  }
  async function abaTST(aba) {
    TS.aba = aba; TS.player = null; TS.det = null;
    document.querySelectorAll('#tst-abas .tst-aba').forEach(b => b.classList.toggle('ativa', b.dataset.tst === aba));
    const c = $('#tst-conteudo'); if (!TS.dados) { c.innerHTML = '<div class="tm-nada">Carregando…</div>'; return; }
    if (aba === 'dashboard') { c.innerHTML = '<div class="tm-nada">Carregando o dashboard…</div>'; try { TS.dash = await tsGet({ visao: 'moderador', curso: 'nr6' }); tsMsg(''); } catch (e) { tsMsg(e.message, true); return; } c.innerHTML = htmlTstDash(); return; }
    if (aba === 'liberar') { c.innerHTML = '<div class="tm-nada">Carregando a lista de pessoas…</div>'; try { TS.lib = await tsGet({ visao: 'liberacao', curso: 'nr6' }); TS.libSel = new Set(TS.lib.pessoas.filter(x => x.liberado).map(x => x.login)); TS.libBusca = ''; TS.libRestrito = TS.lib.atualizadoEm ? !!TS.lib.restrito : true; tsMsg(''); } catch (e) { tsMsg(e.message, true); return; } c.innerHTML = htmlTstLiberar(); return; }
    c.innerHTML = aba === 'certificados' ? htmlTstCerts() : htmlTstLista();
  }
  // Liberar curso: o moderador marca quem precisa fazer; a pessoa recebe o alerta e o curso aparece na aba Treinamentos
  function tsPessoasLib() {
    const q = (TS.libBusca || '').trim().toLowerCase();
    return TS.lib.pessoas.filter(x => !q || (x.nome + ' ' + x.login + ' ' + x.funcao).toLowerCase().includes(q));
  }
  function tsListaLib() {
    const l = tsPessoasLib();
    if (!l.length) return '<div class="tm-nada">Ninguém encontrado com essa busca.</div>';
    return l.map(x => `<label class="tst-lib-p${TS.libSel.has(x.login) ? ' marcado' : ''}"><input type="checkbox" data-tst-lib="${esc(x.login)}" ${TS.libSel.has(x.login) ? 'checked' : ''}>
      <span class="tst-lib-n"><b>${esc(x.nome)}</b><small>${esc(x.funcao)} · ${esc(x.login)}</small></span>${x.estado !== 'nao-iniciado' ? tsEtq(x.estado) : x.liberado ? '<span class="tst-etq ou">Liberado</span>' : ''}</label>`).join('');
  }
  function htmlTstLiberar() {
    const L = TS.lib, c = L.curso;
    return `<div class="tst-dash"><div class="tst-tit2">🔓 Liberar curso para: <small>${esc(c.titulo)}</small></div>
      <div class="tst-lib-modo"><label><input type="radio" name="tst-modo" value="1" ${TS.libRestrito ? 'checked' : ''}> <b>Somente as pessoas que eu marcar</b></label>
        <label><input type="radio" name="tst-modo" value="0" ${TS.libRestrito ? '' : 'checked'}> Todos que têm o módulo CTA TST</label></div>
      <div id="tst-lib-area" class="${TS.libRestrito ? '' : 'oculto'}">
        <div class="tst-barra"><input id="tst-lib-busca" type="search" placeholder="Buscar por nome, login ou função" value="${esc(TS.libBusca || '')}">
          <button type="button" class="btn-hub tst-btn sec" data-tst-libacao="todos">Marcar os da lista</button><button type="button" class="btn-hub tst-btn sec" data-tst-libacao="limpar">Limpar</button></div>
        <div class="tst-lib-cont"><b id="tst-lib-n">${TS.libSel.size}</b> pessoa(s) marcada(s)</div>
        <div id="tst-lib-lista" class="tst-lib-lista">${tsListaLib()}</div></div>
      <div class="tst-acoes" style="margin-top:12px"><button type="button" class="btn-hub tst-btn" data-tst-libacao="confirmar">✅ Confirmar liberação</button></div>
      <p class="tst-lib-nota">Quem for marcado recebe um alerta e já fica com o curso liberado na aba Treinamentos (o acesso ao módulo é dado automaticamente). Ao concluir, o aviso vai só para o moderador. Desmarcar uma pessoa tira o curso dela.${L.atualizadoEm ? ` Última liberação: ${tsData(L.atualizadoEm)}.` : ''}</p></div>`;
  }
  async function tsConfirmarLiberacao() {
    const btn = document.querySelector('[data-tst-libacao="confirmar"]'); if (btn) btn.disabled = true;
    try {
      const r = await tsPost({ acao: 'liberar', curso: 'nr6', restrito: !!TS.libRestrito, usuarios: [...TS.libSel] });
      tsMsg(r.restrito ? `Liberado para ${r.liberados} pessoa(s). ${r.novos} receberam o alerta agora${r.mantidos ? `; ${r.mantidos} que já tinham começado continuam com acesso` : ''}.` : 'Curso liberado para todos que têm o módulo CTA TST.');
      TS.lib = await tsGet({ visao: 'liberacao', curso: 'nr6' }); TS.libSel = new Set(TS.lib.pessoas.filter(x => x.liberado).map(x => x.login)); $('#tst-conteudo').innerHTML = htmlTstLiberar();
    } catch (e) { tsMsg(e.message, true); if (btn) btn.disabled = false; }
  }
  const tsData = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const tsEtq = est => { const [t, k] = TS_ST[est] || [est, 'cinza']; return `<span class="tst-etq ${k}">${t}</span>`; };
  function htmlTstLista() {
    const lista = TS.dados.cursos || [];
    if (!lista.length) return '<div class="tm-nada">Nenhum treinamento disponível.</div>';
    return '<div class="tst-lista">' + lista.map(c => {
      const botao = c.estado === 'concluido' ? 'Rever treinamento' : c.estado === 'nao-iniciado' ? 'Iniciar treinamento' : c.estado === 'reprovado' ? 'Refazer a avaliação' : 'Continuar de onde parei';
      return `<div class="tst-curso"><div class="tst-ic">🦺</div><div class="tst-info">
        <div class="tst-tit"><b>${esc(c.titulo)}</b> ${tsEtq(c.estado)}</div><div class="tst-sub">${esc(c.subtitulo)} · ${esc(c.empresa)} · ${c.cargaMin} min</div>
        <div class="tst-prog"><i style="width:${c.progresso}%"></i></div>
        <div class="tst-det">${c.modulosFeitos} de ${c.totalModulos} módulos${c.aproveitamento != null ? ` · Aproveitamento: <b>${c.aproveitamento}%</b>` : ''}${c.concluiu ? ` · Concluído em ${tsData(c.concluiu)}` : ''}${c.tentativas ? ` · ${c.tentativas} tentativa(s) na avaliação` : ''}</div>
        <div class="tst-acoes"><button type="button" class="btn-hub tst-btn" data-tst-abrir="${esc(c.id)}">▶ ${botao}</button>${c.estado === 'concluido' ? `<button type="button" class="btn-hub tst-btn sec" data-tst-meucert="${esc(c.id)}:pdf">🎓 Certificado (PDF)</button>` : ''}</div>
      </div></div>`; }).join('') + '</div>';
  }
  function htmlTstCerts() {
    const ok = (TS.dados.cursos || []).filter(c => c.estado === 'concluido');
    if (!ok.length) return '<div class="tm-nada">Você ainda não concluiu nenhum treinamento. Ao concluir, o certificado aparece aqui.</div>';
    return '<div class="tst-lista">' + ok.map(c => `<div class="tst-curso"><div class="tst-ic">🎓</div><div class="tst-info"><div class="tst-tit"><b>${esc(c.titulo)}</b> ${tsEtq('concluido')}</div>
      <div class="tst-sub">${esc(c.subtitulo)}</div><div class="tst-det">Concluído em ${tsData(c.concluiu)} · Aproveitamento: <b>${c.aproveitamento}%</b> · Código ${esc(c.codigo)}</div>
      <div class="tst-acoes"><button type="button" class="btn-hub tst-btn" data-tst-meucert="${esc(c.id)}:pdf">⬇ Exportar PDF</button><button type="button" class="btn-hub tst-btn sec" data-tst-meucert="${esc(c.id)}:png">⬇ Exportar imagem</button></div></div></div>`).join('') + '</div>';
  }
  function tsAbrirPlayer(id) {
    TS.player = id; tsMsg('');
    $('#tst-conteudo').innerHTML = `<iframe id="tst-frame" class="tst-frame" title="Treinamento" src="tst/treinamento.html?v=${esc(VERSAO)}#curso=${esc(id)}"></iframe>`;
  }
  async function tsBaixarCert(login, curso, formato) {
    try {
      tsMsg('Gerando o certificado…'); await tsCarregarDocs();
      const d = await tsGet({ visao: 'certificado', curso, ...(login ? { login } : {}) }), nome = `Certificado TST NR-06 ${TSTDoc.nomeArq(d.nome)}`;
      const r = formato === 'png' ? await TSTDoc.baixar(await TSTDoc.certificadoPNG(d), nome + '.png') : await TSTDoc.baixar(await TSTDoc.certificadoPDF(d), nome + '.pdf');
      tsMsg('Certificado gerado. ' + (r || ''));
    } catch (e) { tsMsg(e.message, true); }
  }

  // Dashboard do moderador
  function tsLinhasFiltradas() {
    const q = TS.busca.trim().toLowerCase();
    return TS.dash.linhas.filter(l => (!TS.filtro || l.estado === TS.filtro) && (!q || (l.nome + ' ' + l.login + ' ' + l.funcao).toLowerCase().includes(q)));
  }
  function htmlTstDash() {
    const k = TS.dash.kpi, kp = (ic, v, r) => `<div class="tst-kpi"><span>${ic}</span><b>${v}</b><small>${r}</small></div>`;
    return `<div class="tst-dash">
      <div class="tst-tit2">📊 ${esc(TS.dash.curso.titulo)} <small>${esc(TS.dash.curso.subtitulo)}</small></div>
      <div class="tst-kpis">${kp('👥', k.pessoas, 'Colaboradores')}${kp('✅', k.concluidos, 'Concluídos')}${kp('⏳', k.andamento, 'Em andamento')}${kp('🔁', k.reprovados, 'Refazer avaliação')}${kp('⚪', k.naoIniciados, 'Não iniciados')}${kp('⭐', k.media == null ? '—' : k.media + '%', 'Média dos aprovados')}</div>
      <div class="tst-barra">
        <select id="tst-filtro" aria-label="Situação"><option value="">Todas as situações</option>${Object.entries(TS_ST).map(([v, [t]]) => `<option value="${v}"${TS.filtro === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <input id="tst-busca" type="search" placeholder="Buscar por nome ou função" value="${esc(TS.busca)}">
        ${TS.perm && TS.perm.relatorios ? `<button type="button" class="btn-hub tst-btn sec" data-tst-exp="geral">📄 Relatório geral (PDF)</button>
        <button type="button" class="btn-hub tst-btn sec" data-tst-exp="csv">📊 Planilha (CSV)</button>` : ''}</div>
      <div class="tst-tabela-r"><table class="tst-tabela"><thead><tr><th>Colaborador</th><th>Função</th><th>Situação</th><th>Módulos</th><th>Aproveitamento</th><th>Tent.</th><th>Conclusão</th><th></th></tr></thead><tbody id="tst-corpo">${tsCorpo()}</tbody></table></div></div>`;
  }
  function tsCorpo() {
    const l = tsLinhasFiltradas();
    if (!l.length) return '<tr><td colspan="8" class="tm-nada">Ninguém encontrado com esse filtro.</td></tr>';
    return l.map(x => `<tr><td><b>${esc(x.nome)}</b><small>${esc(x.login)}</small></td><td>${esc(x.funcao)}</td><td>${tsEtq(x.estado)}</td><td>${x.modulosFeitos}/${x.totalModulos}</td>
      <td>${x.aproveitamento == null ? '—' : `<b>${x.aproveitamento}%</b>`}</td><td>${x.tentativas}</td><td>${x.concluiu ? tsData(x.concluiu) : '—'}</td>
      <td class="tst-tdacoes"><button type="button" class="btn-hub tst-btn mini" data-tst-rel="${esc(x.login)}">Relatório</button>${x.estado === 'concluido' ? `<button type="button" class="btn-hub tst-btn mini sec" data-tst-cert="${esc(x.login)}">🎓</button>` : ''}</td></tr>`).join('');
  }
  async function tsRelatorio(login) {
    const c = $('#tst-conteudo'); c.innerHTML = '<div class="tm-nada">Carregando o relatório…</div>';
    try { TS.det = await tsGet({ visao: 'usuario', curso: 'nr6', login }); tsMsg(''); } catch (e) { tsMsg(e.message, true); return abaTST('dashboard'); }
    const r = TS.det, s = r.resumo;
    c.innerHTML = `<div class="tst-dash"><button type="button" class="btn-hub tst-btn sec" data-tst-voltar>← Voltar ao dashboard</button>
      <div class="tst-tit2" style="margin-top:12px">${esc(r.pessoa.nome)} <small>${esc(r.pessoa.funcao)} · ${esc(r.curso.titulo)}</small></div>
      <div class="tst-kpis">${[['Situação', tsEtq(s.estado)], ['Módulos', `${s.modulosFeitos}/${s.totalModulos}`], ['Aproveitamento', s.aproveitamento == null ? '—' : s.aproveitamento + '%'], ['Tentativas', s.tentativas], ['Início', tsData(s.iniciou)], ['Conclusão', s.concluiu ? tsData(s.concluiu) : '—']]
        .map(([a, b]) => `<div class="tst-kpi"><small>${a}</small><b style="font-size:16px">${b}</b></div>`).join('')}</div>
      <div class="tst-tit2" style="font-size:15px">Módulos</div>
      <ul class="tst-mods">${r.modulos.map(m => `<li class="${m.feito ? 'f' : ''}">${m.feito ? '✔' : '○'} Módulo ${m.n} — ${esc(m.nome)}</li>`).join('')}</ul>
      <div class="tst-tit2" style="font-size:15px">Histórico da avaliação final</div>
      ${r.tentativas.length ? `<div class="tst-tabela-r"><table class="tst-tabela"><thead><tr><th>Data</th><th>Acertos</th><th>Nota</th><th>Tempo</th><th>Resultado</th></tr></thead><tbody>${r.tentativas.map(t => `<tr><td>${tsData(t.em)}</td><td>${t.acertos}/${t.total}</td><td><b>${t.pct}%</b></td><td>${Math.floor(t.segundos / 60)} min ${String(t.segundos % 60).padStart(2, '0')} s</td><td>${t.aprovado ? '<span class="tst-etq ok">Aprovado</span>' : '<span class="tst-etq at">Reprovado</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="tm-nada">Nenhuma tentativa registrada.</div>'}
      <div class="tst-acoes" style="margin-top:14px"><button type="button" class="btn-hub tst-btn" data-tst-exp="pessoa">⬇ Relatório do colaborador (PDF)</button>
        ${s.estado === 'concluido' ? `<button type="button" class="btn-hub tst-btn sec" data-tst-cert="${esc(r.pessoa.login)}">🎓 Certificado (PDF)</button><button type="button" class="btn-hub tst-btn sec" data-tst-certpng="${esc(r.pessoa.login)}">🎓 Certificado (imagem)</button>` : ''}</div></div>`;
  }
  async function tsExportar(tipo) {
    try {
      tsMsg('Gerando…'); await tsCarregarDocs();
      if (tipo === 'csv') await TSTDoc.baixar(TSTDoc.csv(tsLinhasFiltradas()), 'Dashboard TST NR-06.csv');
      else if (tipo === 'geral') await TSTDoc.baixar(await TSTDoc.pdfDeCanvas(await TSTDoc.relatorioGeral({ ...TS.dash, linhas: tsLinhasFiltradas() }), false), 'Relatorio geral TST NR-06.pdf');
      else if (tipo === 'pessoa') await TSTDoc.baixar(await TSTDoc.pdfDeCanvas([await TSTDoc.relatorioPessoa(TS.det)], false), `Relatorio TST NR-06 ${TSTDoc.nomeArq(TS.det.pessoa.nome)}.pdf`);
      tsMsg('Arquivo gerado.');
    } catch (e) { tsMsg(e.message, true); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('#tela-tst [data-tst-abrir], #tela-tst [data-tst-meucert], #tela-tst [data-tst-rel], #tela-tst [data-tst-cert], #tela-tst [data-tst-certpng], #tela-tst [data-tst-exp], #tela-tst [data-tst-voltar]'); if (!b) return;
    if (b.dataset.tstAbrir) tsAbrirPlayer(b.dataset.tstAbrir);
    else if (b.dataset.tstMeucert) { const [c, f] = b.dataset.tstMeucert.split(':'); tsBaixarCert('', c, f); }
    else if (b.dataset.tstRel) tsRelatorio(b.dataset.tstRel);
    else if (b.dataset.tstCert) tsBaixarCert(b.dataset.tstCert, 'nr6', 'pdf');
    else if (b.dataset.tstCertpng) tsBaixarCert(b.dataset.tstCertpng, 'nr6', 'png');
    else if (b.dataset.tstExp) tsExportar(b.dataset.tstExp);
    else if (b.hasAttribute('data-tst-voltar')) abaTST('dashboard');
  });
  document.addEventListener('input', e => { if (e.target.id === 'tst-lib-busca') { TS.libBusca = e.target.value; $('#tst-lib-lista').innerHTML = tsListaLib(); } });
  document.addEventListener('change', e => {
    const c = e.target.closest('#tela-tst [data-tst-lib]');
    if (c) { c.checked ? TS.libSel.add(c.dataset.tstLib) : TS.libSel.delete(c.dataset.tstLib); c.closest('.tst-lib-p').classList.toggle('marcado', c.checked); $('#tst-lib-n').textContent = TS.libSel.size; }
    if (e.target.name === 'tst-modo') { TS.libRestrito = e.target.value === '1'; $('#tst-lib-area').classList.toggle('oculto', !TS.libRestrito); }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('#tela-tst [data-tst-libacao]'); if (!b) return;
    const a = b.dataset.tstLibacao;
    if (a === 'todos') { tsPessoasLib().forEach(x => TS.libSel.add(x.login)); $('#tst-lib-lista').innerHTML = tsListaLib(); $('#tst-lib-n').textContent = TS.libSel.size; }
    else if (a === 'limpar') { TS.libSel.clear(); $('#tst-lib-lista').innerHTML = tsListaLib(); $('#tst-lib-n').textContent = 0; }
    else if (a === 'confirmar') tsConfirmarLiberacao();
  });
  document.addEventListener('input', e => { if (e.target.id === 'tst-busca') { TS.busca = e.target.value; const c = $('#tst-corpo'); if (c) c.innerHTML = tsCorpo(); } });
  document.addEventListener('change', e => { if (e.target.id === 'tst-filtro') { TS.filtro = e.target.value; const c = $('#tst-corpo'); if (c) c.innerHTML = tsCorpo(); } });
  $('#tst-abas').addEventListener('click', async e => { const b = e.target.closest('[data-tst]'); if (!b) return; const eraPlayer = !!TS.player; if (eraPlayer || !TS.dados) { try { TS.dados = await tsGet({}); tsGravar('lista', TS.dados); } catch {} } abaTST(b.dataset.tst); });
  $('#btn-tst-voltar').addEventListener('click', async () => {
    if (TS.player) { try { TS.dados = await tsGet({}); tsGravar('lista', TS.dados); } catch {} return abaTST('treinamentos'); }
    $('#tela-tst').classList.add('oculto'); abrirHub();
  });
  async function abrirFeedback() {
    $('#hub-msg').textContent = '';
    $('#tela-feedback').classList.remove('oculto');
    await carregarFeedback();
    abaFeedback(FB.aba);
  }
  async function carregarFeedback() {
    try {
      FB.dados = await api('/api/feedback');
      const d = FB.dados, op = (sel, obj, todos) => { const el = $(sel), v = el.value; el.innerHTML = (todos ? `<option value="">${todos}</option>` : '') + Object.entries(obj).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join(''); el.value = v; };
      op('#fb-area', Object.fromEntries(d.areas.map(a => [a, a])));
      op('#fb-f-tipo', d.tipos, 'Todos os tipos'); op('#fb-f-status', d.status, 'Todos os status');
      op('#fb-f-area', Object.fromEntries(d.areas.map(a => [a, a])), 'Todas as áreas');
      $('#fb-msg').textContent = '';
      if (FB.aba !== 'enviar') desenharFeedback();
    } catch (e) { $('#fb-msg').textContent = e.message; }
  }
  function abaFeedback(aba) {
    // Cliente: só Enviar e Meus. Equipe: Enviar, Mural, Meus e Clientes (com contador de feedbacks de cliente sem resposta)
    // Cliente: Enviar e Meus. Equipe sem gestão: Enviar, Meus e "Para mim" (o que a gerência liberou).
    // Gerência (administrador, gerente ou quem tem "Gerenciar feedbacks"): Enviar, Mural, Meus e Clientes.
    const cliente = !!FB.dados?.cliente, gestor = !!FB.dados?.gestor;
    const permitidas = cliente ? ['enviar', 'meus'] : gestor ? ['enviar', 'mural', 'meus', 'clientes'] : ['enviar', 'mural', 'meus'];
    document.querySelectorAll('#fb-abas .fb-aba').forEach(b => b.classList.toggle('oculto', !permitidas.includes(b.dataset.fb)));
    const abaMural = document.querySelector('#fb-abas [data-fb="mural"]');
    if (abaMural) abaMural.textContent = gestor ? '📋 Mural' : '📥 Para mim';
    if (!permitidas.includes(aba)) aba = 'enviar';
    const pend = (FB.dados?.itens || []).filter(f => f.cliente && !f.resposta).length, selo = $('#fb-selo-cli');
    if (selo) { selo.textContent = pend; selo.classList.toggle('oculto', cliente || !pend); }
    $('#fb-anonimo')?.closest('label')?.classList.toggle('oculto', cliente);
    FB.aba = aba;
    document.querySelectorAll('#fb-abas .fb-aba').forEach(b => b.classList.toggle('ativa', b.dataset.fb === aba));
    $('#fb-enviar').classList.toggle('oculto', aba !== 'enviar');
    $('#fb-lista').classList.toggle('oculto', aba === 'enviar');
    if (aba !== 'enviar') desenharFeedback();
  }
  const estrelas = n => n ? '<span class="fb-nota">' + '★'.repeat(n) + '<i>' + '★'.repeat(5 - n) + '</i></span>' : '';
  function desenharFeedback() {
    const d = FB.dados; if (!d) return;
    const cli = FB.aba === 'clientes';
    // Mural interno não mostra o que veio de cliente; a aba Clientes mostra só isso
    const paraMim = FB.aba === 'mural' && !d.gestor;
    let lista = FB.aba === 'meus' ? d.itens.filter(f => f.meu) : paraMim ? d.itens.filter(f => f.liberadoParaMim) : cli ? d.itens.filter(f => f.cliente) : d.itens.filter(f => !f.cliente);
    const base = paraMim ? d.itens.filter(f => f.liberadoParaMim) : cli ? d.itens.filter(f => f.cliente) : d.itens.filter(f => !f.cliente);
    const ft = $('#fb-f-tipo').value, fs = $('#fb-f-status').value, fa = $('#fb-f-area').value;
    if (ft) lista = lista.filter(f => f.tipo === ft);
    if (fs) lista = lista.filter(f => f.status === fs);
    if (fa) lista = lista.filter(f => f.area === fa);
    if ($('#fb-f-ordem').value === 'apoiados') lista = [...lista].sort((a, b) => b.apoios - a.apoios || b.criadoEm.localeCompare(a.criadoEm));
    const notas = base.filter(f => f.nota), media = notas.length ? (notas.reduce((s, f) => s + f.nota, 0) / notas.length).toFixed(1).replace('.', ',') : '—';
    const cont = st => base.filter(f => f.status === st).length;
    $('#fb-kpis').innerHTML = (cli
      ? [[base.length, 'Feedbacks de clientes'], [media + (notas.length ? ' ★' : ''), 'Satisfação média'], [base.filter(f => !f.resposta).length, 'Sem resposta'], [cont('analise') + cont('planejado'), 'Em andamento'], [cont('concluido'), 'Concluídos']]
      : [[base.length, 'Feedbacks'], [base.filter(f => f.tipo === 'sugestao').length, 'Sugestões'], [cont('analise') + cont('planejado'), 'Em andamento'], [cont('concluido'), 'Concluídos'], [media + (notas.length ? ' ★' : ''), 'Nota para a Arpol']])
      .map(([n, r]) => `<div><b>${n}</b><span>${r}</span></div>`).join('');
    const box = $('#fb-itens');
    if (!lista.length) { box.innerHTML = `<div class="tm-vazio">${FB.aba === 'meus' ? 'Você ainda não enviou feedback. Use a aba <b>✍️ Enviar</b>.' : paraMim ? 'Nenhum feedback foi liberado para você. A gerência libera os que você deve acompanhar.' : cli ? 'Nenhum feedback de cliente ainda. Quando um cliente enviar pelo CTA, ele aparece aqui.' : 'Nenhum feedback com esses filtros.'}</div>`; return; }
    box.innerHTML = lista.map(f => `<div class="fb-card" data-id="${esc(f.id)}">
      <div class="fb-topo"><span class="fb-tipo-b">${FB_TIPO_IC[f.tipo] || ''} ${esc(d.tipos[f.tipo] || f.tipo)}</span><span class="fb-area-b">${esc(f.area)}</span>${f.cliente && !d.cliente ? '<span class="fb-cli-b">🤝 Cliente</span>' : ''}
        <span class="fb-st" style="background:${FB_ST_COR[f.status] || '#888'}">${esc(d.status[f.status] || f.status)}</span></div>
      <div class="fb-tit">${esc(f.titulo)}</div>
      <div class="fb-txt">${esc(f.texto).replace(/\n/g, '<br>')}</div>
      <div class="fb-rodape"><span>${f.autor ? esc(f.autor) : '🙈 Anônimo'}${f.anonimo && f.meu ? ' (enviado por você)' : ''} · ${fmtData(f.criadoEm)}</span>${estrelas(f.nota)}
        ${d.cliente ? '' : `<button type="button" class="fb-apoio ${f.apoiei ? 'on' : ''}" data-fb-apoiar title="${f.apoiei ? 'Retirar apoio' : 'Apoiar'}">👍 ${f.apoios}</button>`}
        ${f.meu || d.gestor ? '<button type="button" class="fb-apagar" data-fb-apagar title="Apagar">🗑️</button>' : ''}</div>
      ${d.gestor ? `<div class="fb-lib">${(f.liberados || []).length ? `🔓 Liberado para: <b>${f.liberados.map(x => esc((d.pessoas || []).find(p => p.usuario.toLowerCase() === x.toLowerCase())?.nome || x)).join(', ')}</b>` : '🔒 Só a gerência vê'}
        <button type="button" class="btn-mini" data-fb-liberar>🔓 Liberar para…</button></div>` : ''}
      ${f.resposta ? `<div class="fb-resp"><b>Resposta${f.respostaPor ? ' de ' + esc(f.respostaPor) : ''}:</b> ${esc(f.resposta).replace(/\n/g, '<br>')}</div>` : ''}
      ${d.gestor ? `<div class="fb-gestor"><select data-fb-st>${Object.entries(d.status).map(([k, n]) => `<option value="${k}" ${k === f.status ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <textarea data-fb-resp rows="2" maxlength="2000" placeholder="${f.cliente ? 'Responder ao cliente (ele verá a resposta)' : 'Responder (o autor e quem foi liberado verão)'}">${esc(f.resposta)}</textarea><button type="button" class="btn-primario" data-fb-salvar>Salvar</button></div>` : ''}
    </div>`).join('');
  }
  // A gerência escolhe quem pode ver este feedback (ex.: um supervisor)
  async function liberarFeedback(id) {
    const d = FB.dados, f = d.itens.find(x => x.id === id); if (!f) return;
    const marcados = new Set((f.liberados || []).map(x => x.toLowerCase()));
    const pessoas = (d.pessoas || []).filter(p => p.usuario.toLowerCase() !== meuUsuario.toLowerCase() && !['admin', 'diretor', 'gerente'].includes(p.nivel));
    const lista = pessoas.map(p => `<label class="fb-lib-item"><input type="checkbox" value="${esc(p.usuario)}" ${marcados.has(p.usuario.toLowerCase()) ? 'checked' : ''}>
      <span>${esc(p.nome)}</span><small>${esc(nomeNivel(p.nivel))}</small></label>`).join('');
    let caixa = null;
    const r = await dialogo({ titulo: '🔓 Liberar feedback', texto: `Quem pode ver “<b>${esc(f.titulo)}</b>”? Administrador e gerentes sempre veem.`,
      extra: `<input type="search" class="fb-lib-busca" placeholder="Buscar pessoa…"><div class="fb-lib-lista">${lista || '<div class="tm-nada">Ninguém para liberar.</div>'}</div>`,
      botoes: [['nao', 'Cancelar'], ['sim', 'Salvar', 'primario']],
      aoAbrir: () => {
        caixa = $('#dlg-extra');
        caixa.querySelector('.fb-lib-busca').addEventListener('input', ev => { const q = semAcento(ev.target.value); caixa.querySelectorAll('.fb-lib-item').forEach(l => l.classList.toggle('oculto', q && !semAcento(l.textContent).includes(q))); });
      } });
    if (r !== 'sim' || !caixa) return;
    const para = [...caixa.querySelectorAll('.fb-lib-item input:checked')].map(i => i.value);
    acaoFeedback({ acao: 'liberar', id, para }, para.length ? `Liberado para ${para.length} pessoa${para.length === 1 ? '' : 's'}.` : 'Agora só a gerência vê este feedback.');
  }
  async function acaoFeedback(dados, ok) {
    try { FB.dados = await api('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dados) }); desenharFeedback(); $('#fb-msg').textContent = ok || ''; return true; }
    catch (e) { $('#fb-msg').textContent = e.message; return false; }
  }
  $('#fb-estrelas').addEventListener('click', e => {
    const b = e.target.closest('button[data-n]'); if (!b) return;
    FB.nota = FB.nota === +b.dataset.n ? 0 : +b.dataset.n;
    $('#fb-estrelas').querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.n <= FB.nota));
  });
  $('#form-fb').addEventListener('submit', async e => {
    e.preventDefault();
    const ok = await acaoFeedback({ acao: 'enviar', tipo: document.querySelector('input[name="fb-tipo"]:checked').value, area: $('#fb-area').value,
      titulo: $('#fb-titulo').value, texto: $('#fb-texto').value, nota: FB.nota, anonimo: $('#fb-anonimo').checked }, '✅ Obrigado! Seu feedback foi enviado.');
    if (ok) { $('#fb-titulo').value = ''; $('#fb-texto').value = ''; $('#fb-anonimo').checked = false; FB.nota = 0; $('#fb-estrelas').querySelectorAll('button').forEach(x => x.classList.remove('on')); abaFeedback('meus'); $('#fb-msg').textContent = '✅ Obrigado! Seu feedback foi enviado.'; }
  });
  ['#fb-f-tipo', '#fb-f-status', '#fb-f-area', '#fb-f-ordem'].forEach(s => $(s).addEventListener('change', desenharFeedback));
  $('#tela-feedback').addEventListener('click', async e => {
    const aba = e.target.closest('.fb-aba'); if (aba) return abaFeedback(aba.dataset.fb);
    const card = e.target.closest('.fb-card'); if (!card) return;
    const id = card.dataset.id;
    if (e.target.closest('[data-fb-apoiar]')) return acaoFeedback({ acao: 'apoiar', id });
    if (e.target.closest('[data-fb-liberar]')) return liberarFeedback(id);
    if (e.target.closest('[data-fb-salvar]')) return acaoFeedback({ acao: 'responder', id, status: card.querySelector('[data-fb-st]').value, resposta: card.querySelector('[data-fb-resp]').value }, 'Resposta salva.');
    if (e.target.closest('[data-fb-apagar]')) {
      if (await dialogo({ titulo: 'Apagar feedback', texto: 'Tem certeza que quer apagar este feedback?', botoes: [['nao', 'Não'], ['sim', 'Sim, apagar', 'perigo']] }) === 'sim') acaoFeedback({ acao: 'apagar', id }, 'Feedback apagado.');
    }
  });
  $('#btn-fb-voltar').addEventListener('click', () => { $('#tela-feedback').classList.add('oculto'); abrirHub(); });

  // ---------- tela principal: mostrar todos os módulos ou só os liberados para o usuário ----------
  const chaveFiltroHub = () => 'cta_filtro_mod:' + (meuUsuario || '').toLowerCase();
  function aplicarFiltroHub() {
    // padrão: só os módulos liberados; "Todos" fica guardado se a pessoa escolher
    const modo = guardar.ler(chaveFiltroHub()) === 'todos' ? 'todos' : 'liberados';
    $('#hub-filtro').querySelectorAll('input').forEach(i => { i.checked = i.value === modo; });
    $('#hub-grade').querySelectorAll('.card-hub[data-chave]').forEach(c => c.classList.toggle('oculto-filtro', modo === 'liberados' && c.classList.contains('bloqueado')));
  }
  $('#hub-filtro').addEventListener('change', e => {
    const v = e.target.checked ? e.target.value : (e.target.value === 'todos' ? 'liberados' : 'todos');
    guardar.salvar(chaveFiltroHub(), v === 'todos' ? 'todos' : null);
    aplicarFiltroHub();
  });

  // ---------- voz em ambiente barulhento (casa de máquinas, obra…) ----------
  const ruidoso = () => guardar.ler('cta_ruidoso') === '1';
  // Microfone: cancelamento de eco, supressão de ruído e, onde o aparelho oferece, isolamento da voz de quem fala perto
  const AUDIO_VOZ = () => ({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, voiceIsolation: true });
  { const chk = $('#chk-ruidoso'); if (chk) { chk.checked = ruidoso(); chk.addEventListener('change', () => guardar.salvar('cta_ruidoso', chk.checked ? '1' : null)); } }

  // ---------- início ----------
  function iniciar(u) {
    usuarioAtual = u;
    NOME = u.pedirNome ? '' : (String(u.nome || u.usuario || '').trim().split(/\s+/)[0] || '');
    if (u.trocarSenha) { abrirSenha(true); return; }
    if (u.pedirNome) { abrirNome(true); return; }   // moderador informa o próprio nome antes de começar
    souAdmin = u.papel === 'admin'; meuUsuario = u.usuario; meuNivel = u.nivel || (souAdmin ? 'admin' : 'tecnico');
    // sem a Matriz liberada: nem pede os alertas dela
    if (Array.isArray(u.abasTeam)) MZ_ALERTA.sem = u.abasTeam.includes('matriz') ? null : u.usuario;
    souGerencia = souAdmin || !!u.gerencia;
    if (!window.__ctaPing) window.__ctaPing = setInterval(() => { if (token && !document.hidden) api('/api/ping').catch(() => {}); }, 60_000);
    souCliente = !!u.somenteLeitura || meuNivel === 'cliente';
    document.body.classList.toggle('perfil-cliente', souCliente);
    // Cliente: nas Configurações aparece o logo do CTA no lugar do CyberBot
    { const im = $('#modal-sobre .logo-login'); if (souCliente) { im.removeAttribute('data-avatar'); im.src = 'assets/cta-oficial.jpg'; } else if (!im.hasAttribute('data-avatar')) { im.setAttribute('data-avatar', ''); im.src = 'assets/avatar.png'; } }
    // Cliente: a versão aparece sempre como "CTA V2.0"
    document.querySelectorAll('[data-versao]').forEach(el => { el.textContent = souCliente ? 'CTA V2.0' : rotulo(VERSAO); });
    $('#usuario-logado').textContent = `Conectado como ${u.nome || u.usuario} · ${niveisMod[meuNivel] || 'Técnico'}`;
    $('#btn-moderador').classList.toggle('oculto', !souGerencia);
    carregarPartesIA();
    $('#ia-prov').classList.toggle('oculto', !souAdmin);
    $('#btn-moderador').textContent = souAdmin ? '🛡️ Painel do CTA Administrador' : '🛡️ Cadastros de usuários';
    abrirHub();
    iniciarAssistente();
    if (iniciado) return;
    iniciado = true;
    const assistente = VOZ === 'f' ? 'a Ona' : 'o On';
    const msg = CFG.boasVindas.replace('{ASSISTENTE}', assistente).replace(/Eu sou o CTA Cyber Bot\./, `Eu sou ${assistente}, do CTA Cyber Bot.`);
    adicionar('sat', NOME ? msg.replace(/^Olá!/, `Olá, ${NOME}!`) : msg);
    verificarServidor();
    setInterval(verificarServidor, 60000);
    verificarAtualizacao(false);
  }

  if (!API && !NATIVO && location.protocol.startsWith('http')) API = location.origin;
  if (!token || !API) mostrarLogin();
  else api('/api/eu').then(iniciar).catch(e => { if (token) mostrarLogin(e.message.includes('fetch') ? 'Sem conexão com o servidor.' : ''); });
})();
