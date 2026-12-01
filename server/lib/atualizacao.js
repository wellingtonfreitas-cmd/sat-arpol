// Informa a versão mais recente dos apps e entrega o instalador.
// Fonte automática: a última "Release" do GitHub (criada pelo workflow após compilar).
// Fonte manual (alternativa): data/versao.json com links próprios.
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

const DATA = process.env.SAT_DATA_DIR || path.join(__dirname, '..', 'data');
const REPO = process.env.GITHUB_REPO || '';        // ex.: "arpol/sat"
const TOKEN = process.env.GITHUB_TOKEN || '';      // necessário se o repositório for privado
let cache = { quando: 0, dados: null };

const cabecalhos = extra => ({
  'user-agent': 'SAT-servidor',
  ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
  ...extra,
});

async function ultimaVersao() {
  if (cache.dados && Date.now() - cache.quando < 5 * 60_000) return cache.dados;
  let dados;
  if (REPO) {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: cabecalhos({ accept: 'application/vnd.github+json' }) });
    if (!r.ok) throw new Error(`Não consegui consultar as atualizações no GitHub (${r.status}${r.status === 401 ? ': token inválido ou vencido' : r.status === 404 ? ': repositório não encontrado, sem acesso do token ou sem versões publicadas' : ''})`);
    const rel = await r.json();
    const achar = ext => rel.assets.find(a => a.name.toLowerCase().endsWith(ext));
    dados = {
      versao: rel.tag_name.replace(/^v/i, ''),
      notas: (rel.body || '').trim(),
      arquivos: { windows: achar('.exe'), android: achar('.apk') },
    };
  } else {
    const arq = path.join(DATA, 'versao.json');
    const m = fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, 'utf8')) : { versao: '1' };
    dados = { versao: String(m.versao), notas: m.notas || '', arquivos: { windows: m.windows && { url: m.windows }, android: m.android && { url: m.android } } };
  }
  cache = { quando: Date.now(), dados };
  return dados;
}

async function infoPublica() {
  const d = await ultimaVersao();
  return {
    versao: d.versao,
    rotulo: `CTA V.${d.versao}`,
    notas: d.notas,
    windows: d.arquivos.windows ? '/api/atualizacao/arquivo/windows' : null,
    android: d.arquivos.android ? '/api/atualizacao/arquivo/android' : null,
  };
}

// Envia o instalador ao app (passando pelo servidor, assim funciona mesmo com repositório privado)
async function enviarArquivo(plataforma, res) {
  const d = await ultimaVersao();
  const a = d.arquivos[plataforma];
  if (!a) { res.writeHead(404); return res.end('Arquivo não disponível'); }
  const doGithub = !!a.browser_download_url;
  const url = doGithub ? (TOKEN ? a.url : a.browser_download_url) : a.url;
  const r = await fetch(url, { headers: doGithub ? cabecalhos(TOKEN ? { accept: 'application/octet-stream' } : {}) : {} });
  if (!r.ok) { res.writeHead(502); return res.end('Falha ao obter o instalador'); }
  res.writeHead(200, {
    'content-type': 'application/octet-stream',
    ...(r.headers.get('content-length') ? { 'content-length': r.headers.get('content-length') } : {}),
    'content-disposition': `attachment; filename="${plataforma === 'windows' ? 'CTA-CyberBot-Instalador.exe' : 'CTA-CyberBot-Android.apk'}"`,
  });
  Readable.fromWeb(r.body).pipe(res);
}

module.exports = { infoPublica, enviarArquivo };
