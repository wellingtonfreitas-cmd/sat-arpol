// Carrega a base de conhecimento (manuais em .md / .txt) e a biblioteca de vídeos.
const fs = require('fs');
const path = require('path');
const { IndiceBM25 } = require('./busca');
const yt = require('./youtube');

const DATA = process.env.SAT_DATA_DIR || path.join(__dirname, '..', 'data');
const DIR_CONHECIMENTO = path.join(DATA, 'conhecimento');
const ARQ_VIDEOS = path.join(DATA, 'videos.json');

const TAM_TRECHO = 1200;   // caracteres por trecho
const SOBREPOSICAO = 200;

let indiceDocs = null, indiceVideos = null, videos = [], resumo = {};

function picotar(texto, fonte) {
  // Respeita marcadores de página "[[pagina N]]" gerados pela ferramenta de PDF
  const trechos = [];
  let pagina = null;
  const partes = texto.split(/(\[\[pagina \d+\]\])/i);
  for (const parte of partes) {
    const m = parte.match(/\[\[pagina (\d+)\]\]/i);
    if (m) { pagina = Number(m[1]); continue; }
    const limpo = parte.replace(/\s+\n/g, '\n').trim();
    for (let i = 0; i < limpo.length; i += TAM_TRECHO - SOBREPOSICAO) {
      const t = limpo.slice(i, i + TAM_TRECHO).trim();
      if (t.length > 40) trechos.push({ fonte, pagina, texto: t });
    }
  }
  return trechos;
}

async function carregar() {
  const trechos = [];
  const arquivos = fs.existsSync(DIR_CONHECIMENTO)
    ? fs.readdirSync(DIR_CONHECIMENTO, { recursive: true }).filter(f => /\.(md|txt)$/i.test(f) && !/LEIA-ME/i.test(f))
    : [];
  for (const f of arquivos) {
    const texto = fs.readFileSync(path.join(DIR_CONHECIMENTO, f), 'utf8');
    // O nome da pasta/arquivo entra no texto para ajudar a busca (ex.: "daikin/vrv-ii-manual-servico.md")
    for (const t of picotar(texto, f)) trechos.push({ ...t, busca: f.replace(/[-_/\\.]/g, ' ') + ' ' + t.texto });
  }
  indiceDocs = new IndiceBM25(trechos, d => d.busca);

  videos = fs.existsSync(ARQ_VIDEOS) ? JSON.parse(fs.readFileSync(ARQ_VIDEOS, 'utf8')) : [];
  videos = videos.filter(v => (v.url || v.youtube) && !/COLE-AQUI/.test(String(v.url || '') + String(v.youtube || '')));
  // Vídeos do YouTube cadastrados pelo Painel do moderador (banco de dados)
  const db = require('./db');
  if (db.ativo) {
    try {
      const docs = await db.selecionar('documentos', 'select=id,titulo,marca,modelo,equipamento,assunto,origem&tipo=eq.video&status=eq.pronto&origem=ilike.*youtu*');
      for (const d of docs) videos.push({ id: 'db-' + d.id, titulo: d.titulo, marca: d.marca, modelo: d.modelo, categoria: d.assunto,
        tags: [d.equipamento, d.assunto].filter(Boolean), youtube: d.origem });
    } catch (e) { console.error('[CTA] vídeos do banco indisponíveis:', e.message); }
  }
  await yt.completarDados(videos);
  indiceVideos = new IndiceBM25(videos, v =>
    [v.titulo, v.descricao, v.marca, v.modelo, v.categoria, ...(v.tags || [])].filter(Boolean).join(' '));

  resumo = { documentos: arquivos.length, trechos: trechos.length, videos: videos.length };
  console.log('[CTA] base carregada:', resumo);
  return resumo;
}

module.exports = {
  carregar,
  buscarTrechos: (q, n = 6) => indiceDocs.buscar(q, n, 1.0).map(r => r.doc),
  buscarVideos: (q, n = 4) => indiceVideos.buscar(q, n, 1.0).map(r => r.doc),
  listarVideos: () => videos,
  acharVideo: id => videos.find(v => String(v.id) === String(id)),
  resumo: () => resumo,
};
