/* CTA HUB (com o módulo CTA CyberBot) | app (mesmo código no Windows, Android e navegador) */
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
    if (!r.ok) throw new Error(dados.erro || `Falha de conexão (${r.status})`);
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
    alternarConversa(false);
    document.body.dataset.logado = 'nao'; if (DT.ativo) cancelarDitado(); fecharMic(); atualizarFab();
    if (RT.ativo) encerrarTempoReal();
    FLUT.ligado = false;
    token = null; guardar.salvar('sat_token', null);
    $('#modal-sobre').classList.add('oculto');
    $('#tela-hub').classList.add('oculto');
    $('#tela-modulo').classList.add('oculto'); $('#modulo-frame').src = 'about:blank'; moduloAberto = null;
    $('#tela-painel').classList.add('oculto'); $('#tela-supply').classList.add('oculto');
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
        throw new Error('Esse endereço não é um servidor do CTA HUB. Confira o campo "Servidor".');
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
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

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
    if (extras.videos?.length) {
      const v = document.createElement('div'); v.className = 'videos-msg';
      extras.videos.forEach(x => v.appendChild(cardVideo(x)));
      div.appendChild(v);
    }
    $('#mensagens').appendChild(div);
    div.scrollIntoView({ behavior: 'smooth', block: 'end' });
    return div;
  }

  let veioDaVoz = false;
  async function perguntar(texto, daVoz = false) {
    veioDaVoz = daVoz;
    texto = texto.trim();
    if (!texto || ocupado) return;
    ocupado = true;
    pararFala();
    adicionar('usuario', texto);
    const aguarde = adicionar('sat', '');
    aguarde.innerHTML = '<span class="digitando"><span></span><span></span><span></span></span>';
    try {
      const r = await api('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mensagem: texto, historico, voz: VOZ, canal: veioDaVoz ? 'voz' : 'texto', plataforma: plataforma() }),
      });
      aguarde.remove();
      if (typeof r.resposta !== 'string') throw new Error('o servidor não enviou resposta.');
      const bolha = adicionar('sat', r.resposta, r);
      if (r.idMensagem) adicionarAvaliacao(bolha, r.idMensagem);
      historico.push({ role: 'user', content: texto }, { role: 'assistant', content: r.resposta });
      if (falarAtivo()) await falar(r.resposta + (r.videos?.length ? ' Separei vídeos que podem ajudar.' : ''));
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

  async function falar(texto) {
    const t = textoParaFala(texto);
    if (!t) return;
    // Apps instalados (Windows e Android): voz natural masculina/feminina gerada pelo servidor
    if (ELECTRON || NATIVO) {
      try { await tocarFalaServidor(t); return; }
      catch (e) { console.warn('Voz do servidor indisponível:', e.message); }
    }
    // Reserva no celular: voz do próprio Android (tom mais grave/agudo conforme a escolha)
    if (NATIVO && cap.Plugins.TextToSpeech) {
      try { await cap.Plugins.TextToSpeech.speak({ text: t, lang: CFG.idioma, rate: CFG.velocidadeFala, pitch: VOZ === 'f' ? 1.15 : 0.85, volume: 1 }); } catch {}
      return;
    }
    if (!('speechSynthesis' in window)) return;
    const vozes = speechSynthesis.getVoices();
    const nomes = VOZ === 'f' ? /francisca|thalita|maria|luciana|female|feminin/i : /antonio|daniel|ricardo|male|masculin/i;
    const voz = vozes.find(v => v.lang.startsWith('pt') && nomes.test(v.name))
      || vozes.find(v => v.lang === CFG.idioma && /natural|online/i.test(v.name))
      || vozes.find(v => v.lang === CFG.idioma) || vozes.find(v => v.lang.startsWith('pt'));
    // Frases curtas: alguns motores cortam falas longas
    const frases = t.match(/[^.!?]+[.!?]*/g) || [t];
    for (const frase of frases) {
      await new Promise(ok => {
        const u = new SpeechSynthesisUtterance(frase.trim());
        u.lang = CFG.idioma; u.rate = CFG.velocidadeFala; if (voz) u.voice = voz;
        u.onend = u.onerror = ok;
        speechSynthesis.speak(u);
      });
      if (falaInterrompida) break;
    }
    falaInterrompida = false;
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
    if (RT.flutuante && quem !== 'usuario' && texto.trim()) mostrarBalao(texto);
    $('#conversa-legenda').appendChild(div);
    div.scrollIntoView({ block: 'end' });
    return div;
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
      RT.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      // No celular: voz pelo alto-falante durante a conversa
      if (NATIVO) await cap.Plugins.AudioModo?.chamada().catch(() => {});
      // 2) Chave temporária gerada pelo servidor
      const { chave } = await api('/api/conversa/sessao', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ambiente: NATIVO ? 'near_field' : 'far_field', voz: VOZ }),
      });
      if (!RT.ativo) return encerrarTempoReal();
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
      if (!r.ok) throw new Error('o serviço de voz recusou a conexão (' + r.status + ').');
      await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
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
        if (t && RX_DESATIVAR.test(semAcento(t))) {
          try { RT.dc?.readyState === 'open' && RT.dc.send(JSON.stringify({ type: 'response.cancel' })); } catch {}
          desativarBot(); break;
        }
        if (t) { legenda('usuario', t); adicionar('usuario', t); historico.push({ role: 'user', content: t }); registrarFala('user', t); }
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
        if (!RT.legendaSat) RT.legendaSat = legenda('sat', ' ');
        RT.legendaSat.textContent += ev.delta || '';
        if (RT.flutuante) mostrarBalao(RT.legendaSat.textContent, true);
        RT.legendaSat.scrollIntoView({ block: 'end' });
        break;
      case 'response.output_audio_transcript.done':
      case 'response.audio_transcript.done': {
        // Na tela, o nome do assistente aparece escrito em russo
        const t = (ev.transcript || RT.legendaSat?.textContent || '').trim();
        if (RT.legendaSat) RT.legendaSat.textContent = t; else legenda('sat', t);
        RT.legendaSat = null;
        if (t) { adicionar('sat', t); historico.push({ role: 'assistant', content: t }); registrarFala('assistant', t); }
        break;
      }
      case 'response.function_call_arguments.done': {
        if (ev.name === 'abrir_aplicacao') {
          let args = {}; try { args = JSON.parse(ev.arguments || '{}'); } catch {}
          const resultado = await irPara(args.destino || '', args.nome || '');
          if (RT.dc?.readyState === 'open') {
            RT.dc.send(JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: ev.call_id, output: JSON.stringify(resultado) } }));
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

  function registrarFala(papel, texto) {
    api('/api/conversa/registrar', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ papel, texto, plataforma: plataforma() }) }).catch(() => {});
  }

  function encerrarTempoReal() {
    RT.ativo = false;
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
      await api('/api/minha-senha', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nova, atual: $('#senha-atual').value }) });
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
      else { NOME = r.nome.split(/\s+/)[0]; usuarioAtual = u; $('#hub-ola').textContent = `Olá, ${NOME}!`; $('#usuario-logado').textContent = `Conectado como ${r.nome}${souAdmin ? ' · Moderador' : ''}`; }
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
        $('#atualizacao-msg').textContent = 'Instalando… o CTA HUB vai fechar e abrir de novo sozinho.';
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
        ? 'Permita "Instalar apps desconhecidos" para o CTA HUB na tela que abriu, volte e toque em Atualizar novamente.'
        : 'Falha na atualização: ' + m;
    } finally { botao.disabled = false; }
  }

  // ---------- painel do moderador ----------
  let souAdmin = false, meuUsuario = '';
  function msgMod(t, erro = false) { const m = $('#mod-msg'); m.textContent = t; m.classList.toggle('erro', erro); }

  // Chips de módulos (marcar o que o usuário pode abrir)
  function chipsModulos(marcados, aoMudar) {
    const frag = document.createDocumentFragment();
    for (const p of projetosHub.concat([{ chave: 'implantacao', nome: 'Painel · Implantação' }])) {
      const c = document.createElement('label');
      c.className = 'chip-mod' + (marcados.includes(p.chave) ? ' marcado' : '');
      c.innerHTML = `<input type="checkbox" value="${esc(p.chave)}" ${marcados.includes(p.chave) ? 'checked' : ''}> ${esc(p.nome.replace(/^CTA\s+/i, ''))}`;
      const cb = c.querySelector('input');
      cb.addEventListener('change', () => { c.classList.toggle('marcado', cb.checked); aoMudar && aoMudar(); });
      frag.appendChild(c);
    }
    return frag;
  }
  const marcadosEm = el => [...el.querySelectorAll('.chip-mod input:checked')].map(i => i.value);
  function desenharChipsNovo() { const box = $('#nu-modulos'); box.innerHTML = ''; box.appendChild(chipsModulos([])); }

  function desenharUsuarios(lista) {
    const box = $('#lista-usuarios'); box.innerHTML = '';
    for (const u of lista) {
      const l = document.createElement('div');
      l.className = 'linha-usuario' + (u.ativo ? '' : ' inativo');
      l.innerHTML = `<div class="info"><b>${esc(u.nome || u.usuario)}</b>
        <span class="papel ${u.papel}">${esc(u.usuario)} · ${u.papel === 'admin' ? 'Moderador' : 'Técnico'}${u.ativo ? '' : ' · desativado'}</span></div>
        <button data-a="senha">Senha</button>
        ${u.usuario === meuUsuario ? '' : `<button data-a="${u.ativo ? 'desativar' : 'ativar'}">${u.ativo ? 'Desativar' : 'Ativar'}</button>`}
        <div class="acessos"><span class="rot">Acesso:</span></div>`;
      const acessos = l.querySelector('.acessos');
      if (u.papel === 'admin') acessos.insertAdjacentHTML('beforeend', '<span class="todos">todos os módulos (moderador)</span>');
      else {
        let espera;
        acessos.appendChild(chipsModulos(u.modulos || [], () => {
          clearTimeout(espera);
          espera = setTimeout(async () => {
            try {
              await api('/api/moderador/usuarios', { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ acao: 'modulos', usuario: u.usuario, modulos: marcadosEm(acessos) }) });
              msgMod(`Acessos de ${u.nome || u.usuario} salvos.`);
            } catch (e) { msgMod(e.message, true); }
          }, 500);
        }));
      }
      l.querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
        const acao = b.dataset.a;
        if (acao !== 'senha') return acaoUsuario({ acao, usuario: u.usuario }, 'Usuário atualizado.');
        // Troca de senha inline (o Windows/Electron não tem janela "prompt")
        const campo = document.createElement('input');
        campo.placeholder = 'Nova senha'; campo.style.cssText = 'width:110px;padding:6px;border-radius:8px;border:1px solid #12324a;background:#020818;color:#dceef8';
        const ok = document.createElement('button'); ok.textContent = 'OK';
        b.replaceWith(campo); campo.after(ok); campo.focus();
        const enviarSenha = () => acaoUsuario({ acao: 'senha', usuario: u.usuario, senha: campo.value }, `Senha de ${u.usuario} alterada.`);
        ok.addEventListener('click', enviarSenha);
        campo.addEventListener('keydown', ev => { if (ev.key === 'Enter') enviarSenha(); });
      }));
      box.appendChild(l);
    }
  }

  async function acaoUsuario(dados, ok) {
    try {
      const r = await api('/api/moderador/usuarios', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dados) });
      desenharUsuarios(r.usuarios); msgMod(ok); return true;
    } catch (e) { msgMod(e.message, true); return false; }
  }

  async function abrirModerador() {
    $('#modal-sobre').classList.add('oculto');
    $('#modal-moderador').classList.remove('oculto');
    msgMod('Carregando…');
    try {
      if (!projetosHub.length || projetosHub.some(p => p.liberado === undefined)) projetosHub = (await api('/api/hub/projetos')).projetos || projetosHub;
      desenharChipsNovo();
      desenharUsuarios((await api('/api/moderador/usuarios')).usuarios); msgMod('');
    }
    catch (e) { msgMod(e.message, true); }
  }

  $('#btn-moderador').addEventListener('click', abrirModerador);

  document.querySelectorAll('.aba-mod').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.aba-mod').forEach(x => x.classList.toggle('ativa', x === b));
    document.querySelectorAll('.painel-mod').forEach(p => p.classList.toggle('ativo', p.id === 'mod-' + b.dataset.mod));
    msgMod('');
    if (b.dataset.mod === 'conteudos') { carregarConteudos(); carregarNuvens(); }
    if (b.dataset.mod === 'casos') carregarCasos();
    if (b.dataset.mod === 'resumo') carregarResumo();
  }));

  const ICONE = { manual: '📄', video: '🎬', audio: '🎙️', nota: '📝', caso: '✅' };
  const STATUS = { pronto: 'pronto', processando: 'processando…', erro: 'erro' };
  async function carregarConteudos() {
    const box = $('#lista-conteudos'); box.innerHTML = '<div class="vazio">Carregando…</div>';
    try {
      const { conteudos } = await api('/api/moderador/conteudos');
      box.innerHTML = conteudos.length ? '' : '<div class="vazio">Nenhum conteúdo ainda. Envie o primeiro manual!</div>';
      for (const c of conteudos) {
        const l = document.createElement('div'); l.className = 'linha-usuario';
        const det = [c.marca, c.modelo, c.paginas ? c.paginas + ' pág.' : '', c.duracao_seg ? Math.round(c.duracao_seg / 60) + ' min' : ''].filter(Boolean).join(' · ');
        l.innerHTML = `<div class="info"><b>${ICONE[c.tipo] || ''} ${esc(c.titulo)}</b><span class="papel">${esc(det)}${c.erro ? ' · ⚠ ' + esc(c.erro) : ''}</span></div>
          <span class="status-ct ${c.status}">${STATUS[c.status] || c.status}</span><button data-apagar>Apagar</button>`;
        l.querySelector('[data-apagar]').addEventListener('click', async () => {
          if (!confirmarAcao(`Apagar "${c.titulo}" da base?`)) return;
          try { await api('/api/moderador/conteudo/apagar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: c.id }) }); carregarConteudos(); }
          catch (e) { msgMod(e.message, true); }
        });
        box.appendChild(l);
      }
      if (conteudos.some(c => c.status === 'processando')) setTimeout(() => { if (!$('#mod-conteudos').classList.contains('ativo')) return; carregarConteudos(); }, 8000);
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

  $('#form-conteudo').addEventListener('submit', e => {
    e.preventDefault();
    const arq = $('#ct-arquivo').files[0];
    const meta = { tipo: $('#ct-tipo').value, titulo: $('#ct-titulo').value.trim(), marca: $('#ct-marca').value.trim(),
      modelo: $('#ct-modelo').value.trim(), equipamento: $('#ct-equipamento').value.trim(), assunto: $('#ct-assunto').value.trim(),
      link: $('#ct-link').value.trim(), texto: $('#ct-texto').value.trim(), arquivo: arq?.name };
    if (meta.tipo === 'pasta' && !meta.link) return msgMod('Cole o link da pasta da nuvem.', true);
    if (meta.tipo !== 'pasta' && !meta.titulo) return msgMod('Informe o título.', true);
    if (!arq && !meta.texto && !meta.link) return msgMod('Escolha um arquivo, cole um link ou escreva o texto.', true);
    if (arq && arq.size > 50 * 1024 * 1024) return msgMod('Arquivo maior que 50 MB. Divida em partes ou comprima.', true);
    const botao = e.submitter || $('#form-conteudo button[type=submit]'); botao.disabled = true;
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
        msgMod(d.quantidade ? `Pasta importada: ${d.quantidade} arquivo(s) sendo lidos. Pode levar alguns minutos.` : 'Enviado! O CTA está lendo o conteúdo. Arquivos grandes podem levar alguns minutos.');
        e.target.reset(); carregarConteudos();
      } else msgMod(d.erro || 'Falha no envio (' + xhr.status + ').', true);
    };
    xhr.onerror = () => { botao.disabled = false; $('#ct-barra').classList.add('oculto'); msgMod('Falha de conexão no envio.', true); };
    xhr.send(arq || null);
  });

  async function carregarCasos() {
    const box = $('#lista-casos'); box.innerHTML = '<div class="vazio">Carregando…</div>';
    try {
      const { casos } = await api('/api/moderador/casos');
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
      $('#resumo-negativas').innerHTML = (r.negativas || []).map(l => `<div>${esc(l.texto.slice(0, 160))}…${l.comentario ? '<br><i>' + esc(l.comentario) + '</i>' : ''}</div>`).join('') || '<div>Nenhuma ainda.</div>';
    } catch (e) { msgMod(e.message, true); }
  }
  $('#form-novo-usuario').addEventListener('submit', async e => {
    e.preventDefault();
    const feito = await acaoUsuario({ acao: 'adicionar', usuario: $('#nu-usuario').value.trim(), nome: $('#nu-nome').value.trim(),
      senha: $('#nu-senha').value, papel: $('#nu-papel').value, modulos: marcadosEm($('#nu-modulos')) }, 'Usuário adicionado.');
    if (feito) { e.target.reset(); desenharChipsNovo(); }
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
  $('#link-privacidade').addEventListener('click', e => { e.preventDefault(); abrirLink((API || location.origin) + '/privacidade.html'); });
  $('#link-servidor').addEventListener('click', e => { e.preventDefault(); $('#campo-servidor').classList.toggle('oculto'); });
  // "Painel do moderador" só aparece nas configurações abertas a partir da tela principal (HUB)
  function ajustarBotaoModerador() {
    const naPrincipal = !$('#tela-hub').classList.contains('oculto')
      && ['#tela-painel', '#tela-supply', '#tela-modulo'].every(id => $(id).classList.contains('oculto'));
    $('#btn-moderador').classList.toggle('oculto', !(souAdmin && naPrincipal));
  }
  $('#btn-menu').addEventListener('click', () => { ajustarBotaoModerador(); $('#modal-sobre').classList.remove('oculto'); if (!novaVersao) verificarAtualizacao(true); });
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
  const imagemDe = p => p.chave === 'cyberbot' && !p.imagem ? 'assets/projeto-cyberbot.jpg' : p.imagem;

  function capaHtml(p) {
    const img = imagemDe(p);
    return img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<span>${esc(p.icone || '📁')}</span>`;
  }

  function desenharHub() {
    const grade = $('#hub-grade');
    const nLib = projetosHub.filter(p => p.liberado !== false).length;
    $('#hub-cont').textContent = `${nLib} de ${projetosHub.length} liberado${projetosHub.length === 1 ? '' : 's'}`;
    grade.innerHTML = '';
    // CTA HUB (Painel) é sempre o primeiro cartão
    const hubCard = document.createElement('button');
    hubCard.type = 'button'; hubCard.className = 'card-hub card-painel';
    hubCard.style.setProperty('--cor', '#5ae1ff');
    hubCard.innerHTML = `<div class="capa"><img src="assets/hub.jpg" alt="" loading="lazy"></div>
      <div class="t-linha"><div class="t">CTA HUB</div><span class="selo-arpol" title="Arpol"><img src="assets/arpol-selo.webp" alt="Arpol"></span></div><div class="d">Painel: dashboard e aplicações do Centro Técnico Arpol.</div>`;
    hubCard.addEventListener('click', () => abrirPainel());
    grade.appendChild(hubCard);
    for (const p of projetosHub) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'card-hub' + (p.liberado === false ? ' bloqueado' : p.status === 'desenvolvimento' ? ' dev' : '') + (p.status === 'oculto' ? ' oculto-mod' : '');
      b.style.setProperty('--cor', p.cor || '#5ae1ff');
      b.innerHTML = `<div class="capa">${capaHtml(p)}</div>
        ${p.status !== 'ativo' ? `<span class="selo-status ${p.status}">${ROTULO_STATUS[p.status]}</span>` : ''}
        ${p.liberado === false ? '<span class="cadeado" title="Sem acesso">🔒</span>' : ''}
        <div class="t-linha"><div class="t">${esc(p.nome)}</div><span class="selo-arpol" title="Arpol"><img src="assets/arpol-selo.webp" alt="Arpol"></span></div><div class="d">${p.liberado === false ? 'Acesso não liberado' : esc(p.descricao || '')}</div>`;
      b.addEventListener('click', () => abrirProjeto(p));
      grade.appendChild(b);
    }
    $('#btn-hub-usuarios').classList.toggle('oculto', !souAdmin);
    if (souAdmin) {
      const n = document.createElement('button');
      n.type = 'button'; n.className = 'card-hub card-novo';
      n.innerHTML = '<div class="mais">+</div><div class="t">Novo projeto</div><div class="d">Criar um módulo no CTA HUB</div>';
      n.addEventListener('click', () => editarProjeto(null));
      grade.appendChild(n);
    }
  }

  async function carregarHub() {
    try {
      projetosHub = (await api('/api/hub/projetos')).projetos || [];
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
      ? 'Você ainda não tem acesso a este módulo. Peça a liberação ao moderador do CTA HUB.'
      : p.status === 'ativo'
      ? (p.descricao || '') + ' O conteúdo deste módulo ainda está sendo preparado.'
      : (p.descricao && p.descricao !== 'Módulo em desenvolvimento.' ? p.descricao + ' ' : '') + 'Este módulo está em desenvolvimento e logo estará disponível no CTA HUB.';
    $('#projeto-editar').classList.toggle('oculto', !souAdmin);
    $('#projeto-ver').classList.remove('oculto'); $('#form-projeto').classList.add('oculto'); $('#projeto-msg').textContent = '';
    $('#modal-projeto').classList.remove('oculto');
  }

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
  function abaSupply(aba) {
    document.querySelectorAll('#tela-supply .sp-aba').forEach(x => x.classList.toggle('ativa', x.dataset.sp === aba));
    $('#sp-fer').classList.toggle('ativo', aba === 'fer'); $('#sp-mov').classList.toggle('ativo', aba === 'mov');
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
  async function abrirPainel(aba) {
    $('#hub-msg').textContent = '';
    try { projetosImpl = (await api('/api/implantacoes')).projetos || []; }
    catch (e) { $('#hub-msg').textContent = e.message; return; }
    $('#tela-painel').classList.remove('oculto');
    if (aba) trocarAbaPainel(aba);
    desenharPainel();
  }
  function trocarAbaPainel(aba) {
    document.querySelectorAll('#tela-painel .painel-aba').forEach(b => b.classList.toggle('ativa', b.dataset.pn === aba));
    document.querySelectorAll('#tela-painel .pn').forEach(s => s.classList.toggle('ativo', s.id === 'pn-' + aba));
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
    $('#pn-barras').querySelectorAll('.barra-proj').forEach(b => b.onclick = () => abrirImpl(b.dataset.id));
    $('#pn-lista').innerHTML = projetosImpl.map(p => { const r = p.resumo;
      return `<div class="proj-impl"><div class="cab"><div class="nm">${esc(p.nome)}</div></div>
        <div class="tr"><i style="width:${r.pct}%"></i></div>
        <div class="nums"><div><b>${r.atividades}</b><span>Atividades</span></div><div><b>${r.pct}%</b><span>Concluído</span></div><div><b>${r.atrasadas}</b><span>Atrasadas</span></div><div><b>${r.ativos}</b><span>Ativos</span></div></div>
        <div class="rod">Atualizado ${fmtData(p.atualizado_em)}${p.atualizado_por && p.atualizado_por !== 'sistema' ? ' por ' + esc(p.atualizado_por) : ''}</div>
        <div class="acoes"><button class="btn-primario" data-abrir="${esc(p.id)}">Abrir projeto</button>${souAdmin && p.id !== 'uace' ? `<button class="btn-sec" data-ren="${esc(p.id)}" title="Renomear">✏️</button><button class="btn-sec" data-apg="${esc(p.id)}" title="Apagar">🗑️</button>` : ''}</div></div>`; }).join('');
    $('#pn-lista').querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => abrirImpl(b.dataset.abrir));
    $('#pn-lista').querySelectorAll('[data-ren]').forEach(b => b.onclick = () => renomearImpl(b));
    $('#pn-lista').querySelectorAll('[data-apg]').forEach(b => b.onclick = () => apagarImpl(b));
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
  // O projeto aberto pede para salvar → grava no servidor com a sessão do HUB
  let salvandoImpl = Promise.resolve();
  window.addEventListener('message', ev => {
    const d = ev.data || {};
    if (d.type !== 'cta-impl:salvar' || ev.source !== $('#modulo-frame').contentWindow || d.id !== implAberto) return;
    const avisar = (texto, erro) => { $('#modulo-status').textContent = texto; $('#modulo-status').style.color = erro ? '#ff9b8c' : '#ffce07';
      try { ev.source.postMessage({ type: 'cta-impl:status', texto, erro }, '*'); } catch {} };
    avisar('Salvando…');
    salvandoImpl = salvandoImpl.then(() => api('/api/implantacoes/salvar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: d.id, dados: d.dados }) })
      .then(() => avisar('✓ Salvo no CTA HUB ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })))
      .catch(e => avisar('⚠ ' + e.message, true)));
  });
  function renomearImpl(b) {
    const p = projetosImpl.find(x => x.id === b.dataset.ren); if (!p) return;
    const campo = document.createElement('input'); campo.value = p.nome; campo.style.cssText = 'flex:1;min-width:0;padding:8px;border-radius:10px;border:1px solid #12324a;background:#020818;color:#dceef8';
    const ok = document.createElement('button'); ok.className = 'btn-sec'; ok.textContent = 'OK';
    const acoes = b.parentElement; acoes.innerHTML = ''; acoes.append(campo, ok); campo.focus();
    const enviar = async () => { try { await api('/api/implantacoes/renomear', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: p.id, nome: campo.value }) }); abrirPainel(); } catch (e) { $('#pn-msg').textContent = e.message; } };
    ok.onclick = enviar; campo.onkeydown = e => { if (e.key === 'Enter') enviar(); };
  }
  async function apagarImpl(b) {
    if (b.dataset.confirmar !== '1') { b.dataset.confirmar = '1'; b.textContent = 'Apagar?'; setTimeout(() => { b.dataset.confirmar = ''; b.textContent = '🗑️'; }, 4000); return; }
    try { await api('/api/implantacoes/apagar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: b.dataset.apg }) }); abrirPainel(); }
    catch (e) { $('#pn-msg').textContent = e.message; }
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

  // Logo CTA: janela com a missão do Centro Técnico Arpol
  const abrirMissao = () => $('#modal-cta').classList.remove('oculto');
  $('#hub-cta').addEventListener('click', abrirMissao);

  $('#btn-painel-voltar').addEventListener('click', () => { $('#tela-painel').classList.add('oculto'); abrirHub(); });
  document.querySelectorAll('#tela-painel .painel-aba').forEach(b => b.addEventListener('click', () => trocarAbaPainel(b.dataset.pn)));
  $('#btn-impl-novo').addEventListener('click', () => { $('#form-impl').reset(); $('#impl-msg').textContent = ''; $('#modal-impl').classList.remove('oculto'); setTimeout(() => $('#im-nome').focus(), 50); });
  $('#form-impl').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const r = await api('/api/implantacoes', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nome: $('#im-nome').value, modelo: (document.querySelector('input[name=im-modelo]:checked') || {}).value }) });
      $('#modal-impl').classList.add('oculto');
      await abrirPainel('impl');
      abrirImpl(r.id);
    } catch (err) { $('#impl-msg').textContent = err.message; }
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
  }
  document.querySelectorAll('[data-tema]').forEach(b => b.addEventListener('click', () => aplicarTema(b.dataset.tema)));
  // Tema claro é o padrão de instalação; o escuro só se o usuário escolher
  aplicarTema(guardar.ler('cta_tema') === 'escuro' ? 'escuro' : 'claro');
  $('#btn-menu-hub').addEventListener('click', () => $('#btn-menu').click());
  $('#btn-hub-usuarios').addEventListener('click', () => { document.querySelector('.aba-mod[data-mod="usuarios"]').click(); abrirModerador(); });

  // =====================================================================
  // Assistente flutuante, ativação por voz ("CyberBot ativar") e transcrições
  // =====================================================================
  const esperar = ms => new Promise(ok => setTimeout(ok, ms));
  const semAcento = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const RX_ATIVAR = /(c[iy]ber|saiber|siber|ciber)\s*-?\s*b[oó]t?\b.{0,20}\bativ|\bativ\w*\s+(o\s+)?(c[iy]ber|saiber|siber)\s*-?\s*bot/;
  // "CyberBot desativar" (ou "desativar o CyberBot") encerra a conversa por voz de qualquer tela
  const RX_DESATIVAR = /(c[iy]ber|saiber|siber|ciber)\s*-?\s*b[oó]t?\b.{0,20}\b(des\s*ativ|deslig|deativ)|\b(des\s*ativ|deslig)\w*\s+(o\s+)?(c[iy]ber|saiber|siber)\s*-?\s*bot/;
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
    MIC.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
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
      const t = setInterval(() => {
        const agora = Date.now();
        const vol = volumeMic();
        if (vol < 0) { clearInterval(t); ok(); return; }
        if (vol > 6) { if (falou) falaMs += 100; ultimaVoz = agora; falou = true; }
        if ((falou && agora - ultimaVoz > silencio) || (!falou && agora - inicio > espera) || agora - inicio > max || parar()) { clearInterval(t); ok(); }
      }, 100);
    });
    await new Promise(ok => { gravador.onstop = ok; try { gravador.stop(); } catch { ok(); } });
    const tipo = (gravador.mimeType || 'audio/webm').split(';')[0];
    return { audio: new Blob(partes, { type: tipo }), falaMs };
  }
  async function transcreverAudio(audio) {
    if (!audio || audio.size < 2500) return '';
    const r = await api('/api/voz', { method: 'POST', headers: { 'content-type': audio.type || 'audio/webm' }, body: audio });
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
        try { trecho = await gravarTrecho({ silencio: 700, espera: 10000, max: 6000, parar: () => !podeEscutar() }); }
        catch (e) { console.warn('Escuta de ativação indisponível:', e.message); AS.ligado = false; break; }
        if (!podeEscutar()) break;
        // Só envia frases curtas (o comando): conversa comprida ao redor é ignorada e não gasta transcrição
        if (trecho.falaMs < 400 || trecho.falaMs > 4500) continue;
        let texto = '';
        try { texto = await transcreverAudio(trecho.audio); } catch { await esperar(3000); continue; }
        if (texto) await comandoDeVoz(texto, 'ativacao');
      }
    } finally {
      AS.rodando = false;
      if (!DT.ativo) fecharMic();
      atualizarFab();
    }
  }
  function retomarAtivacao() { setTimeout(() => { if (podeEscutar()) cicloAtivacao(); else atualizarFab(); }, 600); }
  document.addEventListener('visibilitychange', retomarAtivacao);
  setInterval(retomarAtivacao, 5000);

  // Interpreta um comando falado. Devolve true se tratou o comando.
  async function comandoDeVoz(texto, origem) {
    const t = semAcento(texto);
    if (RX_DESATIVAR.test(t)) { desativarBot(); return true; }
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
  const NOMES_DESTINO = { cyberbot: 'cyberbot', chat: 'cyberbot', screen: 'screen', supply: 'supply', ferramentas: 'supply', team: 'field', field: 'field', equipe: 'field' };
  async function irPara(destino, nome) {
    const d = semAcento(destino || nome).replace(/^cta\s*/, '').trim();
    const fecharTudo = () => {
      document.querySelectorAll('.modal').forEach(m => { if (m.id !== 'modal-ditado') m.classList.add('oculto'); });
      $('#menu-arpol')?.classList.add('oculto');
      if (!$('#tela-modulo').classList.contains('oculto')) { $('#tela-modulo').classList.add('oculto'); }
      $('#tela-supply').classList.add('oculto'); clearInterval(SP.timer);
      $('#tela-painel').classList.add('oculto');
    };
    if (['hub', 'inicio', 'principal', 'voltar', 'fechar'].includes(d)) { fecharTudo(); abrirHub(); return { ok: true, aberto: 'tela principal do CTA HUB' }; }
    if (['configuracoes', 'configuracao', 'ajustes'].includes(d) || d === 'transcricoes') {
      fecharTudo(); ajustarBotaoModerador(); $('#modal-sobre').classList.remove('oculto'); abaCfg(d === 'transcricoes' ? 'trans' : 'geral');
      return { ok: true, aberto: d === 'transcricoes' ? 'Configurações, aba Transcrições' : 'Configurações' };
    }
    if (['painel', 'implantacao', 'dashboard'].includes(d)) {
      fecharTudo(); abrirHub(); await abrirPainel(d === 'implantacao' ? 'impl' : 'geral');
      if ($('#tela-painel').classList.contains('oculto')) return { ok: false, motivo: $('#hub-msg').textContent || 'não foi possível abrir o Painel' };
      return { ok: true, aberto: d === 'implantacao' ? 'Painel CTA HUB, aba Implantação' : 'Painel CTA HUB' };
    }
    if (d === 'missao') { fecharTudo(); abrirHub(); abrirMissao(); return { ok: true, aberto: 'janela da missão do CTA' }; }
    const chave = NOMES_DESTINO[d] || d;
    const p = projetosHub.find(x => x.chave === chave) || projetosHub.find(x => semAcento(x.nome).replace(/^cta\s*/, '') === d)
      || projetosHub.find(x => semAcento(x.nome).includes(d));
    if (!p) return { ok: false, motivo: `não existe aplicação "${destino || nome}" no CTA HUB. Disponíveis: ${projetosHub.map(x => x.nome).join(', ')}` };
    if (p.liberado === false) return { ok: false, motivo: `o usuário não tem acesso ao ${p.nome}; o moderador precisa liberar` };
    fecharTudo(); abrirHub();
    if (p.chave === 'cyberbot') { $('#tela-hub').classList.add('oculto'); return { ok: true, aberto: p.nome }; }
    await abrirProjeto(p);
    return { ok: true, aberto: p.nome, observacao: p.status === 'desenvolvimento' && !p.app ? 'módulo ainda em desenvolvimento' : undefined };
  }

  function abrirConversaVoz() {
    if (DT.ativo) return;
    fecharMic();
    if (window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia) ligarFlutuante();
    else { $('#tela-hub').classList.add('oculto'); alternarConversa(true); }
  }

  // ---------- botão flutuante ----------
  const fab = $('#fab-bot');
  function atualizarFab() {
    const visivel = AS.ok && cyberbotLiberado() && !(RT.ativo && !RT.flutuante) && !DT.ativo && document.body.dataset.logado === 'sim';
    fab.classList.toggle('oculto', !visivel);
    fab.classList.toggle('escutando', AS.rodando && !FLUT.ligado);
    fab.classList.toggle('conversando', FLUT.ligado);
    fab.title = FLUT.ligado ? 'Conversando com o CyberBot · toque para parar'
      : AS.rodando ? 'Conversar com o CyberBot · ouvindo “CyberBot ativar”' : 'Conversar com o CyberBot';
  }
  function posicionarFab() {
    let p = null; try { p = JSON.parse(guardar.ler('cta_fab_pos') || 'null'); } catch {}
    if (p && p.x >= 0 && p.y >= 0) { fab.style.left = `calc(${p.x * 100}vw - ${p.x * 46}px)`; fab.style.top = `calc(${p.y * 100}vh - ${p.y * 46}px)`; }
    else { fab.style.left = ''; fab.style.top = ''; } // padrão (CSS): ao lado do logo CTA
  }
  (() => {
    let ini = null, moveu = false;
    fab.addEventListener('pointerdown', e => { ini = { x: e.clientX, y: e.clientY, l: fab.offsetLeft, t: fab.offsetTop }; moveu = false; fab.setPointerCapture(e.pointerId); });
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
        try { texto = await transcreverAudio(audio); } catch (e) { estadoDitado('Falha ao transcrever um trecho: ' + e.message); return; }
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
    $('#cfg-geral').classList.toggle('oculto', aba !== 'geral');
    $('#cfg-trans').classList.toggle('oculto', aba !== 'trans');
    if (aba === 'trans') { desenharTranscricoes(); sincronizarTranscricoes(); }
  }
  document.querySelectorAll('#modal-sobre .cfg-aba').forEach(b => b.addEventListener('click', () => abaCfg(b.dataset.cfg)));

  function iniciarAssistente() {
    AS.ok = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    document.body.dataset.logado = 'sim';
    atualizarFab(); retomarAtivacao();
    setTimeout(sincronizarTranscricoes, 4000);
  }

  // ---------- início ----------
  function iniciar(u) {
    usuarioAtual = u;
    NOME = u.pedirNome ? '' : (String(u.nome || u.usuario || '').trim().split(/\s+/)[0] || '');
    if (u.trocarSenha) { abrirSenha(true); return; }
    if (u.pedirNome) { abrirNome(true); return; }   // moderador informa o próprio nome antes de começar
    souAdmin = u.papel === 'admin'; meuUsuario = u.usuario;
    $('#usuario-logado').textContent = `Conectado como ${u.nome || u.usuario}${souAdmin ? ' · Moderador' : ''}`;
    $('#btn-moderador').classList.toggle('oculto', !souAdmin);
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
