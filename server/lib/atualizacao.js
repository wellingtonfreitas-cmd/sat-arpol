// Informa a versão mais recente dos apps e entrega o instalador.
// Fonte automática: a última "Release" do GitHub (criada pelo workflow após compilar).
// Fonte manual (alternativa): data/versao.json com links próprios.
const fs = require('fs');
const path = require('path');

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

// Entrega o instalador SEM passar o arquivo pelo servidor: redireciona o app/navegador para o GitHub.
// (Antes o servidor repassava o arquivo; cada atualização do app Windows são ~82 MB e isso estourou os 5 GB/mês
// de tráfego gratuito do Render, que suspendeu o serviço.)
// Repositório público: vai direto ao link público do arquivo (testado: funciona mesmo com o cabeçalho de
// autorização que o app manda). Releases privadas (RELEASES_PRIVADAS=1 + token): repassa um link temporário assinado.
async function enviarArquivo(plataforma, res) {
  const d = await ultimaVersao();
  const a = d.arquivos[plataforma];
  if (!a) { res.writeHead(404); return res.end('Arquivo não disponível'); }
  let destino = a.url;
  if (a.browser_download_url) {
    destino = a.browser_download_url;
    if (TOKEN && process.env.RELEASES_PRIVADAS === '1') {
      const r = await fetch(a.url, { headers: cabecalhos({ accept: 'application/octet-stream' }), redirect: 'manual' });
      const loc = r.headers.get('location');
      if (loc) destino = loc;
      try { await r.body?.cancel(); } catch {}
    }
  }
  if (!destino) { res.writeHead(502); return res.end('Falha ao obter o instalador'); }
  res.writeHead(302, { location: destino, 'cache-control': 'no-store' });
  res.end();
}

module.exports = { infoPublica, enviarArquivo };
