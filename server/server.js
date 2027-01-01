// S.A.T — Sistema Arpol Tecnológico | servidor central (Node 20+, sem dependências)
const http = require('http');
// Um erro que escape de uma rota não pode derrubar o servidor inteiro: registra e segue atendendo
process.on('unhandledRejection', e => console.error('[CTA] erro não tratado:', e?.message || e));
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

// Remove espaços e quebras de linha acidentais das chaves (comum ao copiar e colar)
for (const k of ['SUPABASE_URL', 'SUPABASE_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GITHUB_TOKEN', 'GITHUB_REPO', 'SAT_SEGREDO']) {
  if (process.env[k]) process.env[k] = process.env[k].replace(/\s+/g, '');
}

// Nunca deixa chaves/tokens aparecerem em mensagens enviadas ao app
const ocultarSegredos = t => String(t)
  .replace(/sb_(secret|publishable)_[\w-]+/g, '[chave oculta]')
  .replace(/\b(sk-[\w-]{8,}|sk-ant-[\w-]+|github_pat_\w+|gh[pousr]_\w+|eyJ[\w-]{20,}\.[\w.-]+)/g, '[chave oculta]');

// Nenhuma chamada externa fica presa para sempre (banco, IA, voz, GitHub, nuvens): 2 min no máximo
if (typeof globalThis.fetch === 'function' && !globalThis.fetch.__ctaTempo) {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = (url, op = {}) => fetchOriginal(url, op.signal ? op : { ...op, signal: AbortSignal.timeout(Number(process.env.SAT_TEMPO_EXTERNO_MS) || 120_000) });
  globalThis.fetch.__ctaTempo = true;
}

const base = require('./lib/conhecimento');
const auth = require('./lib/auth');
const yt = require('./lib/youtube');
const atualizacao = require('./lib/atualizacao');
const { responder } = require('./lib/ia');
const { transcrever, sintetizar } = require('./lib/voz');
const tempoReal = require('./lib/tempoReal');
const aprendizado = require('./lib/aprendizado');
const baseDados = require('./lib/baseDados');
const db = require('./lib/db');
const nuvem = require('./lib/nuvem');
const projetos = require('./lib/projetos');
const modulos = require('./lib/modulos');
const implantacao = require('./lib/implantacao');
const arinspec = require('./lib/arinspec');
const pmoc = require('./lib/pmoc');
const thermal = require('./lib/thermalTwin');
const thermalEmail = require('./lib/thermalEmail');
const contratosGestao = require('./lib/contratosGestao');
const auditoriaContratos = require('./lib/auditoriaContratos');
const baseUnica = require('./lib/baseUnica');
const baseUnicaGravar = require('./lib/baseUnicaGravar');
const fotosLib = require('./lib/fotos');
const supply = require('./lib/supply');
const team = require('./lib/team');
const feedback = require('./lib/feedback');
const activemind = require('./lib/activemind');
const tst = require('./lib/tst');
const avisos = require('./lib/avisos');
const { antesDaApi } = require('./lib/pausa');
const matriz = require('./lib/matriz');
const perfis = require('./lib/perfis');
const lojaRevisao = perfis.criarLoja('bot-revisao', () => ({ feitas: {} }));
const crypto = require('crypto');

const PORTA = Number(process.env.PORT || 8787);
// Versão do servidor (mesma do app), para conferir se o Render publicou a última atualização
const VERSAO_SERVIDOR = (() => { try { return 'CTA V.' + fs.readFileSync(path.join(__dirname, '..', 'web', 'versao.js'), 'utf8').match(/'([\d.]+)'/)[1]; } catch { return '?'; } })();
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
  'access-control-allow-headers': 'content-type, authorization, x-admin-key, x-meta, x-acesso',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const vistos = new Map(); // usuário → último sinal do app (memória)
const ONLINE_MS = 150_000;
const SEGURANCA = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
function enviar(res, status, obj) {
  if (obj && obj.erro) obj.erro = ocultarSegredos(obj.erro);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEGURANCA, ...CORS });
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
const lerJson = async (req, max = 200_000) => {
  const txt = (await lerCorpo(req, max)).toString('utf8') || '{}';
  try { return JSON.parse(txt); } catch { throw Object.assign(new Error('Dados enviados em formato inválido.'), { status: 400 }); }
};
const iguais = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const rota = url.pathname;
  // IP real: o que a borda do Render/Cloudflare informa (o primeiro item do X-Forwarded-For pode ser forjado pelo cliente)
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  const ip = req.headers['cf-connecting-ip'] || req.headers['true-client-ip'] || xff[xff.length - 1] || req.socket.remoteAddress;

  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }

  try {
    // ----- Player de vídeo interno (aberto pelo app com passe temporário) -----
    if (rota === '/player') {
      const html = yt.paginaPlayer(url.searchParams.get('passe'));
      res.writeHead(html ? 200 : 403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(html || '<body style="background:#000;color:#ccc;font-family:sans-serif;display:grid;place-items:center;height:100vh">Acesso expirado. Abra o vídeo novamente pelo CTA CYBER BOT.</body>');
    }

    // ----- Página pública de download (link para enviar a qualquer pessoa) -----
    // Aplicativo de um módulo do CTA HUB (ex.: CTA SCREEN), aberto com o passe curto do /api/hub/abrir
    // CTA SUPPLY: foto da ferramenta (imagem pública, sem dados pessoais)
    const mFoto = rota.match(/^\/supply\/foto\/([A-Za-z0-9-]{1,30})$/);
    if (mFoto) {
      const f = await supply.obter(mFoto[1], true).catch(() => null);
      const m = f && /^data:(image\/[a-z]+);base64,(.+)$/.exec(f.foto || '');
      if (!m) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': m[1], 'cache-control': 'public, max-age=86400' });
      return res.end(Buffer.from(m[2], 'base64'));
    }
    // Projeto de implantação (painel do CTA HUB), aberto com o passe curto do /api/implantacoes/abrir
    if (rota === '/implantacao/projeto') {
      let p = null; try { p = auth.lerToken(url.searchParams.get('passe')); } catch {}
      const quem = p && p.t === 'impl' ? await auth.usuarioPorLogin(p.u) : null;
      const proj = quem && auth.podeProjetoImpl(quem, p.p) ? await implantacao.obter(p.p) : null;
      if (!proj) {
        res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' });
        return res.end('<body style="background:#050a18;color:#ccd;font-family:sans-serif;display:grid;place-items:center;height:100vh">Acesso expirado. Volte ao painel do CTA HUB e abra o projeto novamente.</body>');
      }
      // garante as chaves de sincronização e entrega a versão mais nova, com um passe de sincronização (12 h)
      const atual = await implantacao.sincronizar(proj.id, null, p.u);
      const passeSinc = auth.criarToken({ t: 'impl-sinc', p: proj.id, u: p.u }, 12 * 3600);
      return implantacao.servir(req, res, { ...proj, dados: atual.dados, rev: atual.rev }, { passe: passeSinc, usuario: p.u, leitura: auth.leituraHub(quem), restringirAbas: !!quem.somenteLeitura,
        abas: quem.modulos.filter(m => m.startsWith(('aba-' + proj.id + '-').slice(0, 40))).map(m => Number(m.split('-').pop())).filter(n => Number.isInteger(n)) });
    }
    // Sincronização do projeto aberto: recebe só o que o usuário mudou e devolve a versão mesclada
    if (rota === '/implantacao/sinc' && req.method === 'POST') {
      let p = null; try { p = auth.lerToken(req.headers['x-passe']); } catch {}
      if (!p || p.t !== 'impl-sinc') return enviar(res, 401, { erro: 'Acesso expirado. Abra o projeto de novo pelo painel.' });
      const quem = await auth.usuarioPorLogin(p.u);
      if (!quem || !auth.podeProjetoImpl(quem, p.p)) return enviar(res, 403, { erro: 'Seu acesso a este projeto foi encerrado. Fale com o administrador.' });
      vistos.set(quem.usuario.toLowerCase(), Date.now());
      try {
        const { id, rev, patch } = await lerJson(req, 30_000_000);
        if (id !== p.p) return enviar(res, 403, { erro: 'Projeto diferente do autorizado.' });
        const atual = await implantacao.obter(id);
        if (!atual) return enviar(res, 404, { erro: 'Projeto não encontrado.' });
        if (patch && auth.leituraHub(quem)) return enviar(res, 403, { erro: quem.somenteLeitura ? 'Perfil Cliente: somente visualização. As alterações não foram salvas.' : 'No CTA HUB, só Supervisor ou acima pode alterar arquivos. Você pode visualizar.', somenteLeitura: true });
        if (!patch && Number(rev) === Number(atual.rev)) return enviar(res, 200, { igual: true, rev: Number(atual.rev) });
        const r = await implantacao.sincronizar(id, patch || null, p.u);
        return enviar(res, 200, r);
      } catch (e) { return enviar(res, 400, { erro: e.message }); }
    }
    // CTA ARInspec: API do app do módulo (passe "ari"); modo e acesso são conferidos aqui a cada chamada
    if (rota.startsWith('/arinspec/api/')) {
      let p = null; try { p = auth.lerToken(req.headers['x-passe']); } catch {}
      if (!p || p.t !== 'ari') return enviar(res, 401, { erro: 'Acesso expirado. Feche e abra o CTA ARInspec de novo.' });
      const quem = await auth.usuarioPorLogin(p.u);
      if (!quem || !auth.podeAbrir(quem, 'arinspec') || !(await projetos.podeAbrirOculto(quem, 'arinspec'))) return enviar(res, 403, { erro: 'O CTA ARInspec ainda não está liberado para o seu acesso. Fale com o administrador.' });
      vistos.set(quem.usuario.toLowerCase(), Date.now());
      try {
        const sub = rota.slice('/arinspec/api/'.length);
        // ocorrências: lista (filtro e página no servidor), criar, ação individual e ação em lote (mesma regra nos dois)
        if (sub === 'ocorrencias' && req.method === 'GET') return enviar(res, 200, await arinspec.listar(quem, Object.fromEntries(url.searchParams)));
        if (sub === 'ocorrencias' && req.method === 'POST') return enviar(res, 200, await arinspec.criar(quem, await lerJson(req, 20000)));
        if (sub === 'ocorrencias/historico' && req.method === 'GET') return enviar(res, 200, await arinspec.historico(quem, url.searchParams.get('id')));
        if (sub === 'ocorrencias/acao' && req.method === 'POST') {
          const b = await lerJson(req, 20000), r = await arinspec.executar(quem, String(b.acao || ''), [b.id], b.campos || {});
          if (r.falhas.length) return enviar(res, 409, { erro: r.falhas[0].motivo });
          return enviar(res, 200, r);
        }
        if (sub === 'ocorrencias/lote' && req.method === 'POST') { const b = await lerJson(req, 60000); return enviar(res, 200, await arinspec.executar(quem, String(b.acao || ''), b.ids, b.campos || {}, { lote: true })); }
      } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      return enviar(res, 404, { erro: 'Rota não encontrada' });
    }
    // CTA PMOC: API do módulo (passe "pmoc"); acesso e nível são conferidos aqui a cada chamada
    if (rota.startsWith('/pmoc/api/')) {
      let p = null; try { p = auth.lerToken(req.headers['x-passe'] || url.searchParams.get('passe')); } catch {}
      if (!p || p.t !== 'pmoc') return enviar(res, 401, { erro: 'Acesso expirado. Feche e abra o CTA PMOC de novo.' });
      const quem = await auth.usuarioPorLogin(p.u);
      if (!quem || !auth.podeAbrir(quem, 'pmoc') || !(await projetos.podeAbrirOculto(quem, 'pmoc'))) return enviar(res, 403, { erro: 'O CTA PMOC não está liberado para o seu acesso. Fale com o administrador.' });
      vistos.set(quem.usuario.toLowerCase(), Date.now());
      try {
        const sub = rota.slice('/pmoc/api/'.length), q = Object.fromEntries(url.searchParams), post = req.method === 'POST';
        if (sub === 'lista' && !post) return enviar(res, 200, await pmoc.listar(quem, q));
        if (sub === 'clientes' && !post) return enviar(res, 200, { clientes: await pmoc.listarClientes() });
        if (sub === 'clientes' && post) return enviar(res, 200, await pmoc.salvarCliente(quem, await lerJson(req, 400000)));
        if (sub === 'clientes/importar' && post) { const b = await lerJson(req, 5000); return enviar(res, 200, await pmoc.importarAtivos(quem, String(b.clienteId), String(b.projetoId))); }
        if (sub === 'projetos' && !post) return enviar(res, 200, { projetos: (await implantacao.listar()).map(l => ({ id: l.id, nome: l.nome })) });
        if (sub === 'historico' && !post) return enviar(res, 200, { itens: await pmoc.historicoCliente(String(q.cliente || '')) });
        if (sub === 'gerar' && post) { const b = await lerJson(req, 20000); return enviar(res, 200, await pmoc.gerarLote(quem, String(b.ref || ''), b.ids)); }
        if (sub === 'doc' && !post) return enviar(res, 200, await pmoc.obter(String(q.id || '')));
        if (sub === 'doc/salvar' && post) { const b = await lerJson(req, 100000); return enviar(res, 200, await pmoc.salvar(quem, String(b.id || ''), b)); }
        if (sub === 'doc/status' && post) { const b = await lerJson(req, 5000); return enviar(res, 200, await pmoc.mudarStatus(quem, String(b.id || ''), String(b.acao || ''))); }
        if (sub === 'doc/enviar' && post) { const b = await lerJson(req, 5000); return enviar(res, 200, await pmoc.enviar(quem, String(b.id || ''), { reenviar: !!b.reenviar, manual: !!b.manual, para: b.para })); }
        if (sub === 'lote-enviado' && post) { const b = await lerJson(req, 20000); return enviar(res, 200, await pmoc.marcarEnviadoLote(quem, b.ids)); }
        if (sub === 'pdf' && !post) {
          const r = await pmoc.gerarPdf(String(q.id || ''));
          res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${r.nome}"`, 'cache-control': 'no-store', ...SEGURANCA, ...CORS });
          return res.end(r.buffer);
        }
      } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      return enviar(res, 404, { erro: 'Rota não encontrada' });
    }
    // CTA Thermal Twin: API do módulo (passe "tt"); acesso e hierarquia são conferidos aqui a cada chamada
    if (rota.startsWith('/thermal/api/')) {
      let p = null; try { p = auth.lerToken(req.headers['x-passe'] || url.searchParams.get('passe')); } catch {}
      if (!p || p.t !== 'tt') return enviar(res, 401, { erro: 'Acesso expirado. Feche e abra o CTA Thermal Twin de novo.' });
      const quem = await auth.usuarioPorLogin(p.u);
      if (!quem || !auth.podeAbrir(quem, 'thermal') || !(await projetos.podeAbrirOculto(quem, 'thermal'))) return enviar(res, 403, { erro: 'O CTA Thermal Twin não está liberado para o seu acesso. Fale com o administrador.' });
      vistos.set(quem.usuario.toLowerCase(), Date.now());
      try {
        const sub = rota.slice('/thermal/api/'.length), q = Object.fromEntries(url.searchParams), post = req.method === 'POST';
        if (sub === 'painel' && !post) return enviar(res, 200, await thermal.painel(quem));
        if (sub === 'contrato' && !post) return enviar(res, 200, await thermal.detalhe(quem, String(q.id || '')));
        if (sub === 'alertas' && !post) return enviar(res, 200, await thermal.listarAlertas(quem));
        if (sub === 'chamado' && post) return enviar(res, 200, await thermal.registrarChamado(quem, await lerJson(req, 5000)));
        if (sub === 'chamado/andar' && post) return enviar(res, 200, await thermal.corrigirAndar(quem, await lerJson(req, 2000)));
        if (sub === 'config' && post) return enviar(res, 200, await thermal.salvarConfig(quem, await lerJson(req, 3000)));
        if (sub === 'alerta' && post) return enviar(res, 200, await thermal.acaoAlerta(quem, await lerJson(req, 2000)));
        if (sub === 'recalcular' && post) { const b = await lerJson(req, 1000); const c = (await thermal.contratosVisiveis(quem)).find(x => x.id === String(b.contrato || '')); if (!c) return enviar(res, 404, { erro: 'Contrato não encontrado.' }); await thermal.calcularContrato(c); return enviar(res, 200, await thermal.detalhe(quem, c.id)); }
        if (sub === 'acerto' && !post) return enviar(res, 200, await thermal.acerto(quem, { contrato: q.contrato ? String(q.contrato) : undefined }));
        if (sub === 'emails' && !post) return enviar(res, 200, await thermalEmail.listar(quem, { contrato: q.contrato ? String(q.contrato) : undefined }));
        if (sub === 'emails/editar' && post) return enviar(res, 200, await thermalEmail.editar(quem, await lerJson(req, 20000)));
        if (sub === 'emails/descartar' && post) return enviar(res, 200, await thermalEmail.descartar(quem, await lerJson(req, 2000)));
        if (sub === 'emails/enviar' && post) return enviar(res, 200, await thermalEmail.enviar(quem, await lerJson(req, 2000)));
        if (sub === 'emails/lote' && post) return enviar(res, 200, await thermalEmail.lote(quem, await lerJson(req, 5000)));
        if (sub === 'emails/gerar' && post) return enviar(res, 200, await thermalEmail.gerarManual(quem));
        if (sub === 'emails/modelo' && post) return enviar(res, 200, await thermalEmail.salvarModelo(quem, await lerJson(req, 20000)));
        if (sub === 'emails/limites' && post) return enviar(res, 200, await thermalEmail.salvarLimites(quem, await lerJson(req, 1000)));
        if (sub === 'clima-teste' && !post) return enviar(res, 200, await thermal.testarClima(quem));
      } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      return enviar(res, 404, { erro: 'Rota não encontrada' });
    }
    const mMod = rota.match(/^\/modulo\/([a-z0-9-]+)\/?$/);
    if (mMod) {
      let p = null; try { p = auth.lerToken(url.searchParams.get('passe')); } catch {}
      if (!p || p.t !== 'modulo' || p.m !== mMod[1]) {
        res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' });
        return res.end('<body style="background:#050a18;color:#ccd;font-family:sans-serif;display:grid;place-items:center;height:100vh">Acesso expirado. Volte ao CTA e abra o módulo novamente.</body>');
      }
      if (mMod[1] === 'arinspec') {
        // o app recebe um passe de 12 h para falar com /arinspec/api (a permissão é conferida a cada chamada no servidor)
        const passeAri = auth.criarToken({ t: 'ari', u: p.u }, 12 * 3600);
        return modulos.servir(req, res, 'arinspec', `<script>window.ARI_PASSE=${JSON.stringify(passeAri)};</script>`);
      }
      if (mMod[1] === 'thermal') return modulos.servir(req, res, 'thermal', `<script>window.TT_PASSE=${JSON.stringify(auth.criarToken({ t: 'tt', u: p.u }, 12 * 3600))};</script>`);
      if (mMod[1] === 'pmoc') return modulos.servir(req, res, 'pmoc', `<script>window.PMOC_PASSE=${JSON.stringify(auth.criarToken({ t: 'pmoc', u: p.u }, 12 * 3600))};</script>`);
      return modulos.servir(req, res, mMod[1]);
    }
    if (rota === '/baixar' || rota === '/baixar/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      return fs.createReadStream(path.join(WEB, 'baixar.html')).pipe(res);
    }
    if (rota === '/baixar/versao') {
      const v = await atualizacao.infoPublica().catch(e => ({ erro: e.message }));
      return enviar(res, 200, { rotulo: v.rotulo || null, ...(v.erro ? { erro: v.erro } : {}),
        configurado: { repo: !!process.env.GITHUB_REPO, token: !!process.env.GITHUB_TOKEN } });
    }
    // Tag NFC: ao encostar o celular, abre o site do CTA (em qualquer aparelho).
    // O destino fica aqui no servidor: dá para mudar sem regravar as tags.
    if (rota === '/nfc' || rota === '/nfc/') {
      console.log('[S.A.T] tag NFC lida');
      res.writeHead(302, { location: '/', 'cache-control': 'no-store' });
      return res.end();
    }
    const baixar = rota.match(/^\/baixar\/(android|windows)$/);
    if (baixar) {
      if (excedeu(downloads, ip, 6)) { res.writeHead(429); return res.end('Muitos downloads seguidos. Aguarde um minuto.'); }
      console.log(`[S.A.T] download ${baixar[1]} (${ip})`);
      return await atualizacao.enviarArquivo(baixar[1], res);
    }

    if (rota === '/conectar/dropbox/retorno') {
      const estado = auth.lerToken(url.searchParams.get('state'));
      const pagina = (titulo, texto) => `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <body style="background:#020818;color:#dceef8;font-family:sans-serif;display:grid;place-items:center;height:100vh;text-align:center;padding:20px">
        <div><h2 style="color:#5ae1ff">${titulo}</h2><p>${texto}</p></div></body>`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      if (!estado || estado.t !== 'dropbox') return res.end(pagina('Link expirado', 'Volte ao CTA CYBER BOT e toque em "Conectar Dropbox" de novo.'));
      if (url.searchParams.get('error')) return res.end(pagina('Conexão cancelada', 'O Dropbox não foi conectado.'));
      try {
        await nuvem.concluirDropbox(`${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}`, url.searchParams.get('code'), estado.u);
        return res.end(pagina('✅ Dropbox conectado!', 'Pode fechar esta página e voltar ao CTA CYBER BOT.'));
      } catch (e) { return res.end(pagina('Não foi possível conectar', ocultarSegredos(e.message))); }
    }

    if (rota.startsWith('/api/')) {
      // ----- Rotas abertas -----
      if (rota === '/api/status') return enviar(res, 200, { ok: true, nome: 'S.A.T', versao: VERSAO_SERVIDOR, banco: db.ativo, perfis: perfis.estado(), base: base.resumo() });

      if (rota === '/api/login' && req.method === 'POST') {
        if (excedeu(tentativas, ip, 30)) return enviar(res, 429, { erro: 'Muitas tentativas deste aparelho. Aguarde 10 minutos.' });
        const { usuario, senha } = await lerJson(req, 5000);
        try { return enviar(res, 200, await auth.login(usuario, senha)); }
        catch (e) { if (!e.status) throw e; return enviar(res, e.status, { erro: e.message, bloqueado: !!e.bloqueado }); }
      }
      // "Esqueci minha senha": avisa o administrador (aba Bloqueados) — a resposta é sempre a mesma
      if (rota === '/api/esqueci-senha' && req.method === 'POST') {
        if (excedeu(tentativas, 'esqueci:' + ip, 5)) return enviar(res, 429, { erro: 'Muitos pedidos. Aguarde 10 minutos.' });
        const { usuario } = await lerJson(req, 2000);
        if (!String(usuario || '').trim()) return enviar(res, 400, { erro: 'Digite o seu usuário (login) e toque de novo em "Esqueci minha senha".' });
        await auth.pedirRestauracao(usuario).catch(e => console.warn('[CTA] pedido de senha:', e.message));
        return enviar(res, 200, { ok: true, msg: 'Pedido enviado ao administrador. Quando ele restaurar, entre com a senha padrão que ele informar e crie uma nova senha.' });
      }

      if (rota === '/api/admin/recarregar' && req.method === 'POST') {
        if (!ADMIN_KEY || !iguais(req.headers['x-admin-key'], ADMIN_KEY)) return enviar(res, 403, { erro: 'Acesso negado' });
        return enviar(res, 200, { ok: true, base: await base.carregar() });
      }

      // Estoque HVAC (CTA Supply): a página manda o login do CTA no cabeçalho x-acesso
      if (rota === '/api/ler-documento' && !req.headers.authorization && req.headers['x-acesso']) req.headers.authorization = 'Bearer ' + req.headers['x-acesso'];
      // ----- Daqui para baixo, só usuários logados -----
      const usuario = await auth.usuarioDaRequisicao(req);
      if (!usuario) return enviar(res, 401, { erro: 'Sessão expirada. Faça login novamente.', login: true });
      // fotos (uma por pessoa em Cadastros, Crachás e Matriz) não contam: com muita gente, só elas passavam de 60 por minuto
      if (!(rota === '/api/usuarios/foto' && req.method === 'GET') && excedeu(contagem, usuario.usuario, 240)) return enviar(res, 429, { erro: 'Muitas solicitações. Aguarde um minuto.' });

      // quem está com o CTA aberto agora (bolinha "online" em Cadastros): atualizado a cada pedido do app
      vistos.set(usuario.usuario.toLowerCase(), Date.now());
      if (rota === '/api/ping') { if (url.searchParams.get('saindo')) vistos.delete(usuario.usuario.toLowerCase()); return enviar(res, 200, { ok: true }); }
      if (rota === '/api/eu') { auth.registrarAcesso(usuario.usuario, false); return enviar(res, 200, { ...usuario, abasTeam: auth.abasTeam(usuario) }); }
      if (rota === '/api/minha-senha' && req.method === 'POST') {
        const { nova, atual } = await lerJson(req, 2000);
        try { const token = await auth.trocarPropriaSenha(usuario.usuario, nova, atual); return enviar(res, 200, { ok: true, token }); }
        catch (e) { return enviar(res, 400, { erro: e.message }); }
      }
      if (rota === '/api/meu-nome' && req.method === 'POST') {
        const { nome } = await lerJson(req, 2000);
        try { return enviar(res, 200, { ok: true, nome: await auth.definirNome(usuario.usuario, nome) }); }
        catch (e) { return enviar(res, 400, { erro: e.message }); }
      }
      // Primeiro acesso (ou senha redefinida pelo moderador): precisa trocar a senha antes de usar o CTA
      if (usuario.trocarSenha && rota !== '/api/versao' && !rota.startsWith('/api/atualizacao/')) {
        return enviar(res, 403, { erro: 'Crie sua nova senha para continuar.', trocarSenha: true });
      }

      // ----- Perfil Cliente: só visualização (nada de gravar, apagar ou usar o CyberBot) -----
      if (usuario.somenteLeitura) {
        const LEITURA_OK = ['/api/implantacoes/abrir', '/api/hub/abrir', '/api/feedback', '/api/activemind']; // o cliente pode dar opinião
        if (/^\/api\/(videos|chat|conversa\/|avaliar|casos|fala|voz|transcricoes)/.test(rota)) return enviar(res, 403, { erro: 'O perfil Cliente não usa o CyberBot.', semAcesso: true });
        if (req.method !== 'GET' && !LEITURA_OK.includes(rota)) return enviar(res, 403, { erro: 'Perfil Cliente: somente visualização. Você não pode alterar ou excluir.', somenteLeitura: true });
      }

      // ----- CTA HUB: o CTA CyberBot só para quem tem acesso a ele -----
      if (/^\/api\/(videos|chat|conversa\/|avaliar|casos|fala|voz)/.test(rota) && !auth.podeAbrir(usuario, 'cyberbot')) {
        return enviar(res, 403, { erro: 'Você ainda não tem acesso ao CTA CyberBot. Peça a liberação ao moderador.', semAcesso: true });
      }

      // ----- CTA SUPPLY · Ferramentas (quem tem acesso ao módulo "supply") -----
      if (rota.startsWith('/api/supply/')) {
        if (!auth.podeAbrir(usuario, 'supply')) return enviar(res, 403, { erro: 'Você ainda não tem acesso ao CTA Supply. Peça a liberação ao moderador.' });
        const admin = usuario.papel === 'admin';
        try {
          if (rota === '/api/supply/ferramentas' && req.method === 'GET') {
            const nomes = Object.fromEntries((await auth.listarPublico()).map(u => [u.usuario, u.nome || u.usuario]));
            const lista = (await supply.listar()).map(f => ({ ...f, responsavel_nome: f.responsavel ? (nomes[f.responsavel] || f.responsavel) : null, minha: f.responsavel === usuario.usuario }));
            return enviar(res, 200, { ferramentas: lista, eu: usuario.usuario, admin, persistente: supply.persistente(),
              usuarios: admin ? Object.entries(nomes).map(([u, n]) => ({ usuario: u, nome: n })) : undefined });
          }
          if (rota === '/api/supply/ferramenta' && req.method === 'GET') {
            const f = await supply.obter(url.searchParams.get('codigo'));
            if (!f) return enviar(res, 404, { erro: 'Ferramenta não encontrada.' });
            const nomes = Object.fromEntries((await auth.listarPublico()).map(u => [u.usuario, u.nome || u.usuario]));
            const nm = u => u ? (nomes[u] || u) : null;
            const hist = (await supply.historico(f.codigo)).map(h => ({ ...h, de_nome: nm(h.de), para_nome: nm(h.para), por_nome: nm(h.por) }));
            return enviar(res, 200, { ferramenta: { ...f, responsavel_nome: nm(f.responsavel) }, historico: hist });
          }
          if (rota === '/api/supply/historico' && req.method === 'GET') {
            const nomes = Object.fromEntries((await auth.listarPublico()).map(u => [u.usuario, u.nome || u.usuario]));
            const nm = u => u ? (nomes[u] || u) : null;
            const fer = Object.fromEntries((await supply.listar()).map(f => [f.codigo, f.nome]));
            return enviar(res, 200, { historico: (await supply.historico()).map(h => ({ ...h, nome: fer[h.codigo] || h.codigo, de_nome: nm(h.de), para_nome: nm(h.para), por_nome: nm(h.por) })) });
          }
          if (rota === '/api/supply/transferir' && req.method === 'POST') return enviar(res, 200, await supply.iniciarTransferencia((await lerJson(req, 1000)).codigo, usuario));
          if (rota === '/api/supply/transferencia' && req.method === 'GET') {
            const e = supply.estadoTransferencia(url.searchParams.get('c'));
            if (e.para) { const nomes = Object.fromEntries((await auth.listarPublico()).map(u => [u.usuario, u.nome || u.usuario])); e.para_nome = nomes[e.para] || e.para; }
            return enviar(res, 200, e);
          }
          if (rota === '/api/supply/receber' && req.method === 'POST') return enviar(res, 200, await supply.receber((await lerJson(req, 1000)).codigo, usuario));
          if (admin && rota === '/api/supply/proximo-codigo') return enviar(res, 200, { codigo: await supply.proximoCodigo() });
          if (admin && rota === '/api/supply/salvar' && req.method === 'POST') return enviar(res, 200, await supply.salvar(await lerJson(req, 1_000_000), usuario.usuario));
          if (admin && rota === '/api/supply/apagar' && req.method === 'POST') { await supply.apagar((await lerJson(req, 1000)).codigo); return enviar(res, 200, { ok: true }); }
          if (admin && rota === '/api/supply/atribuir' && req.method === 'POST') { const { codigo, para } = await lerJson(req, 1000); await supply.atribuir(codigo, para || null, usuario.usuario); return enviar(res, 200, { ok: true }); }
        } catch (e) { return enviar(res, 400, { erro: e.message }); }
        return enviar(res, 404, { erro: 'Rota não encontrada' });
      }

      // ----- Painel do CTA HUB (Visão geral e Implantação): acesso por sub-aba e por projeto -----
      if (rota.startsWith('/api/implantacoes')) {
        const verGeral = auth.podeAbaHub(usuario, 'visao'), verImpl = auth.podeAbaHub(usuario, 'impl'), verContr = auth.podeAbaHub(usuario, 'contratos');
        if (!verGeral && !verImpl && !verContr) return enviar(res, 403, { erro: 'Você ainda não tem acesso ao Painel do CTA HUB. Peça a liberação ao administrador.' });
        const exigirProjeto = id => { if (!auth.podeProjetoImpl(usuario, id)) throw Object.assign(new Error('Você não tem acesso a este projeto.'), { status: 403 }); };
        try {
          if (rota === '/api/implantacoes' && req.method === 'GET') {
            const lista = (await implantacao.listar()).filter(p => auth.podeProjetoImpl(usuario, p.id));
            // "última modificação por": nome de quem alterou (aparece na Visão geral do CTA HUB)
            try { const nomes = new Map((await auth.listarPublico()).map(u => [String(u.usuario).toLowerCase(), u.nome || u.usuario]));
              for (const p of lista) { const k = String(p.atualizado_por || '').toLowerCase(); if (k && k !== 'sistema') p.atualizado_nome = nomes.get(k) || p.atualizado_por; } } catch {}
            return enviar(res, 200, { projetos: lista, persistente: implantacao.persistente(),
              abas: { geral: verGeral, impl: verImpl, contratos: verContr }, criar: auth.todosProjetosImpl(usuario) && !auth.leituraHub(usuario), leitura: auth.leituraHub(usuario), admin: usuario.papel === 'admin' });
          }
          if (rota === '/api/implantacoes' && req.method === 'POST') {
            if (auth.leituraHub(usuario)) return enviar(res, 403, { erro: 'No CTA HUB, só Supervisor ou acima pode criar ou alterar arquivos.' });
            if (!auth.todosProjetosImpl(usuario)) return enviar(res, 403, { erro: 'Somente quem tem acesso a todos os projetos pode criar um novo.' });
            return enviar(res, 200, await implantacao.criar(await lerJson(req, 5000), usuario.usuario));
          }
          // Criar a partir dos arquivos (conversas do WhatsApp e planilhas): a IA preenche o projeto novo
          if (rota === '/api/implantacoes/criar-arquivos' && req.method === 'POST') {
            if (auth.leituraHub(usuario)) return enviar(res, 403, { erro: 'No CTA HUB, só Supervisor ou acima pode criar ou alterar arquivos.' });
            if (!auth.todosProjetosImpl(usuario)) return enviar(res, 403, { erro: 'Somente quem tem acesso a todos os projetos pode criar um novo.' });
            return enviar(res, 200, await require('./lib/importarArquivos').criarDeArquivos(await lerJson(req, 15 * 1024 * 1024), usuario.usuario));
          }
          // Novas informações em duas etapas: analisar (não grava nada) → revisar na tela → aplicar
          if (rota === '/api/implantacoes/analisar-arquivos' && req.method === 'POST') {
            if (auth.leituraHub(usuario)) return enviar(res, 403, { erro: 'No CTA HUB, só Supervisor ou acima pode criar ou alterar arquivos.' });
            const corpo = await lerJson(req, 15 * 1024 * 1024);
            if (corpo.id) exigirProjeto(corpo.id); else if (!auth.todosProjetosImpl(usuario)) return enviar(res, 403, { erro: 'Somente quem tem acesso a todos os projetos pode criar um novo.' });
            return enviar(res, 200, await require('./lib/analiseConversas').analisar(corpo));
          }
          if (rota === '/api/implantacoes/aplicar-analise' && req.method === 'POST') {
            if (auth.leituraHub(usuario)) return enviar(res, 403, { erro: 'No CTA HUB, só Supervisor ou acima pode criar ou alterar arquivos.' });
            const corpo = await lerJson(req, 15 * 1024 * 1024);
            if (corpo.id) exigirProjeto(corpo.id); else if (!auth.todosProjetosImpl(usuario)) return enviar(res, 403, { erro: 'Somente quem tem acesso a todos os projetos pode criar um novo.' });
            return enviar(res, 200, await require('./lib/analiseConversas').aplicar(corpo, usuario.usuario));
          }
          if (rota === '/api/implantacoes/adicionar-arquivos' && req.method === 'POST') {
            if (auth.leituraHub(usuario)) return enviar(res, 403, { erro: 'No CTA HUB, só Supervisor ou acima pode criar ou alterar arquivos.' });
            const corpo = await lerJson(req, 15 * 1024 * 1024);
            exigirProjeto(corpo.id);
            return enviar(res, 200, await require('./lib/importarArquivos').adicionarArquivos(corpo, usuario.usuario));
          }
          if (rota === '/api/implantacoes/abrir' && req.method === 'POST') {
            const { id } = await lerJson(req, 1000);
            if (!verImpl) return enviar(res, 403, { erro: 'Você não tem acesso à aba Implantação.' });
            exigirProjeto(id);
            const proj = await implantacao.obter(id);
            if (!proj) return enviar(res, 404, { erro: 'Projeto não encontrado.' });
            const passe = auth.criarToken({ t: 'impl', p: proj.id, u: usuario.usuario }, 10 * 60);
            return enviar(res, 200, { url: `/implantacao/projeto?passe=${encodeURIComponent(passe)}`, nome: proj.nome });
          }
          if (usuario.papel === 'admin' && rota === '/api/implantacoes/renomear' && req.method === 'POST') { const { id, nome } = await lerJson(req, 2000); await implantacao.renomear(id, nome); return enviar(res, 200, { ok: true }); }
          // Excluir: qualquer pessoa com acesso ao projeto, confirmando com a senha de um administrador
          if (rota === '/api/implantacoes/apagar' && req.method === 'POST') {
            const { id, senha } = await lerJson(req, 2000);
            exigirProjeto(id);
            if (auth.leituraHub(usuario)) return enviar(res, 403, { erro: 'No CTA HUB, só Supervisor ou acima pode excluir arquivos.' });
            if (excedeu(tentativas, 'apagar:' + usuario.usuario, 5)) return enviar(res, 429, { erro: 'Muitas tentativas. Aguarde 10 minutos.' });
            if (!(await auth.senhaDeAdmin(senha))) return enviar(res, 403, { erro: 'Senha de administrador incorreta.' });
            await implantacao.apagar(id, usuario.usuario);
            console.log(`[CTA] projeto de implantação "${id}" excluído por ${usuario.usuario}`);
            return enviar(res, 200, { ok: true });
          }
          if (usuario.papel === 'admin' && rota === '/api/implantacoes/historico' && req.method === 'GET') return enviar(res, 200, { copias: await implantacao.historico(url.searchParams.get('id') || '') });
          if (usuario.papel === 'admin' && rota === '/api/implantacoes/restaurar' && req.method === 'POST') { const { id, hid } = await lerJson(req, 2000); return enviar(res, 200, await implantacao.restaurar(id, hid, usuario.usuario)); }
        } catch (e) { return enviar(res, e.status || (e.conflito ? 409 : 400), { erro: e.message, conflito: !!e.conflito }); }
        return enviar(res, 404, { erro: 'Rota não encontrada' });
      }

      // ----- Active Mind: dashboard do game (ranking), cursos e game -----
      // checagem leve (a cada 30 s) para o alerta sonoro: só o que falta dar ciente
      if (rota === '/api/avisos/novos' && req.method === 'GET') {
        const pend = await avisos.pendentes(usuario).catch(() => ({ itens: [] }));
        return enviar(res, 200, { itens: pend.itens.map(a => ({ id: a.id + (a.lembrete ? ':lembrete' : ''), tipo: a.tipo, nivel: a.nivel, titulo: a.titulo,
          diretoria: a.de?.nivel === 'diretor' || a.nivel === 'extremo' })) });
      }
      if (rota === '/api/avisos') {
        if (req.method === 'GET') return enviar(res, 200, await avisos.listar(usuario));
        if (req.method === 'POST') { try {
          const dados = await lerJson(req, 20000), aba = { reuniao: 'reunioes', chamado: 'chamados' }[dados.tipo];
          if (dados.acao === 'criar' && aba && !auth.abasTeam(usuario).includes(aba)) return enviar(res, 403, { erro: `A aba ${aba === 'reunioes' ? 'Reuniões' : 'Ações / Providências'} do CTA Team não está liberada no seu cadastro.` });
          return enviar(res, 200, await avisos.acao(dados, usuario)); } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); } }
      }
      // CTA ADMIN: pedidos de acesso (qualquer usuário) e caixa/anotações (só CTA Administrador)
      if (rota.startsWith('/api/admin/')) {
        const adm = require('./lib/admin');
        try {
          if (rota === '/api/admin/pedir-acesso' && req.method === 'POST') {
            const r = await adm.pedirAcesso(await lerJson(req, 4000), usuario);
            console.log(`[CTA] pedido de acesso de ${usuario.usuario}`);
            return enviar(res, 200, r);
          }
          if (rota === '/api/admin/meu-pedido' && req.method === 'GET') return enviar(res, 200, await adm.meuPedido(url.searchParams.get('modulo') || '', usuario));
          if (rota === '/api/admin/resumo' && req.method === 'GET') return enviar(res, 200, await adm.resumo(usuario));
          if (rota === '/api/admin/caixa' && req.method === 'GET') return enviar(res, 200, await adm.caixa(usuario));
          if (rota === '/api/admin/mensagem' && req.method === 'POST') return enviar(res, 200, await adm.acaoMensagem(await lerJson(req, 4000), usuario));
          if (rota === '/api/admin/notas' && req.method === 'POST') return enviar(res, 200, await adm.acaoNota(await lerJson(req, 8000), usuario));
        } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      }
      // Administradores: matriz de qualquer pessoa (só leitura) e observações
      if (rota.startsWith('/api/matriz/adm/')) {
        try {
          if (rota === '/api/matriz/adm/pessoas' && req.method === 'GET') return enviar(res, 200, await matriz.pessoasAdm(usuario));
          if (rota === '/api/matriz/adm/ver' && req.method === 'GET') return enviar(res, 200, await matriz.verAdm(url.searchParams.get('u') || '', usuario));
          if (rota === '/api/matriz/adm/observar' && req.method === 'POST') {
            const d = await lerJson(req, 6000); await matriz.observarAdm(d, usuario);
            console.log(`[CTA] observação na matriz de ${d.usuario} por ${usuario.usuario}`);
            return enviar(res, 200, { ok: true });
          }
        } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      }
      if (rota === '/api/matriz') {
        try {
          if (req.method === 'GET') return enviar(res, 200, await matriz.listar(usuario));
          if (req.method === 'POST') return enviar(res, 200, await matriz.acao(await lerJson(req, 8000), usuario));
        } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      }
      if (rota === '/api/tst') {
        if (!auth.podeAbrir(usuario, 'tst')) return enviar(res, 403, { erro: 'Você ainda não tem acesso ao TST. Peça a liberação ao administrador.' });
        try {
          if (req.method === 'GET') return enviar(res, 200, await tst.consultar(Object.fromEntries(url.searchParams), usuario));
          if (req.method === 'POST') return enviar(res, 200, await tst.acao(await lerJson(req, 20000), usuario));
        } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      }
      if (rota === '/api/activemind') {
        if (!auth.podeAbrir(usuario, 'activemind')) return enviar(res, 403, { erro: 'Você ainda não tem acesso ao Active Mind. Peça a liberação ao administrador.' });
        if (req.method === 'GET') return enviar(res, 200, await activemind.painel(usuario));
        if (req.method === 'POST') { try { return enviar(res, 200, await activemind.acao(await lerJson(req, 8000), usuario)); } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); } }
      }

      // ----- CTA Feedback: opiniões e sugestões de melhoria -----
      if (rota === '/api/feedback') {
        if (!auth.podeAbrir(usuario, 'feedback')) return enviar(res, 403, { erro: 'Você ainda não tem acesso ao CTA Feedback. Peça a liberação ao administrador.' });
        try {
          if (req.method === 'GET') return enviar(res, 200, await feedback.listar(usuario));
          if (req.method === 'POST') {
            const d = await lerJson(req, 20_000);
            if (usuario.somenteLeitura && !['enviar', 'apoiar'].includes(d.acao)) return enviar(res, 403, { erro: 'Perfil Cliente: você pode enviar e apoiar feedbacks.' });
            return enviar(res, 200, await feedback.acao(d, usuario));
          }
        } catch (e) { return enviar(res, 400, { erro: e.message }); }
      }

      // ----- CTA Team: Supervisão / Coordenação / Gerência -----
      if (rota.startsWith('/api/team')) {
        if (!auth.podeAbrir(usuario, 'field')) return enviar(res, 403, { erro: 'Você ainda não tem acesso ao CTA Team. Peça a liberação ao administrador.' });
        try {
          if (rota === '/api/team' && req.method === 'GET') {
            const v = await team.visao(usuario);
            v.pessoas = v.pessoas.map(p => ({ ...p, online: Date.now() - (vistos.get(String(p.usuario).toLowerCase()) || 0) < ONLINE_MS }));
            return enviar(res, 200, v);
          }
          // Crachás: quem tem a aba liberada vê a lista completa de usuários ativos (só os dados do crachá)
          if (rota === '/api/team/crachas' && req.method === 'GET') {
            if (!auth.abasTeam(usuario).includes('crachas')) return enviar(res, 403, { erro: 'A aba Cartões de identificação não está liberada no seu cadastro.' });
            const lista = (await auth.listarPublico()).filter(u => u.ativo && !u.excluido)
              .map(u => ({ usuario: u.usuario, nome: u.nome || u.usuario, nivel: u.nivel, celular: u.celular || '' }));
            return enviar(res, 200, { pessoas: lista });
          }
          if (rota === '/api/team/contrato' && req.method === 'POST' && !auth.abasTeam(usuario).includes('estrutura')) return enviar(res, 403, { erro: 'A Estrutura Operacional não está liberada no seu cadastro.' });
          if (rota === '/api/team/contrato' && req.method === 'POST') return enviar(res, 200, await team.contrato(await lerJson(req, 20_000), usuario));
        } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
        return enviar(res, 404, { erro: 'Rota não encontrada' });
      }

      // ----- CTA HUB: módulos -----
      if (rota === '/api/hub/projetos' && req.method === 'GET') {
        const lista = await projetos.listar(usuario);
        // curso novo no Active Mind: o cartão treme com borda amarela até a pessoa abrir o módulo
        const am = lista.find(p => p.chave === 'activemind' && p.liberado !== false);
        if (am) am.alerta = await activemind.alerta(usuario).catch(() => null);
        // Reuniões, chamados e cursos pela Arpol: alerta mais forte pendente em cada cartão
        const pend = await avisos.pendentes(usuario).catch(() => ({ porModulo: {}, itens: [] }));
        for (const p of lista) if (pend.porModulo[p.chave]) p.aviso = pend.porModulo[p.chave];
        return enviar(res, 200, { avisos: pend.itens, projetos: lista, hub: auth.podeHub(usuario), abasHub: { geral: auth.podeAbaHub(usuario, 'visao'), impl: auth.podeAbaHub(usuario, 'impl') } });
      }
      if (rota === '/api/hub/contratos' && req.method === 'GET') {
        if (!auth.podeAbaHub(usuario, 'contratos')) return enviar(res, 403, { erro: 'Você ainda não tem acesso à aba Contratos do CTA HUB. Peça a liberação ao administrador.' });
        return enviar(res, 200, await team.contratosHub(usuario));
      }
      // Prévia da carga de contratos (somente CTA Administrador): lê o estado real e NÃO grava nada
      if (rota === '/api/admin/contratos-origem' && req.method === 'POST') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador envia a planilha de contratos.' });
        return enviar(res, 200, await contratosGestao.guardarOrigem(perfis, (await lerJson(req, 4_500_000)).arquivos));
      }
      if (rota === '/api/admin/contratos-carga' && req.method === 'POST') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador grava a carga de contratos.' });
        if ((await lerJson(req, 2000)).confirmo !== 'GRAVAR') return enviar(res, 400, { erro: 'Confirmação ausente: a carga só grava depois de aprovada a prévia.' });
        const origem = await contratosGestao.lojaOrigem(perfis).ler();
        if (!origem || !origem.divisao) return enviar(res, 409, { erro: 'Envie primeiro a planilha de contratos.' });
        const decisoes = (await contratosGestao.lojaGestao(perfis).ler()).decisoesEntrada || {};
        const r = await contratosGestao.carga({ auth, pmoc, perfis, quem: usuario, origem, decisoes });
        console.log(`[CTA] carga de contratos gravada por ${usuario.usuario}: ${r.res.criados.contratos} contratos novos, ${r.res.criados.usuarios.length} usuários`);
        return enviar(res, 200, { res: r.res, md: r.md });
      }
      // Gravação da base única (somente CTA Administrador, conferido aqui no servidor). "gravar" só vale com a frase de confirmação e depois de a conferência passar.
      if (rota === '/api/admin/base-unica-gravar' && req.method === 'POST') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador grava a base única.' });
        const b = await lerJson(req, 200000);
        try { const r = await baseUnicaGravar.executar({ auth, pmoc, perfis, tt: thermal, fotos: fotosLib, team }, String(b.decisoes || ''), { gravar: b.gravar === true, confirmacao: String(b.confirmacao || ''), por: usuario.usuario });
          return enviar(res, 200, r); } catch (e) { return enviar(res, 400, { erro: e.message }); }
      }
      if (rota === '/api/admin/base-unica-copias' && req.method === 'GET') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador vê as cópias da base única.' });
        return enviar(res, 200, { copias: await baseUnicaGravar.listarCopias() });
      }
      if (rota === '/api/admin/base-unica-restaurar' && req.method === 'POST') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador restaura a cópia da base única.' });
        const b = await lerJson(req, 20000);
        if (String(b.confirmacao || '') !== baseUnicaGravar.CONFIRMA_RESTAURAR) return enviar(res, 400, { erro: `Digite exatamente "${baseUnicaGravar.CONFIRMA_RESTAURAR}" para restaurar.` });
        try { return enviar(res, 200, await baseUnicaGravar.restaurar(String(b.copia || ''), usuario.usuario)); } catch (e) { return enviar(res, 400, { erro: e.message }); }
      }
      // Prévia da base única (somente CTA Administrador): SÓ LEITURA; o relatório não fica guardado
      if (rota === '/api/admin/base-unica-previa' && req.method === 'POST') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador vê a prévia da base única.' });
        const b = await lerJson(req, 200000);
        return enviar(res, 200, await baseUnica.gerar({ auth, pmoc, perfis, tt: thermal, fotos: fotosLib, team }, String(b.decisoes || '')));
      }
      // Auditoria de duplicidades de contratos e pessoas (somente CTA Administrador): SÓ LEITURA, o relatório não fica guardado em lugar nenhum
      if (rota === '/api/admin/auditoria-contratos' && req.method === 'POST') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador vê a auditoria de contratos.' });
        const b = await lerJson(req, 200000);
        return enviar(res, 200, await auditoriaContratos.gerar({ auth, pmoc, perfis, tt: thermal, fotos: fotosLib, team }, String(b.decisoes || '')));
      }
      if (rota === '/api/admin/contratos-previa' && req.method === 'GET') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador vê a prévia da carga de contratos.' });
        return enviar(res, 200, await contratosGestao.previaReal({ auth, pmoc, perfis }));
      }
      if (rota === '/api/hub/pmoc-contratos' && req.method === 'GET') {
        if (!auth.podeAbaHub(usuario, 'contratos')) return enviar(res, 403, { erro: 'Você ainda não tem acesso à aba Contratos do CTA HUB.' });
        return enviar(res, 200, await pmoc.contratosHub(usuario));
      }
      if (rota === '/api/hub/pmoc-ativo' && req.method === 'POST') {
        if (!auth.podeAbaHub(usuario, 'contratos')) return enviar(res, 403, { erro: 'Você ainda não tem acesso à aba Contratos do CTA HUB.' });
        try { const b = await lerJson(req, 5000); return enviar(res, 200, await pmoc.atualizarAtivo(usuario, String(b.clienteId || ''), String(b.id || ''), b.campos || {})); }
        catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      }
      if (rota === '/api/hub/contrato-foto' && req.method === 'GET') {
        if (!auth.podeAbaHub(usuario, 'contratos')) return enviar(res, 403, { erro: 'Sem acesso à aba Contratos.' });
        const img = await team.fotoContratoObter(url.searchParams.get('id'), usuario);
        const m = img && /^data:(image\/[a-z]+);base64,(.*)$/.exec(img);
        if (!m) return enviar(res, 404, { erro: 'Sem foto.' });
        const buf = Buffer.from(m[2], 'base64');
        res.writeHead(200, { 'content-type': m[1], 'content-length': buf.length, 'cache-control': url.searchParams.get('v') ? 'private, max-age=86400' : 'no-cache' });
        return res.end(buf);
      }
      if (rota === '/api/hub/contrato-foto' && req.method === 'POST') {
        if (!auth.podeAbaHub(usuario, 'contratos')) return enviar(res, 403, { erro: 'Sem acesso à aba Contratos.' });
        try { return enviar(res, 200, await team.fotoContrato(await lerJson(req, 700000), usuario)); } catch (e) { return enviar(res, 400, { erro: e.message }); }
      }
      // Ficha do equipamento: seção do Thermal Twin (só para quem pode abrir o módulo; sem acesso, devolve disponivel:false)
      if (rota === '/api/hub/termico-ativo' && req.method === 'GET') {
        if (!(await thermal.podeUsar(usuario))) return enviar(res, 200, { disponivel: false });
        try { return enviar(res, 200, await thermal.fichaEquipamento(usuario, 'p:' + String(url.searchParams.get('cliente') || ''), String(url.searchParams.get('tag') || ''))); }
        catch (e) { return enviar(res, 200, { disponivel: false, motivo: e.message }); }
      }
      if (rota === '/api/hub/abrir' && req.method === 'POST') {
        const { chave } = await lerJson(req, 1000);
        if (!auth.podeAbrir(usuario, chave)) return enviar(res, 403, { erro: 'Você ainda não tem acesso a este módulo. Peça a liberação ao moderador.' });
        if (!(await projetos.podeAbrirOculto(usuario, chave))) return enviar(res, 403, { erro: 'Este módulo ainda não foi liberado. Aguarde o aviso do administrador.' });
        if (!modulos.temApp(chave)) return enviar(res, 404, { erro: 'Este módulo ainda não tem aplicativo.' });
        const passe = auth.criarToken({ t: 'modulo', m: chave, u: usuario.usuario }, 10 * 60);
        return enviar(res, 200, { url: `/modulo/${chave}?passe=${encodeURIComponent(passe)}` });
      }

      // ----- Fotos dos usuários (cadastro e crachás do CTA Team) -----
      if (rota === '/api/usuarios/fotos' && req.method === 'GET') return enviar(res, 200, { fotos: await require('./lib/fotos').indice() });
      if (rota === '/api/usuarios/foto' && req.method === 'GET') {
        const img = await require('./lib/fotos').obter(url.searchParams.get('u') || '');
        if (!img) return enviar(res, 404, { erro: 'Sem foto.' });
        const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(img);
        const buf = Buffer.from(m[2], 'base64');
        // com ?v= (versão da foto) o endereço muda a cada troca e pode ficar em cache; sem versão, sempre confere no servidor
        res.writeHead(200, { 'content-type': m[1], 'content-length': buf.length, 'cache-control': url.searchParams.get('v') ? 'private, max-age=86400' : 'no-cache' });
        return res.end(buf);
      }
      if (rota === '/api/usuarios/foto' && req.method === 'POST') {
        try {
          const { usuario: alvo, img } = await lerJson(req, 700000);
          const eu = String(alvo || '').toLowerCase() === usuario.usuario.toLowerCase();
          const outro = (await auth.listarPublico()).find(x => x.usuario.toLowerCase() === String(alvo || '').toLowerCase());
          if (!outro) return enviar(res, 404, { erro: 'Usuário não encontrado.' });
          // a própria pessoa, o CTA Administrador ou quem está acima dela na hierarquia
          if (!eu && usuario.nivel !== 'admin' && !(usuario.gerencia && auth.rank(usuario.nivel) < auth.rank(outro.nivel))) return enviar(res, 403, { erro: 'Você não pode alterar a foto deste usuário.' });
          return enviar(res, 200, await require('./lib/fotos').definir(outro.usuario, img));
        } catch (e) { return enviar(res, 400, { erro: e.message }); }
      }

      // ----- Moderador (papel admin) -----
      if (rota.startsWith('/api/moderador/')) {
        // Cadastros: administrador, gerente, coordenador e supervisor (cada um só abaixo do seu nível). O resto do painel: só administrador.
        if (rota === '/api/moderador/usuarios' && usuario.gerencia) {
          // gerente, coordenador e supervisor só veem quem está em nível abaixo do seu (e a si mesmos)
          const visivel = x => usuario.nivel === 'admin' || x.usuario.toLowerCase() === usuario.usuario.toLowerCase() || auth.rank(usuario.nivel) < auth.rank(x.nivel);
          const comOnline = l => l.filter(visivel).map(x => ({ ...x, online: Date.now() - (vistos.get(x.usuario.toLowerCase()) || 0) < ONLINE_MS }));
          if (req.method === 'GET') return enviar(res, 200, { usuarios: comOnline(await auth.listarPublico()), niveis: perfis.ROTULO, eu: { usuario: usuario.usuario, nivel: usuario.nivel } });
          if (req.method === 'POST') {
            try {
              const dados = await lerJson(req, 5000);
              const lista = await auth.gerenciar(dados, usuario);
              console.log(`[CTA] ${usuario.usuario} (${usuario.nivel}) cadastros: ${dados.acao} ${dados.usuario || ''}`);
              // novo cadastro com celular/e-mail: envia (ou prepara o link para enviar) os dados do primeiro acesso
              let envio = null;
              if (dados._boasVindas) { try { envio = await auth.mensageiro.boasVindas(dados._boasVindas); } catch (e) { console.warn('[CTA] boas-vindas:', e.message); } }
              return enviar(res, 200, { usuarios: comOnline(lista), envio, login: dados._loginCriado || '' });
            } catch (e) { return enviar(res, 400, { erro: e.message }); }
          }
        }
        // login sugerido (nome.sobrenome) para o cadastro novo; o administrador pode ajustar antes de salvar
        if (rota === '/api/moderador/sugerir-login' && req.method === 'POST' && usuario.gerencia) {
          const b = await lerJson(req, 2000), todos = await auth.todosLogins();
          return enviar(res, 200, { login: auth.gerarLogin(String(b.nome || ''), todos) });
        }
        if (usuario.papel !== 'admin') return enviar(res, 403, { erro: 'Somente o administrador pode fazer isso.' });
        if (rota === '/api/moderador/usuarios-historico' && req.method === 'GET') return enviar(res, 200, { itens: (await auth.historicoCriacao()).slice(-500).reverse() });
        if (rota === '/api/moderador/projetos' && req.method === 'POST') {
          try { return enviar(res, 200, { ok: true, projeto: await projetos.salvar(await lerJson(req, 5000), usuario.usuario), persistente: projetos.persistente() }); }
          catch (e) { return enviar(res, 400, { erro: e.message }); }
        }
        if (rota === '/api/moderador/projetos/ocultar' && req.method === 'POST') {
          try { const b = await lerJson(req, 2000); await projetos.ocultar(String(b.chave || ''), !!b.ocultar, usuario); return enviar(res, 200, { ok: true }); }
          catch (e) { return enviar(res, 400, { erro: e.message }); }
        }
        if (rota === '/api/moderador/projetos/apagar' && req.method === 'POST') {
          try { await projetos.apagar((await lerJson(req, 2000)).chave, usuario); return enviar(res, 200, { ok: true }); }
          catch (e) { return enviar(res, 400, { erro: e.message }); }
        }
        if (rota === '/api/moderador/recarregar' && req.method === 'POST') return enviar(res, 200, { base: await base.carregar() });

        // ----- Base de conhecimento (banco) -----
        const semBanco = () => enviar(res, 400, { erro: 'Configure SUPABASE_URL e SUPABASE_KEY no Render para usar a base de conhecimento.' });
        if (rota === '/api/moderador/resumo') {
          if (!db.ativo) return enviar(res, 200, { banco: false });
          const [resumo] = await db.selecionar('painel_resumo', 'select=*');
          const lacunas = await db.selecionar('lacunas', 'select=pergunta,usuario,criado_em&order=criado_em.desc&limit=20');
          const negativas = await db.selecionar('mensagens', 'select=id,texto,comentario,usuario,criado_em&avaliacao=eq.-1&order=criado_em.desc&limit=10');
          return enviar(res, 200, { banco: true, resumo, lacunas, negativas });
        }
        // Fila de revisão: respostas com 👎 ainda não revisadas, com a pergunta que originou cada uma
        if (rota === '/api/moderador/revisao' && req.method === 'GET') {
          if (!db.ativo) return semBanco();
          const revisadas = new Set(Object.keys((await lojaRevisao.ler()).feitas || {}));
          const neg = (await db.selecionar('mensagens', 'select=id,texto,comentario,usuario,criado_em,fontes&avaliacao=eq.-1&order=criado_em.desc&limit=60')).filter(m => !revisadas.has(String(m.id))).slice(0, 25);
          const itens = [];
          for (const m of neg) {
            const [q] = await db.selecionar('mensagens', `select=texto&usuario=eq.${db.q(m.usuario)}&papel=eq.user&criado_em=lt.${db.q(m.criado_em)}&order=criado_em.desc&limit=1`).catch(() => []);
            itens.push({ id: m.id, pergunta: q?.texto || '', resposta: m.texto, comentario: m.comentario || '', usuario: m.usuario, criado_em: m.criado_em, fontes: (m.fontes || []).map(f => f.arquivo + (f.pagina ? ' p.' + f.pagina : '')).slice(0, 6) });
          }
          return enviar(res, 200, { itens });
        }
        if (rota === '/api/moderador/revisao' && req.method === 'POST') {
          if (!db.ativo) return semBanco();
          const { id, acao, pergunta, correcao, fonte } = await lerJson(req, 20000);
          if (acao === 'corrigir') await baseDados.gravarCorrecao({ pergunta, correcao, fonte, moderador: usuario.usuario });
          else if (acao !== 'descartar') return enviar(res, 400, { erro: 'Ação inválida.' });
          await lojaRevisao.alterar(x => { x.feitas = x.feitas || {}; x.feitas[String(id)] = { por: usuario.usuario, em: new Date().toISOString(), acao }; });
          return enviar(res, 200, { ok: true });
        }
        if (rota === '/api/moderador/nuvens') {
          const st = nuvem.status();
          st.dropbox.conectado = await nuvem.dropboxConectado().catch(() => false);
          return enviar(res, 200, st);
        }
        if (rota === '/api/moderador/conectar/dropbox' && req.method === 'POST') {
          if (!nuvem.status().dropbox.configurado) return enviar(res, 400, { erro: 'Configure DROPBOX_APP_KEY e DROPBOX_APP_SECRET no Render primeiro (veja o guia).' });
          if (!db.ativo) return semBanco();
          const base = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}`;
          return enviar(res, 200, { url: nuvem.urlConectarDropbox(base, auth.criarToken({ t: 'dropbox', u: usuario.usuario }, 900)) });
        }
        if (rota === '/api/moderador/conteudos' && req.method === 'GET') {
          if (!db.ativo) return semBanco();
          const lista = await db.selecionar('documentos',
            'select=id,tipo,titulo,marca,modelo,equipamento,status,erro,paginas,duracao_seg,criado_por,criado_em&tipo=neq.caso&order=criado_em.desc&limit=500');
          // andamento de quem está sendo lido agora (trechos gravados / total) e quantos esperam na fila
          const conteudos = lista.map(c => { const a = baseDados.ANDAMENTO.get(c.id); return a ? { ...c, andamento: a } : c; });
          return enviar(res, 200, { conteudos, fila: baseDados.fila() });
        }
        // Vídeo/áudio em buffer: o aparelho manda o áudio em partes; nada fica guardado, só o texto
        if (rota.startsWith('/api/moderador/midia/') && req.method === 'POST') {
          if (!db.ativo) return semBanco();
          if (!require('./lib/google').usar() && !process.env.OPENAI_API_KEY) return enviar(res, 400, { erro: 'A transcrição precisa da chave do Google (GOOGLE_API_KEY) no servidor.' });
          try {
            if (rota === '/api/moderador/midia/iniciar') {
              const meta = await lerJson(req, 8000);
              if (!meta.titulo) return enviar(res, 400, { erro: 'Informe o título.' });
              const doc = await baseDados.midiaIniciar(meta, usuario.usuario);
              console.log(`[CTA] ${meta.tipo === 'audio' ? 'áudio' : 'vídeo'} em partes iniciado por ${usuario.usuario}: "${meta.titulo}" (${Number(meta.partes) || '?'} partes)`);
              return enviar(res, 200, { ok: true, id: doc.id });
            }
            if (rota === '/api/moderador/midia/parte') {
              const audio = await lerCorpo(req, 14 * 1024 * 1024);
              return enviar(res, 200, { ok: true, ...await baseDados.midiaParte(url.searchParams.get('id'), Number(url.searchParams.get('i')) || 0, Number(url.searchParams.get('inicio')) || 0, audio, req.headers['content-type'] || 'audio/wav') });
            }
            if (rota === '/api/moderador/midia/concluir') { const d = await lerJson(req, 4000); return enviar(res, 200, await baseDados.midiaConcluir(d.id, d)); }
          } catch (e) {
            if (e.limite) return enviar(res, 429, { erro: e.diaria ? 'A cota gratuita diária do Google acabou. Ela volta amanhã.' : 'O Google limitou o uso agora.', diaria: !!e.diaria });
            return enviar(res, 400, { erro: e.message });
          }
        }
        if (rota === '/api/moderador/conteudo' && req.method === 'POST') {
          if (!db.ativo) return semBanco();
          if (!require('./lib/google').usar() && !process.env.OPENAI_API_KEY) return enviar(res, 400, { erro: 'A base precisa da chave do Google (GOOGLE_API_KEY) no servidor (busca inteligente e transcrição).' });
          const meta = JSON.parse(Buffer.from(String(req.headers['x-meta'] || ''), 'base64').toString('utf8') || '{}');
          if ((!meta.titulo && meta.tipo !== 'pasta') || !['manual', 'audio', 'video', 'nota', 'pasta'].includes(meta.tipo)) return enviar(res, 400, { erro: 'Informe o tipo e o título.' });
          const buffer = Number(req.headers['content-length'] || 0) > 0 ? await lerCorpo(req, 50 * 1024 * 1024) : null;
          // Link de nuvem (Google Drive, OneDrive/SharePoint, Dropbox ou link direto)
          if (!buffer?.length && meta.link && nuvem.identificar(meta.link).provedor !== 'youtube') {
            const info = nuvem.identificar(meta.link);
            const tipoPorNome = (nome, padrao) => /\.(pdf|txt|md)$/i.test(nome) ? (padrao === 'nota' ? 'nota' : 'manual')
              : /\.(mp3|m4a|wav|ogg|opus|aac|flac)$/i.test(nome) ? 'audio' : 'video';
            if (meta.tipo === 'pasta' || info.pasta) {
              const arquivos = await nuvem.listarPasta(meta.link);
              if (!arquivos.length) return enviar(res, 400, { erro: 'Nenhum arquivo compatível (PDF, áudio ou vídeo) encontrado na pasta.' });
              // sincroniza: o que já veio desta pasta antes (mesmo link de arquivo) não entra de novo
              const ja = new Set((await db.selecionar('documentos', 'select=origem&status=neq.erro&origem=like.https://drive.google.com*&limit=5000').catch(() => [])).map(d => d.origem));
              let novos = 0;
              for (const a of arquivos) {
                if (ja.has(a.link)) continue;
                const nome = a.nome.replace(/\.(pdf|txt|md)$/i, '');
                await baseDados.cadastrar({ ...meta, tipo: tipoPorNome(a.nome, meta.tipo), titulo: meta.titulo ? `${meta.titulo} — ${nome}` : nome, link: a.link, texto: '' },
                  { obter: a.baixar }, usuario.usuario);
                novos++;
              }
              console.log(`[CTA] pasta da nuvem importada por ${usuario.usuario}: ${novos} novo(s) de ${arquivos.length}`);
              return enviar(res, 200, { ok: true, quantidade: novos, total: arquivos.length, jaNaBase: arquivos.length - novos });
            }
            const doc = await baseDados.cadastrar({ ...meta, tipo: meta.tipo === 'pasta' ? 'manual' : meta.tipo }, { obter: () => nuvem.baixar(meta.link) }, usuario.usuario);
            return enviar(res, 200, { ok: true, id: doc.id });
          }
          if (!buffer?.length && !meta.texto) return enviar(res, 400, { erro: 'Envie um arquivo, um link ou escreva o texto.' });
          // importação em lote: o mesmo título já na base (pronto ou lendo) não entra de novo
          if (meta.lote) {
            const ja = await db.selecionar('documentos', `select=id,status&titulo=eq.${encodeURIComponent(meta.titulo)}&status=neq.erro&limit=1`);
            if (ja.length) return enviar(res, 200, { ok: true, repetido: true, id: ja[0].id });
          }
          const doc = await baseDados.cadastrar(meta, buffer?.length ? { buffer, nomeArquivo: meta.arquivo || 'arquivo', tipoArquivo: req.headers['content-type'] } : {}, usuario.usuario);
          console.log(`[CTA] conteúdo enviado por ${usuario.usuario}: ${meta.tipo} "${meta.titulo}"`);
          return enviar(res, 200, { ok: true, id: doc.id });
        }
        if (rota === '/api/moderador/conteudo/apagar' && req.method === 'POST') {
          if (!db.ativo) return semBanco();
          const { id } = await lerJson(req, 2000);
          const [d] = await db.selecionar('documentos', `select=arquivo&id=eq.${db.q(id)}`);
          if (d?.arquivo) await db.apagarArquivo(d.arquivo);
          await db.apagar('documentos', `id=eq.${db.q(id)}`);
          return enviar(res, 200, { ok: true });
        }
        if (rota === '/api/moderador/casos' && req.method === 'GET') {
          if (!db.ativo) return semBanco();
          const automaticos = await db.selecionar('casos', `select=*&status=eq.aprovado&revisado_por=like.${encodeURIComponent('CyberBot*')}&order=criado_em.desc&limit=20`).catch(() => []);
          return enviar(res, 200, { casos: await db.selecionar('casos', 'select=*&status=eq.pendente&order=criado_em.asc&limit=100'), automaticos });
        }
        if (rota === '/api/moderador/casos' && req.method === 'POST') {
          if (!db.ativo) return semBanco();
          const { id, acao } = await lerJson(req, 2000);
          const [caso] = await db.selecionar('casos', `select=*&id=eq.${db.q(id)}`);
          if (!caso) return enviar(res, 404, { erro: 'Caso não encontrado.' });
          if (acao === 'revogar') {   // desfaz um caso que o bot gravou sozinho: sai da base e fica como rejeitado
            if (caso.documento_id) { await db.apagar('documentos', `id=eq.${db.q(caso.documento_id)}`); }
            await db.atualizar('casos', `id=eq.${db.q(id)}`, { status: 'rejeitado', revisado_por: usuario.usuario, revisado_em: new Date().toISOString() });
          } else if (acao === 'aprovar') await baseDados.aprovarCaso(caso, usuario.usuario);
          else await db.atualizar('casos', `id=eq.${db.q(id)}`, { status: 'rejeitado', revisado_por: usuario.usuario, revisado_em: new Date().toISOString() });
          return enviar(res, 200, { ok: true });
        }
        return enviar(res, 404, { erro: 'Rota não encontrada' });
      }

      if (rota === '/api/versao') return enviar(res, 200, await atualizacao.infoPublica());

      const arq = rota.match(/^\/api\/atualizacao\/arquivo\/(windows|android)$/);
      if (arq) return await atualizacao.enviarArquivo(arq[1], res);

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
        const { mensagem, historico = [], voz, canal, plataforma, tela, ficha, equipamento, imagem } = await lerJson(req, 6000000);
        if (!mensagem || !String(mensagem).trim()) return enviar(res, 400, { erro: 'Mensagem vazia' });
        // Usa também a pergunta anterior para dar contexto a perguntas curtas ("e no VRV III?")
        const anterior = [...historico].reverse().find(m => m.role === 'user')?.content || '';
        // equipamento informado pelo técnico (marca, modelo, série) entra na busca para trazer o manual certo
        const eqp = equipamento && typeof equipamento === 'object' ? { marca: String(equipamento.marca || '').slice(0, 60), modelo: String(equipamento.modelo || '').slice(0, 80), serie: String(equipamento.serie || '').slice(0, 60) } : null;
        const consulta = `${mensagem} ${anterior} ${eqp ? `${eqp.marca} ${eqp.modelo}` : ''}`.trim();
        // Busca ampla em todos os manuais/conteúdos (mais trechos = respostas mais precisas)
        const doBanco = await baseDados.buscar(consulta, 10);
        const trechos = [...doBanco, ...base.buscarTrechos(consulta, doBanco.length ? 3 : 6)].slice(0, 12);
        const candidatos = base.buscarVideos(consulta, 6);
        // Pergunta sobre o conteúdo do CTA (pavimentos, Lista Consolidada, projetos, contratos, chamados…): busca os dados antes
        // o bot conhece todo o conteúdo do CTA que a pessoa pode ver: consulta sempre (resposta curta como "a segunda" usa a pergunta anterior junto)
        let dadosCta = null;
        {
          const curta = String(mensagem).trim().split(/\s+/).length <= 6;
          const r = await require('./lib/consultaCta').consultar(curta && anterior ? `${mensagem} ${anterior}` : mensagem, usuario).then(x => x.resultado).catch(() => null);
          if (r && typeof r === 'object' && (r.resultados || []).length) dadosCta = r;
          // referências cruzadas: outros contratos/projetos com o mesmo equipamento ou que já tiveram problema parecido
          try {
            const ref = await require('./lib/referencias').buscar(curta && anterior ? `${mensagem} ${anterior}` : mensagem, usuario);
            if (ref) { dadosCta = dadosCta || { pergunta: String(mensagem).slice(0, 400), resultados: [] }; dadosCta.resultados.push(ref); }
          } catch (e) { console.warn('[CTA] referências:', e.message); }
        }
        // Base HVAC (kb_*): "teste base" (só admin), RE 9/2003 revogada, ficha de modelo, e pergunta técnica sem nada na base responde que não encontrou
        const kbHvac = require('./lib/kbHvac');
        const direto = async (texto, fontesTxt) => {
          const fontes = (fontesTxt || []).map(f => ({ arquivo: f, tipo: 'nota' }));
          const reg = await baseDados.registrarMensagens([
            { usuario: usuario.usuario, papel: 'user', texto: mensagem, canal: canal === 'voz' ? 'voz' : 'texto', plataforma, fontes: null },
            { usuario: usuario.usuario, papel: 'assistant', texto, canal: canal === 'voz' ? 'voz' : 'texto', plataforma, fontes }]);
          return enviar(res, 200, { resposta: texto, videos: [], assistir: [], fontes, idMensagem: reg?.[1]?.id || null, ficha: typeof ficha === 'string' ? ficha.slice(0, 900) : '', confianca: 'com-fonte' });
        };
        if (usuario.nivel === 'admin' && /^(?:teste|diagn[oó]stico) ia[.!?\s]*$/i.test(String(mensagem).trim())) return direto(await require('./lib/ia').testeIA(), ['Diagnóstico da IA']);
        if (usuario.nivel === 'admin' && /^(?:teste|diagn[oó]stico) base[.!?\s]*$/i.test(String(mensagem).trim())) { const u = require('./lib/ia').USO_IA, g = require('./lib/google');
          return direto(await kbHvac.testeBase() + `\n\nIA de texto: principal ${String(process.env.IA_PROVEDOR_PRINCIPAL || 'gemini').toLowerCase()} (Gemini ${g.usar() ? 'configurado' : 'sem chave'} · Anthropic ${process.env.ANTHROPIC_API_KEY ? 'configurada' : 'sem chave'}). Desde que o servidor iniciou: Gemini ${u.gemini} · Anthropic ${u.anthropic} · só base ${u.base} · falhas ${u.falhas}.${require('./lib/ia').ULTIMOS_ERROS.length ? '\\n\\nÚltimos erros da IA: ' + require('./lib/ia').ULTIMOS_ERROS.slice(0, 3).map(x => `${x.provedor} ${x.status || ''} ${x.motivo}`.replace(/\\s+/g, ' ').slice(0, 220)).join(' | ') : ''}`, ['Base HVAC (kb_*)']); }
        const kb = await kbHvac.consultar(mensagem, anterior).catch(e => { console.warn('[CTA] base HVAC indisponível:', e.message); return { tecnica: false, hits: 0, fontes: [], contexto: '', direta: null }; });
        if (kb.direta) { kbHvac.registrar(usuario.usuario, mensagem, kb.fontes, true); return direto(kb.direta, kb.fontes); }
        if (kb.tecnica && !kb.hits && !trechos.length) {
          kbHvac.registrar(usuario.usuario, mensagem, [], false); baseDados.registrarLacuna(usuario.usuario, mensagem);
          return direto('Não encontrei isso na base de conhecimento, então não vou inventar procedimento, código de erro, peça ou valor. Se você já resolveu algo parecido em campo, registre a experiência (botão "Resolvi um problema") para entrar na base.', []);
        }
        const pedidoIA = { baseHvac: kb.contexto || '', historico, pergunta: mensagem, trechos, videos: candidatos, voz, nome: usuario.nome, dadosCta, tela: tela && typeof tela === 'object' ? tela : null, ficha: typeof ficha === 'string' ? ficha.slice(0, 900) : '', equipamento: eqp, imagem: imagem && typeof imagem.dados === 'string' && imagem.dados.length < 5500000 && /^[A-Za-z0-9+/=]+$/.test(imagem.dados.slice(0, 200)) ? { tipo: String(imagem.tipo || ''), dados: imagem.dados } : null };
        let ret;
        try {
          try { ret = await responder(pedidoIA); }
          catch (e1) { if (!/inst[aá]vel|sobrecarregad|muitas perguntas/i.test(e1.message)) throw e1; console.warn('[CTA] IA instável, tentando de novo:', e1.message); await new Promise(r => setTimeout(r, 2500)); ret = await responder(pedidoIA); }
        } catch (eIA) {
          // IA fora do ar: em vez de erro, mostra o que a base tem sobre a pergunta (e deixa claro que não é uma resposta elaborada)
          const r = require('./lib/confianca').respostaDaBase(trechos, /cr[ée]dito|cota|limite/i.test(eIA.message) ? 'A IA atingiu o limite de uso agora' : 'A IA está instável agora');
          if (!r) { if (usuario.nivel === 'admin') eIA.message += ' [detalhe técnico para o administrador: ' + (require('./lib/ia').ULTIMOS_ERROS[0] ? `${require('./lib/ia').ULTIMOS_ERROS[0].provedor} ${require('./lib/ia').ULTIMOS_ERROS[0].status || ''} ${require('./lib/ia').ULTIMOS_ERROS[0].motivo}` : 'sem detalhe') + ']'; throw eIA; }
          console.error('[CTA] IA indisponível, respondi só com a base:', eIA.message); require('./lib/ia').USO_IA.base++;
          const det = require('./lib/ia').ULTIMOS_ERROS.slice(0, 2).map(x => `${x.provedor} ${x.status || ''} ${x.motivo}`.replace(/\s+/g, ' ').slice(0, 220));
          ret = { texto: r + (usuario.nivel === 'admin' && det.length ? `\n\n🔧 Detalhe técnico (só o administrador vê): ${det.join(' | ')}` : ''), idsVideos: [], web: [], ficha: ficha || '', confianca: 'com-fonte' };
        }
        const { texto, idsVideos, web, ficha: fichaNova, confianca } = ret;
        const videos = idsVideos.map(id => candidatos.find(v => String(v.id) === id)).filter(Boolean).map(yt.publico);
        // vídeos/áudios da base que têm link (ex.: Google Drive): botão "Assistir" visível abaixo da resposta
        const assistir = [...new Map(trechos.filter(t => (t.tipo === 'video' || t.tipo === 'audio') && /^https?:\/\//.test(t.origem || ''))
          .map(t => [t.origem, { titulo: t.fonte, link: t.origem, tipo: t.tipo, inicio_seg: t.inicio_seg ?? null }])).values()].slice(0, 3);
        const fontes = [...new Map(trechos.map(t => [t.fonte + (t.pagina || '') + (t.inicio_seg ?? ''),
          { arquivo: t.fonte, pagina: t.pagina, tipo: t.tipo, inicio_seg: t.inicio_seg,
            link: /^https?:\/\//.test(t.origem || '') && !/youtu/.test(t.origem) ? t.origem : undefined }])).values()];
        fontes.push(...(web || []));
        if (!trechos.length) baseDados.registrarLacuna(usuario.usuario, mensagem);
        if (kb.tecnica) kbHvac.registrar(usuario.usuario, mensagem, kb.fontes, kb.hits > 0 || trechos.length > 0);
        const reg = await baseDados.registrarMensagens([
          { usuario: usuario.usuario, papel: 'user', texto: mensagem, canal: canal === 'voz' ? 'voz' : 'texto', plataforma, fontes: null },   // mesmas chaves nas duas linhas (o banco recusa lote com chaves diferentes)
          { usuario: usuario.usuario, papel: 'assistant', texto, canal: canal === 'voz' ? 'voz' : 'texto', plataforma, fontes },
        ]);
        // aprendizado: se o técnico contou um problema resolvido, o bot valida e grava (ou manda para o moderador) em segundo plano
        aprendizado.aprender({ usuario: usuario.usuario, mensagem, historico, trechos })
          .then(r => { if (r.acao !== 'descartado') console.log(`[CTA] aprendizado: ${r.acao} · ${usuario.usuario}`); })
          .catch(e => console.warn('[CTA] aprendizado falhou:', ocultarSegredos(e.message)));
        return enviar(res, 200, { resposta: texto, videos, assistir, fontes, idMensagem: reg?.[1]?.id || null, ficha: fichaNova || '', confianca });
      }

      if (rota === '/api/conversa/sessao' && req.method === 'POST') {
        const { ambiente, voz } = await lerJson(req, 2000);
        return enviar(res, 200, await tempoReal.criarSessao(usuario, { ambiente, voz }));
      }
      // Editar um arquivo de texto do usuário com a OpenAI (o arquivo é aberto e substituído no aparelho dele)
      // Edição com IA nas partes liberadas pelo CTA Administrador (projetos, conhecimento, avisos, crachá)
      // Diagnóstico da IA (CTA Administrador): qual provedor, quais modelos, se a chave responde e a reindexação dos manuais
      if (rota === '/api/ia/diagnostico' && req.method === 'GET') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Só o CTA Administrador.' });
        const g = require('./lib/google'), bd = require('./lib/baseDados');
        const r = { ultimosErros: require('./lib/ia').ULTIMOS_ERROS, provedor: g.usar() ? 'Google (Gemini)' : process.env.OPENAI_API_KEY ? 'OpenAI' : 'nenhum', reindexacao: { ...bd.REIDX } };
        if (g.usar()) { try { r.google = await g.diagnostico(); } catch (e) { r.erro = e.message; } }
        return enviar(res, 200, r);
      }
      if (rota.startsWith('/api/ia-editar/')) {
        const ei = require('./lib/edicaoIA');
        try {
          if (rota === '/api/ia-editar/partes' && req.method === 'GET') return enviar(res, 200, { partes: ei.partesLiberadas(usuario) });
          if (rota === '/api/ia-editar/alvos' && req.method === 'GET') return enviar(res, 200, { alvos: await ei.alvos(usuario, url.searchParams.get('parte')) });
          if (rota === '/api/ia-editar/preparar' && req.method === 'POST') return enviar(res, 200, await ei.preparar(usuario, await lerJson(req, 20000)));
          if (rota === '/api/ia-editar/salvar' && req.method === 'POST') return enviar(res, 200, await ei.salvar(usuario, await lerJson(req, 2 * 1024 * 1024)));
        } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
      }
      if (rota === '/api/editar-texto' && req.method === 'POST') {
        if (!auth.podeIA(usuario, 'arquivos')) return enviar(res, 403, { erro: 'A edição de arquivos com IA não está liberada no seu cadastro. Peça ao CTA Administrador.' });
        try { return enviar(res, 200, await require('./lib/editarTexto').editarTexto(await lerJson(req, 1024 * 1024))); }
        catch (e) { return enviar(res, 400, { erro: e.message }); }
      }
      // Estoque HVAC: dados no CTA (compartilhados por quem tem o CTA Supply)
      if (rota === '/api/estoque' || rota === '/api/estoque/apagar') {
        if (!auth.podeAbrir(usuario, 'supply')) return enviar(res, 403, { erro: 'O CTA Supply não está liberado no seu cadastro.' });
        const est = require('./lib/estoque');
        try {
          if (req.method === 'GET') return enviar(res, 200, await est.ler(url.searchParams.get('desde'), usuario));
          if (req.method === 'POST') { const d = await lerJson(req, 8 * 1024 * 1024); return enviar(res, 200, rota === '/api/estoque' ? await est.gravar(d, usuario) : await est.apagar(d, usuario)); }
        } catch (e) { return enviar(res, e.codigo || 400, { erro: e.message }); }
      }
      // PCs ligadas ao contrato oficial (base única). Leitura: quem tem o CTA Supply, o CTA Team ou é administrador. Escrita: conferida no servidor (supervisor/coordenador do contrato ou administrador).
      if (rota.startsWith('/api/pcs')) {
        const pcsLib = require('./lib/pcs');
        if (!(auth.podeAbrir(usuario, 'supply') || usuario.nivel === 'admin' || (auth.abasTeam(usuario) || []).length)) return enviar(res, 403, { erro: 'Você não tem acesso às PCs.' });
        try {
          if (rota === '/api/pcs' && req.method === 'GET') return enviar(res, 200, await pcsLib.listar(usuario));
          if (req.method === 'POST') {
            const b = await lerJson(req, 20000);
            if (rota === '/api/pcs/criar') return enviar(res, 200, await pcsLib.criar(b, usuario, { origem: 'manual' }));
            if (rota === '/api/pcs/vincular') return enviar(res, 200, await pcsLib.vincular(b.pc, String(b.contrato || ''), usuario));
            if (rota === '/api/pcs/desvincular') return enviar(res, 200, await pcsLib.desvincular(b.pc, String(b.contrato || ''), usuario));
            if (rota === '/api/pcs/editar') return enviar(res, 200, await pcsLib.editar(b.pc, { status: b.status, descricao: b.descricao }, usuario));
            if (rota === '/api/pcs/numero') return enviar(res, 200, await pcsLib.alterarNumero(b.pc, b.numero, b.motivo, usuario));
            if (rota === '/api/pcs/dupla') return enviar(res, 200, await pcsLib.confirmarDupla(b.pc, b.contratos, b.motivo, usuario));
          }
        } catch (e) { return enviar(res, e.codigo || 400, { erro: e.message }); }
      }
      // Carga das PCs + fusão de contratos duplicados (somente CTA Administrador). "gravar" só vale com a frase de confirmação e depois de a conferência passar; a prévia não grava nada.
      if (rota === '/api/admin/pcs-carga' && req.method === 'POST') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o CTA Administrador carrega PCs e funde contratos.' });
        const b = await lerJson(req, 400000), cargaLib = require('./lib/pcsCarga');
        try { return enviar(res, 200, await cargaLib.executar({ auth, pmoc, perfis, tt: thermal, fotos: fotosLib, team }, { planilha: String(b.planilha || ''), equivalencias: String(b.equivalencias || ''), fusao: b.fusao && typeof b.fusao === 'object' ? { termo: String(b.fusao.termo || ''), ids: Array.isArray(b.fusao.ids) ? b.fusao.ids.map(String) : [], destino: String(b.fusao.destino || ''), coordenador: String(b.fusao.coordenador || '') } : null, totalEsperado: Number(b.totalEsperado) || 0 },
          { gravar: b.gravar === true, confirmacao: String(b.confirmacao || ''), por: usuario.usuario })); } catch (e) { return enviar(res, 400, { erro: e.message }); }
      }
      // Estoque HVAC: leitura de nota fiscal / print / texto. Mesmo contrato da função do Netlify do app original:
      // GET = diagnóstico; POST = repassa o pedido montado pelo app à API da Anthropic e devolve em streaming.
      if (rota === '/api/ler-documento') {
        if (!auth.podeAbrir(usuario, 'supply')) return enviar(res, 403, { erro: 'O CTA Supply não está liberado no seu cadastro.' });
        const g = require('./lib/google'), pg = g.usar();
        const chave = process.env.ANTHROPIC_API_KEY, modelo = pg ? 'Google ' + await g.modelo('texto') : process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
        if (req.method === 'GET') return enviar(res, 200, { ok: pg || !!chave, chave: pg || !!chave, codigo_exigido: false, codigo_ok: true, modelo });
        if (req.method !== 'POST') return enviar(res, 405, { erro: 'Use POST.' });
        if (pg) {
          // Google (Gemini): lê o pedido montado pelo app (formato da Anthropic) e devolve no mesmo formato de streaming que o app espera
          let ped; try { ped = JSON.parse((await lerCorpo(req, 9 * 1024 * 1024)).toString('utf8')); } catch { return enviar(res, 413, { erro: 'Arquivo grande demais para uma leitura. Envie fotos das páginas ou um PDF menor.' }); }
          let r;
          try { r = await g.conversar({ sistema: ped.system || '', mensagens: ped.messages || [], maxTokens: Math.max(Number(ped.max_tokens) || 8000, 8000), json: true }); }
          catch (e) { return enviar(res, 502, { erro: e.limite ? (e.diaria ? 'A cota gratuita diária do Google acabou (em todos os modelos de texto). Ela volta amanhã; para não parar, ative o faturamento da chave no Google AI Studio.' : 'O Google limitou o uso agora (limite por minuto). Aguarde um minuto e tente de novo.') : 'A IA do Google recusou a leitura: ' + e.message }); }
          res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', ...CORS });
          res.write('data: ' + JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: r.texto || '' } }) + '\n\n');
          res.write('data: ' + JSON.stringify({ type: 'message_stop' }) + '\n\n');
          return res.end();
        }
        if (!chave) return enviar(res, 500, { erro: 'A leitura de documentos precisa da variável ANTHROPIC_API_KEY no servidor do CTA (Render).' });
        let corpo; try { corpo = await lerCorpo(req, 9 * 1024 * 1024); } catch { return enviar(res, 413, { erro: 'Arquivo grande demais para uma leitura. Envie fotos das páginas ou um PDF menor.' }); }
        let r;
        await antesDaApi('anthropic');   // pausa antes da chamada da API
        try { r = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '') + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' }, body: corpo }); }
        catch (e) { return enviar(res, 502, { erro: 'O servidor do CTA não conseguiu falar com a IA: ' + (e.message || 'erro de rede') }); }
        if (!r.ok) { const t = await r.text(); let m = t.slice(0, 300); try { m = JSON.parse(t).error.message || m; } catch {} return enviar(res, 502, { erro: `A IA recusou a leitura (${r.status}): ${m}` }); }
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', ...CORS });
        const leitor = r.body.getReader();
        for (;;) { const { done, value } = await leitor.read(); if (done) break; res.write(Buffer.from(value)); }
        return res.end();
      }
      if (rota === '/api/conversa/caiu' && req.method === 'POST') {
        const { codigo, motivo, ativo } = await lerJson(req, 2000);
        console.log(`[S.A.T] conversa por voz encerrada pelo Google (${Number(codigo) || '?'}${motivo ? ': ' + String(motivo).slice(0, 200) : ''})${ativo ? '' : ' após encerrar'} · ${usuario.nome || usuario.usuario}`);
        return enviar(res, 200, { ok: true });
      }
      if (rota === '/api/conversa/ferramenta' && req.method === 'POST') {
        const { nome, args } = await lerJson(req, 20_000);
        return enviar(res, 200, await tempoReal.executarFerramenta(nome, args, usuario));
      }

      // ----- Memória dos atendimentos -----
      if (rota === '/api/conversa/registrar' && req.method === 'POST') {
        const { papel, texto, plataforma } = await lerJson(req, 20_000);
        if (texto && ['user', 'assistant'].includes(papel)) {
          await baseDados.registrarMensagens([{ usuario: usuario.usuario, papel, texto: String(texto).slice(0, 8000), canal: 'tempo_real', plataforma }]);
        }
        return enviar(res, 200, { ok: true });
      }
      if (rota === '/api/avaliar' && req.method === 'POST') {
        const { id, avaliacao, comentario } = await lerJson(req, 5000);
        if (!db.ativo || !id) return enviar(res, 200, { ok: false });
        await db.atualizar('mensagens', `id=eq.${Number(id)}&usuario=eq.${db.q(usuario.usuario)}`, { avaliacao: avaliacao > 0 ? 1 : -1, comentario: comentario ? String(comentario).slice(0, 1000) : null });
        return enviar(res, 200, { ok: true });
      }
      // ----- Foto da etiqueta: ficha do equipamento (leitura, confirmação e cadastro; permissões conferidas em lib/etiqueta.js) -----
      if (rota.startsWith('/api/etiqueta/')) {
        const et = require('./lib/etiqueta');
        try {
          if (rota === '/api/etiqueta/ler' && req.method === 'POST') { const b = await lerJson(req, 6000000); return enviar(res, 200, await et.processar(usuario, { imagem: b.imagem, canal: String(b.canal || 'chat').slice(0, 20) })); }
          if (rota === '/api/etiqueta/confirmar' && req.method === 'POST') return enviar(res, 200, await et.confirmar(usuario, await lerJson(req, 20000)));
          if (rota === '/api/etiqueta/cadastrar' && req.method === 'POST') return enviar(res, 200, await et.cadastrar(usuario, await lerJson(req, 20000)));
          if (rota === '/api/etiqueta/metricas' && req.method === 'GET') { if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Somente o administrador.' }); return enviar(res, 200, await et.metricas()); }
        } catch (e) { return enviar(res, e.status || 400, { erro: e.message }); }
        return enviar(res, 404, { erro: 'Rota não encontrada' });
      }
      if (rota === '/api/kb/consultas' && req.method === 'GET') {
        if (usuario.nivel !== 'admin') return enviar(res, 403, { erro: 'Só o CTA Administrador.' });
        return enviar(res, 200, await require('./lib/kbHvac').consultas());
      }
      if (rota === '/api/casos' && req.method === 'POST') {
        if (!db.ativo) return enviar(res, 400, { erro: 'O banco de dados ainda não está configurado no servidor.' });
        const c = await lerJson(req, 20_000);
        if (!c.problema || !c.solucao) return enviar(res, 400, { erro: 'Informe o problema e a solução.' });
        const campo = v => (v ? String(v).slice(0, 2000) : null);
        await db.inserir('casos', [{ usuario: usuario.usuario, mensagem_id: c.mensagem_id || null, marca: campo(c.marca), modelo: campo(c.modelo),
          equipamento: campo(c.equipamento), problema: campo(c.problema), causa: campo(c.causa), solucao: campo(c.solucao) }], { retornar: false });
        return enviar(res, 200, { ok: true });
      }

      // ----- Transcrições de campo: compartilhadas com toda a equipe e pesquisáveis pelo bot -----
      if (rota === '/api/transcricoes' && req.method === 'GET') {
        if (!db.ativo) return enviar(res, 200, { transcricoes: [] });
        const desde = url.searchParams.get('desde') || '';
        return enviar(res, 200, { transcricoes: await baseDados.listarTranscricoes(/^\d{4}-\d{2}-\d{2}T[\d:.+Z-]+$/.test(desde) ? desde : '') });
      }
      if (rota === '/api/transcricoes' && req.method === 'POST') {
        if (!db.ativo) return enviar(res, 400, { erro: 'O banco de dados ainda não está configurado no servidor.' });
        const { titulo, texto } = await lerJson(req, 400_000);
        return enviar(res, 200, { ok: true, ...(await baseDados.salvarTranscricao({ usuario: usuario.usuario, titulo, texto })) });
      }

      if (rota === '/api/fala' && req.method === 'POST') {
        const { texto, voz } = await lerJson(req, 20_000);
        if (!texto || !String(texto).trim()) return enviar(res, 400, { erro: 'Texto vazio' });
        const mp3 = await sintetizar(texto, voz);
        res.writeHead(200, { 'content-type': mp3.tipo || 'audio/mpeg', 'content-length': mp3.length, ...CORS });
        return res.end(mp3);
      }

      if (rota === '/api/voz' && req.method === 'POST') {
        const audio = await lerCorpo(req);
        const rapido = url.searchParams.get('uso') === 'ativacao';
        let nomes = [];
        if (!rapido) { try { nomes = (await require('./lib/consultaCta').vocabulario(null)).filter(n => !/\s/.test(n) || n.length <= 30).slice(0, 40); } catch {} }
        return enviar(res, 200, { texto: await transcrever(audio, req.headers['content-type'] || 'audio/webm', { rapido, nomes }) });
      }

      return enviar(res, 404, { erro: 'Rota não encontrada' });
    }

    // ----- Versão web (opcional): abre o S.A.T direto no navegador pelo endereço do servidor -----
    const arquivo = path.normalize(path.join(WEB, rota === '/' ? 'index.html' : rota));
    if (!arquivo.startsWith(WEB + path.sep) && arquivo !== WEB || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
      res.writeHead(404); return res.end('Não encontrado');
    }
    // Sempre confere com o servidor se o arquivo mudou (304 quando não mudou): a versão nova aparece logo após publicar
    const st = fs.statSync(arquivo), modificado = st.mtime.toUTCString();
    const ext = path.extname(arquivo).toLowerCase();
    const cab = { 'content-type': TIPOS[ext] || 'application/octet-stream', 'last-modified': modificado, ...SEGURANCA,
      'cache-control': ['.html', '.js', '.css', '.json'].includes(ext) || rota === '/' ? 'no-cache' : 'public, max-age=86400' };
    if (req.headers['if-modified-since'] === modificado) { res.writeHead(304, cab); return res.end(); }
    res.writeHead(200, cab);
    fs.createReadStream(arquivo).pipe(res);
  } catch (e) {
    console.error('[CTA]', ocultarSegredos(e.message));
    if (!res.headersSent) enviar(res, e.status || 500, { erro: e.status ? e.message : 'Erro interno no servidor: ' + e.message }); else res.end();
  }
});

base.carregar().then(async () => {
  auth.criarToken({}, 1); // confere se SAT_SEGREDO está configurado antes de abrir
  await auth.migrarParaBanco().catch(e => console.error('[CTA] migração de usuários falhou:', e.message));
  // troca do provedor de IA: refaz os vetores dos manuais em segundo plano (a busca volta a funcionar quando terminar)
  setTimeout(() => require('./lib/baseDados').reindexarSeMudou().catch(e => console.error('[S.A.T] reindexação:', e.message)), 15000);
  // base do bot: continua leituras interrompidas, grava as notas técnicas curadas e completa vetores que ficaram para depois
  setTimeout(async () => {
    const bd = require('./lib/baseDados');
    await bd.retomarPendentes().catch(e => console.error('[CTA] retomar:', e.message));
    await require('./lib/curadoria').semear().catch(e => console.error('[CTA] notas curadas:', e.message));
    await require('./lib/curadoria').semearFontes().catch(e => console.error('[CTA] textos oficiais:', e.message));
    bd.completarVetores().catch(() => {});
    // Thermal Twin: recalcula as previsões a cada 3 h (idempotente) e uma vez logo após a partida
    setTimeout(() => thermal.calcularTodos().catch(e => console.warn('[thermal]', e.message)), 90e3).unref();
    setInterval(() => thermal.calcularTodos().then(() => thermalEmail.gerarTodos()).catch(e => console.warn('[thermal]', e.message)), 3 * 3600e3).unref();
    setInterval(() => bd.completarVetores().catch(() => {}), 15 * 60e3);
  }, 20000);
  servidor.listen(PORTA, () => {
  console.log(`[S.A.T] servidor no ar: http://localhost:${PORTA}`);
  setTimeout(() => { perfis.perfil('').catch(() => {}); perfis.team.ler().catch(() => {}); }, 1500);
  setTimeout(() => activemind.aplicarLancamentos().catch(e => console.warn('[activemind] lançamento falhou:', e.message)), 3500);
  // Carga única dos 7 contratos de PMOC (aprovada em 22/12/2026): só grava se os totais baterem; marca para não repetir
  setTimeout(async () => {
    try {
      const mig = require('./lib/perfis').criarLoja('migracoes', () => ({}));
      if ((await mig.ler()).cargaPmoc20261222) return;
      const carga = require('./lib/pmocCarga'), linhas = carga.carregar();
      const div = carga.conferir(await pmoc.cargaEmMassa('sistema', linhas, carga.CONTRATOS, { gravar: false }));
      if (div.length) return console.error('[CTA] Carga PMOC não aplicada, totais divergem:', div.join('; '));
      const rel = await pmoc.cargaEmMassa('sistema', linhas, carga.CONTRATOS, { gravar: true });
      await mig.alterar(d => { d.cargaPmoc20261222 = new Date().toISOString(); });
      console.log(`[CTA] Carga PMOC aplicada: ${rel.total.ativosNovos} ativos novos em ${Object.keys(rel.contratos).length} contratos.`);
    } catch (e) { console.error('[CTA] Carga PMOC falhou:', e.message); }
  }, 9000);
  setTimeout(() => arinspec.limparLegado().catch(e => console.error('[CTA] ARInspec: limpeza do módulo anterior falhou:', e.message)), 6000);
  setTimeout(() => implantacao.aplicarImportacoes().catch(e => console.warn('[implantação] importação falhou:', e.message)), 3000);
});
}).catch(e => { console.error('[S.A.T] não iniciou:', e.message); process.exit(1); });
