// S.A.T — Sistema Arpol Tecnológico | servidor central (Node 20+, sem dependências)
const http = require('http');
const fs = require('fs');
const path = require('path');

// Lê o arquivo .env (se existir) sem precisar de bibliotecas
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const linha of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const base = require('./lib/conhecimento');
const auth = require('./lib/auth');
const yt = require('./lib/youtube');
const atualizacao = require('./lib/atualizacao');
const { responder } = require('./lib/ia');
const { transcrever, sintetizar } = require('./lib/voz');
const tempoReal = require('./lib/tempoReal');

const PORTA = Number(process.env.PORT || 8787);
const ADMIN_KEY = process.env.SAT_ADMIN_KEY || '';
const WEB = path.join(__dirname, '..', 'web');

// Limite simples de requisições por IP (40 por minuto) e de tentativas de login (8 por 10 min)
const contagem = new Map(), tentativas = new Map(), downloads = new Map();
setInterval(() => downloads.clear(), 60_000).unref();
setInterval(() => contagem.clear(), 60_000).unref();
setInterval(() => tentativas.clear(), 600_000).unref();
const excedeu = (mapa, chave, max) => { const n = (mapa.get(chave) || 0) + 1; mapa.set(chave, n); return n > max; };

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization, x-admin-key',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

function enviar(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS });
  res.end(JSON.stringify(obj));
}

function lerCorpo(req, max = 15 * 1024 * 1024) {
  return new Promise((ok, erro) => {
    const partes = []; let tam = 0;
    req.on('data', c => { tam += c.length; if (tam > max) { erro(new Error('Arquivo muito grande')); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', erro);
  });
}
const lerJson = async (req, max = 200_000) => JSON.parse((await lerCorpo(req, max)).toString('utf8') || '{}');

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const rota = url.pathname;
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;

  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }

  try {
    // ----- Player de vídeo interno (aberto pelo app com passe temporário) -----
    if (rota === '/player') {
      const html = yt.paginaPlayer(url.searchParams.get('passe'));
      res.writeHead(html ? 200 : 403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(html || '<body style="background:#000;color:#ccc;font-family:sans-serif;display:grid;place-items:center;height:100vh">Acesso expirado. Abra o vídeo novamente pelo CTA CYBER BOT.</body>');
    }

    // ----- Página pública de download (link para enviar a qualquer pessoa) -----
    if (rota === '/baixar' || rota === '/baixar/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      return fs.createReadStream(path.join(WEB, 'baixar.html')).pipe(res);
    }
    if (rota === '/baixar/versao') {
      const v = await atualizacao.infoPublica().catch(e => ({ erro: e.message }));
      return enviar(res, 200, { rotulo: v.rotulo || null, ...(v.erro ? { erro: v.erro } : {}),
        configurado: { repo: !!process.env.GITHUB_REPO, token: !!process.env.GITHUB_TOKEN } });
    }
    const baixar = rota.match(/^\/baixar\/(android|windows)$/);
    if (baixar) {
      if (excedeu(downloads, ip, 6)) { res.writeHead(429); return res.end('Muitos downloads seguidos. Aguarde um minuto.'); }
      console.log(`[S.A.T] download ${baixar[1]} (${ip})`);
      return atualizacao.enviarArquivo(baixar[1], res);
    }

    if (rota.startsWith('/api/')) {
      // ----- Rotas abertas -----
      if (rota === '/api/status') return enviar(res, 200, { ok: true, nome: 'S.A.T', base: base.resumo() });

      if (rota === '/api/login' && req.method === 'POST') {
        if (excedeu(tentativas, ip, 8)) return enviar(res, 429, { erro: 'Muitas tentativas. Aguarde 10 minutos.' });
        const { usuario, senha } = await lerJson(req, 5000);
        const r = auth.login(usuario, senha);
        return r ? enviar(res, 200, r) : enviar(res, 401, { erro: 'Usuário ou senha incorretos.' });
      }

      if (rota === '/api/admin/recarregar' && req.method === 'POST') {
        if (!ADMIN_KEY || req.headers['x-admin-key'] !== ADMIN_KEY) return enviar(res, 403, { erro: 'Acesso negado' });
        return enviar(res, 200, { ok: true, base: await base.carregar() });
      }

      // ----- Daqui para baixo, só usuários logados -----
      const usuario = auth.usuarioDaRequisicao(req);
      if (!usuario) return enviar(res, 401, { erro: 'Sessão expirada. Faça login novamente.', login: true });
      if (excedeu(contagem, usuario.usuario, 40)) return enviar(res, 429, { erro: 'Muitas solicitações. Aguarde um minuto.' });

      if (rota === '/api/eu') return enviar(res, 200, usuario);

      // ----- Moderador (papel admin) -----
      if (rota.startsWith('/api/moderador/')) {
        if (usuario.papel !== 'admin') return enviar(res, 403, { erro: 'Somente o moderador pode fazer isso.' });
        if (rota === '/api/moderador/usuarios' && req.method === 'GET') return enviar(res, 200, { usuarios: auth.listarPublico() });
        if (rota === '/api/moderador/usuarios' && req.method === 'POST') {
          try {
            const lista = auth.gerenciar(await lerJson(req, 5000), usuario.usuario);
            console.log(`[S.A.T] moderador ${usuario.usuario} alterou usuários`);
            return enviar(res, 200, { usuarios: lista });
          } catch (e) { return enviar(res, 400, { erro: e.message }); }
        }
        if (rota === '/api/moderador/recarregar' && req.method === 'POST') return enviar(res, 200, { base: await base.carregar() });
        return enviar(res, 404, { erro: 'Rota não encontrada' });
      }

      if (rota === '/api/versao') return enviar(res, 200, await atualizacao.infoPublica());

      const arq = rota.match(/^\/api\/atualizacao\/arquivo\/(windows|android)$/);
      if (arq) return atualizacao.enviarArquivo(arq[1], res);

      if (rota === '/api/videos' && req.method === 'GET') {
        const q = url.searchParams.get('q');
        const lista = q ? base.buscarVideos(q, 30) : base.listarVideos();
        return enviar(res, 200, { videos: lista.map(yt.publico) });
      }

      const assistir = rota.match(/^\/api\/videos\/([^/]+)\/assistir$/);
      if (assistir) {
        const v = base.acharVideo(decodeURIComponent(assistir[1]));
        if (!v || !v._yt) return enviar(res, 404, { erro: 'Vídeo não encontrado' });
        console.log(`[S.A.T] vídeo "${v.id}" aberto por ${usuario.usuario}`);
        return enviar(res, 200, { player: `/player?passe=${yt.criarPasse(v, usuario.usuario)}` });
      }

      if (rota === '/api/chat' && req.method === 'POST') {
        const { mensagem, historico = [], voz } = await lerJson(req);
        if (!mensagem || !String(mensagem).trim()) return enviar(res, 400, { erro: 'Mensagem vazia' });
        // Usa também a pergunta anterior para dar contexto a perguntas curtas ("e no VRV III?")
        const anterior = [...historico].reverse().find(m => m.role === 'user')?.content || '';
        const consulta = `${mensagem} ${anterior}`;
        const trechos = base.buscarTrechos(consulta, 6);
        const candidatos = base.buscarVideos(consulta, 6);
        const { texto, idsVideos } = await responder({ historico, pergunta: mensagem, trechos, videos: candidatos, voz });
        const videos = idsVideos.map(id => candidatos.find(v => String(v.id) === id)).filter(Boolean).map(yt.publico);
        const fontes = [...new Map(trechos.map(t => [t.fonte + t.pagina, { arquivo: t.fonte, pagina: t.pagina }])).values()];
        return enviar(res, 200, { resposta: texto, videos, fontes });
      }

      if (rota === '/api/conversa/sessao' && req.method === 'POST') {
        const { ambiente, voz } = await lerJson(req, 2000);
        return enviar(res, 200, await tempoReal.criarSessao(usuario, { ambiente, voz }));
      }
      if (rota === '/api/conversa/ferramenta' && req.method === 'POST') {
        const { nome, args } = await lerJson(req, 20_000);
        return enviar(res, 200, tempoReal.executarFerramenta(nome, args));
      }

      if (rota === '/api/fala' && req.method === 'POST') {
        const { texto, voz } = await lerJson(req, 20_000);
        if (!texto || !String(texto).trim()) return enviar(res, 400, { erro: 'Texto vazio' });
        const mp3 = await sintetizar(texto, voz);
        res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': mp3.length, ...CORS });
        return res.end(mp3);
      }

      if (rota === '/api/voz' && req.method === 'POST') {
        const audio = await lerCorpo(req);
        return enviar(res, 200, { texto: await transcrever(audio, req.headers['content-type'] || 'audio/webm') });
      }

      return enviar(res, 404, { erro: 'Rota não encontrada' });
    }

    // ----- Versão web (opcional): abre o S.A.T direto no navegador pelo endereço do servidor -----
    const arquivo = path.normalize(path.join(WEB, rota === '/' ? 'index.html' : rota));
    if (!arquivo.startsWith(WEB) || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
      res.writeHead(404); return res.end('Não encontrado');
    }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo)] || 'application/octet-stream' });
    fs.createReadStream(arquivo).pipe(res);
  } catch (e) {
    console.error('[S.A.T]', e.message);
    if (!res.headersSent) enviar(res, 500, { erro: e.message }); else res.end();
  }
});

base.carregar().then(() => {
  auth.criarToken({}, 1); // confere se SAT_SEGREDO está configurado antes de abrir
  servidor.listen(PORTA, () => console.log(`[S.A.T] servidor no ar: http://localhost:${PORTA}`));
}).catch(e => { console.error('[S.A.T] não iniciou:', e.message); process.exit(1); });
