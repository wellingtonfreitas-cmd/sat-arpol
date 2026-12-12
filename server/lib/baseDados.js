// Base de conhecimento no banco: recebe manuais, áudios, vídeos e notas, transforma em trechos pesquisáveis
// e faz a busca por significado. Também registra a memória dos atendimentos (mensagens, avaliações, casos).
const fs = require('fs');
const { antesDaApi } = require('./pausa');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const db = require('./db');
const { gerarVetores, paraPg } = require('./embeddings');

const TAM = 1200, SOBRA = 200;

// ---------------- extração de texto ----------------
async function extrairPdf(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true, isEvalSupported: false });
  const doc = await tarefa.promise;
  const paginas = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n);
    const c = await pg.getTextContent();
    const texto = c.items.map(i => (i.str || '') + (i.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').trim();
    paginas.push({ pagina: n, texto });
    pg.cleanup();
  }
  await tarefa.destroy();
  return paginas;
}

const rodar = (cmd, args) => new Promise((ok, erro) =>
  execFile(cmd, args, { maxBuffer: 1 << 24 }, (e, _o, se) => (e ? erro(new Error(se?.slice(-300) || e.message)) : ok())));

// Converte qualquer áudio/vídeo em MP3 mono leve e divide em partes de 20 min (limite da transcrição: 25 MB)
async function prepararAudio(buffer, nome) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-'));
  const entrada = path.join(dir, 'entrada' + (path.extname(nome) || '.bin'));
  fs.writeFileSync(entrada, buffer);
  await rodar('ffmpeg', ['-y', '-i', entrada, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k',
    '-f', 'segment', '-segment_time', '1200', '-reset_timestamps', '1', path.join(dir, 'parte%03d.mp3')]);
  const partes = fs.readdirSync(dir).filter(f => f.startsWith('parte')).sort().map(f => path.join(dir, f));
  return { dir, partes };
}

async function transcreverParte(arquivo) {
  if (require('./google').usar()) return require('./google').transcreverComTempo(fs.readFileSync(arquivo), 'audio/mpeg', 'VRV, VRF, Daikin, condensadora, evaporadora, compressor, R-410A, R-32, superaquecimento');
  const chave = process.env.OPENAI_API_KEY;
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(arquivo)], { type: 'audio/mpeg' }), 'parte.mp3');
  form.append('model', 'whisper-1');
  form.append('language', 'pt');
  form.append('response_format', 'verbose_json');
  form.append('prompt', 'Climatização e refrigeração HVAC-R: VRV, VRF, Daikin, condensadora, evaporadora, compressor, fluido R-410A, R-32, vácuo, superaquecimento, sub-resfriamento, código de erro.');
  await antesDaApi('openai');   // pausa antes da chamada da API
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { authorization: `Bearer ${chave}` }, body: form,
  });
  if (!r.ok) throw new Error(`Transcrição (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function transcreverMidia(buffer, nome) {
  const { dir, partes } = await prepararAudio(buffer, nome);
  try {
    const blocos = []; let duracao = 0;
    for (let i = 0; i < partes.length; i++) {
      const res = await transcreverParte(partes[i]);
      const desloc = i * 1200;
      // Agrupa os segmentos em blocos de ~1 minuto, guardando o segundo de início
      let atual = null;
      for (const s of res.segments || [{ start: 0, end: res.duration || 0, text: res.text }]) {
        if (!atual || s.start + desloc - atual.inicio_seg > 60) {
          if (atual) blocos.push(atual);
          atual = { inicio_seg: Math.floor(s.start + desloc), texto: '' };
        }
        atual.texto += (s.text || '').trim() + ' ';
      }
      if (atual) blocos.push(atual);
      duracao = desloc + Math.ceil(res.duration || 0);
    }
    return { blocos: blocos.filter(b => b.texto.trim().length > 15), duracao };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------- divisão em trechos ----------------
function picotar(texto, extra = {}) {
  const limpo = String(texto || '').replace(/\s+\n/g, '\n').trim();
  const out = [];
  for (let i = 0; i < limpo.length; i += TAM - SOBRA) {
    const t = limpo.slice(i, i + TAM).trim();
    if (t.length > 40) out.push({ ...extra, texto: t });
  }
  return out;
}

function cabecalhoDoc(d) {
  return [d.titulo, d.marca, d.modelo, d.equipamento, d.assunto].filter(Boolean).join(' | ');
}

async function gravarTrechos(doc, trechos, ordemBase = 0) {
  // O cabeçalho (título/marca/modelo) entra no vetor para melhorar a busca
  const vetores = await gerarVetores(trechos.map(t => `${cabecalhoDoc(doc)}\n${t.texto}`));
  const linhas = trechos.map((t, i) => ({
    documento_id: doc.id, ordem: ordemBase + i, pagina: t.pagina ?? null, inicio_seg: t.inicio_seg ?? null,
    texto: t.texto, embedding: paraPg(vetores[i]),
  }));
  for (let i = 0; i < linhas.length; i += 100) await db.inserir('trechos', linhas.slice(i, i + 100), { retornar: false });
}

// ---------------- reindexação: quando o modelo de vetores muda (ex.: OpenAI → Google), refaz os vetores dos manuais ----------------
const REIDX = { rodando: false, feitos: 0, total: 0, erro: '', modelo: '' };
let _lojaIA = null;
const lojaIA = () => _lojaIA || (_lojaIA = require('./perfis').criarLoja('ia-config', () => ({})));
async function reindexarSeMudou() {
  if (!db.ativo || REIDX.rodando) return REIDX;
  const { modeloAtual } = require('./embeddings');
  const loja = lojaIA();
  const atual = await modeloAtual(), cfg = await loja.ler();
  if (cfg.vetores === atual) return { ...REIDX, modelo: atual, emDia: true };
  Object.assign(REIDX, { rodando: true, feitos: 0, total: 0, erro: '', modelo: atual });
  try {
    const docs = await db.selecionar('documentos', 'select=*&limit=1000');
    const porId = new Map(docs.map(d => [d.id, d]));
    let desde = 0;
    for (;;) {
      const lote = await db.selecionar('trechos', `select=id,documento_id,texto&id=gt.${desde}&order=id.asc&limit=100`);
      if (!lote.length) break;
      const vet = await gerarVetores(lote.map(t => `${cabecalhoDoc(porId.get(t.documento_id) || {})}\n${t.texto}`));
      for (let i = 0; i < lote.length; i++) await db.atualizar('trechos', `id=eq.${lote[i].id}`, { embedding: paraPg(vet[i]) });
      REIDX.feitos += lote.length; desde = lote[lote.length - 1].id;
      console.log(`[S.A.T] reindexando manuais (${atual}): ${REIDX.feitos} trechos`);
    }
    await loja.alterar(d => { d.vetores = atual; d.em = new Date().toISOString(); });
  } catch (e) {
    REIDX.erro = e.message; console.error('[S.A.T] reindexação falhou (tenta de novo em 10 min):', e.message);
    setTimeout(() => reindexarSeMudou().catch(() => {}), 10 * 60e3);
  }
  finally { REIDX.rodando = false; }
  return REIDX;
}

// ---------------- cadastro de conteúdo ----------------
async function cadastrar(meta, { buffer, nomeArquivo, tipoArquivo, obter } = {}, usuario) {
  const tipo = meta.tipo;
  const [doc] = await db.inserir('documentos', [{
    tipo, titulo: meta.titulo, marca: meta.marca || null, modelo: meta.modelo || null,
    equipamento: meta.equipamento || null, assunto: meta.assunto || null,
    origem: meta.link || nomeArquivo || null, status: 'processando', criado_por: usuario,
  }]);
  // áudio e vídeo: só o texto vai para o banco (o arquivo original não é guardado, para não gastar o armazenamento)
  if (buffer && !['audio', 'video'].includes(tipo)) {
    const caminho = `${tipo}/${doc.id}${path.extname(nomeArquivo || '') || ''}`;
    await db.enviarArquivo(caminho, buffer, tipoArquivo);
    await db.atualizar('documentos', `id=eq.${doc.id}`, { arquivo: caminho });
  }
  // Processa em segundo plano (pode levar alguns minutos em arquivos grandes)
  (async () => {
    // Link de nuvem: baixa em segundo plano (não guarda cópia; o link original fica como "Abrir")
    if (obter) { const arq = await obter(); buffer = arq.buffer; nomeArquivo = arq.nome; }
    await processar(doc, meta, buffer, nomeArquivo);
  })().catch(async e => {
    console.error('[CTA] erro ao processar', doc.titulo, e.message);
    await db.atualizar('documentos', `id=eq.${doc.id}`, { status: 'erro', erro: e.message.slice(0, 500) }).catch(() => {});
  });
  return doc;
}

async function processar(doc, meta, buffer, nomeArquivo) {
  let trechos = [], extra = {};
  const ext = path.extname(nomeArquivo || '').toLowerCase();
  if (buffer && ext === '.pdf') {
    const paginas = await extrairPdf(buffer);
    const semTexto = paginas.filter(p => p.texto.length < 30).length;
    paginas.forEach(p => trechos.push(...picotar(p.texto, { pagina: p.pagina })));
    extra.paginas = paginas.length;
    if (!trechos.length) throw new Error('O PDF não tem texto selecionável (parece escaneado). Envie uma versão com texto ou use OCR.');
    if (semTexto > paginas.length * 0.3) extra.erro = `${semTexto} de ${paginas.length} páginas sem texto (escaneadas) não foram lidas.`;
  } else if (buffer && /\.(txt|md)$/.test(ext)) {
    trechos = picotar(buffer.toString('utf8'));
  } else if (buffer) {
    const { blocos, duracao } = await transcreverMidia(buffer, nomeArquivo);
    blocos.forEach(b => trechos.push(...picotar(b.texto, { inicio_seg: b.inicio_seg })));
    extra.duracao_seg = duracao;
  }
  if (meta.texto) trechos.push(...picotar(meta.texto));   // nota escrita ou transcrição colada (ex.: vídeo do YouTube)
  if (!trechos.length) throw new Error('Nenhum texto encontrado para cadastrar.');
  await gravarTrechos(doc, trechos);
  await db.atualizar('documentos', `id=eq.${doc.id}`, { status: 'pronto', ...extra });
  console.log(`[CTA] conteúdo pronto: "${doc.titulo}" (${trechos.length} trechos)`);
  if (doc.tipo === 'video') require('./conhecimento').carregar().catch(() => {});   // aparece na aba Vídeos
}

// ---------------- busca ----------------
async function buscar(consulta, limite = 6) {
  if (!db.ativo) return [];
  try {
    // a pergunta usa o mesmo modelo com que os manuais foram indexados (até a reindexação terminar)
    let prov = '';
    try { const cfg = await lojaIA().ler(); prov = String(cfg.vetores || 'openai').split(':')[0]; } catch {}
    if (prov === 'openai' && !process.env.OPENAI_API_KEY) prov = '';
    const [vetor] = await gerarVetores([consulta], 'RETRIEVAL_QUERY', prov);
    const linhas = await db.rpc('buscar_trechos', { consulta_embedding: paraPg(vetor), consulta_texto: consulta.slice(0, 300), limite });
    return (linhas || []).filter(l => l.pontuacao > 0.3).map(l => ({
      fonte: l.titulo, tipo: l.tipo, pagina: l.pagina, inicio_seg: l.inicio_seg, origem: l.origem,
      marca: l.marca, modelo: l.modelo, texto: l.texto, documento_id: l.documento_id, pontuacao: l.pontuacao,
    }));
  } catch (e) {
    console.error('[CTA] busca no banco falhou:', e.message);
    return [];
  }
}

// ---------------- memória dos atendimentos ----------------
async function registrarMensagens(linhas) {
  if (!db.ativo) return [];
  try { return await db.inserir('mensagens', linhas); }
  catch (e) { console.error('[CTA] não registrou mensagens:', e.message); return []; }
}

async function registrarLacuna(usuario, pergunta) {
  if (!db.ativo) return;
  await db.inserir('lacunas', [{ usuario, pergunta: pergunta.slice(0, 1000) }], { retornar: false }).catch(() => {});
}

async function aprovarCaso(caso, moderador) {
  const titulo = `Caso real: ${[caso.marca, caso.modelo, caso.equipamento].filter(Boolean).join(' ') || 'equipamento'} — ${caso.problema.slice(0, 80)}`;
  const texto = `PROBLEMA: ${caso.problema}\nCAUSA: ${caso.causa || 'não informada'}\nSOLUÇÃO: ${caso.solucao}\n(Caso resolvido em campo por ${caso.usuario}, aprovado por ${moderador}.)`;
  const [doc] = await db.inserir('documentos', [{
    tipo: 'caso', titulo, marca: caso.marca, modelo: caso.modelo, equipamento: caso.equipamento,
    assunto: 'caso resolvido', status: 'processando', criado_por: caso.usuario,
  }]);
  await gravarTrechos(doc, picotar(texto));
  await db.atualizar('documentos', `id=eq.${doc.id}`, { status: 'pronto' });
  await db.atualizar('casos', `id=eq.${caso.id}`, { status: 'aprovado', revisado_por: moderador, revisado_em: new Date().toISOString(), documento_id: doc.id });
}

// ---------------- transcrições de campo (CTA CyberBot) ----------------
// Ficam na base de conhecimento como "caso" (o bot pesquisa nelas) e são sincronizadas para todos os usuários.
// O texto é gravado em pedaços SEM sobreposição, para poder ser remontado inteiro na sincronização.
async function salvarTranscricao({ usuario, titulo, texto }) {
  const corpo = String(texto || '').trim().slice(0, 200_000);
  if (corpo.length < 5) throw new Error('A transcrição está vazia.');
  const [doc] = await db.inserir('documentos', [{
    tipo: 'caso', titulo: String(titulo || 'Transcrição de campo').slice(0, 200), assunto: 'transcrição de campo',
    origem: 'transcricao', status: 'processando', criado_por: usuario,
  }]);
  const pedacos = [];
  for (let i = 0; i < corpo.length; i += 1500) pedacos.push({ texto: corpo.slice(i, i + 1500) });
  await gravarTrechos(doc, pedacos);
  await db.atualizar('documentos', `id=eq.${doc.id}`, { status: 'pronto' });
  return { id: doc.id, criado_em: doc.criado_em };
}

async function listarTranscricoes(desde) {
  const filtro = desde ? `&criado_em=gt.${db.q(desde)}` : '';
  const docs = await db.selecionar('documentos', `select=id,titulo,criado_por,criado_em&origem=eq.transcricao&status=eq.pronto${filtro}&order=criado_em.asc&limit=300`);
  if (!docs.length) return [];
  const ids = docs.map(d => d.id).join(',');
  const trechos = await db.selecionar('trechos', `select=documento_id,ordem,texto&documento_id=in.(${ids})&order=documento_id,ordem.asc&limit=20000`);
  const porDoc = {};
  for (const t of trechos) (porDoc[t.documento_id] ||= []).push(t);
  return docs.map(d => ({ id: d.id, titulo: d.titulo, usuario: d.criado_por, criado_em: d.criado_em,
    texto: (porDoc[d.id] || []).sort((a, b) => a.ordem - b.ordem).map(t => t.texto).join('') }));
}

// ---------------- vídeo/áudio em buffer (enviado em partes pelo aparelho) ----------------
// O aparelho tira o áudio do vídeo e manda partes curtas (WAV 16 kHz mono). Nada é guardado: cada parte é
// transcrita, vira blocos de texto com o segundo de início e vai para a tabela "trechos" do Supabase.
const DICA = 'VRV, VRF, Daikin, condensadora, evaporadora, compressor, R-410A, R-32, superaquecimento, sub-resfriamento, vácuo';
async function midiaIniciar(meta, usuario) {
  const [doc] = await db.inserir('documentos', [{
    tipo: meta.tipo === 'audio' ? 'audio' : 'video', titulo: meta.titulo, marca: meta.marca || null, modelo: meta.modelo || null,
    equipamento: meta.equipamento || null, assunto: meta.assunto || null, origem: meta.link || meta.arquivo || null,
    status: 'processando', criado_por: usuario,
  }]);
  return doc;
}
async function midiaParte(id, indice, inicioSeg, audio, tipo = 'audio/wav') {
  const [doc] = await db.selecionar('documentos', `select=id,titulo,marca,modelo,equipamento,assunto,tipo&id=eq.${db.q(id)}`);
  if (!doc) throw new Error('Conteúdo não encontrado.');
  let res;
  if (require('./google').usar()) res = await require('./google').transcreverComTempo(audio, tipo, DICA);
  else {
    const arq = path.join(os.tmpdir(), `cta-parte-${Date.now()}.wav`); fs.writeFileSync(arq, audio);
    try { res = await transcreverParte(arq); } finally { fs.rmSync(arq, { force: true }); }
  }
  const blocos = []; let atual = null;
  for (const s of res.segments || [{ start: 0, text: res.text }]) {
    const ini = Math.floor(Number(s.start) || 0) + inicioSeg;
    if (!atual || ini - atual.inicio_seg > 60) { if (atual) blocos.push(atual); atual = { inicio_seg: ini, texto: '' }; }
    atual.texto += String(s.text || '').trim() + ' ';
  }
  if (atual) blocos.push(atual);
  const trechos = [];
  blocos.filter(b => b.texto.trim().length > 15).forEach(b => trechos.push(...picotar(b.texto, { inicio_seg: b.inicio_seg })));
  if (trechos.length) await gravarTrechos(doc, trechos, indice * 1000);
  return { trechos: trechos.length };
}
async function midiaConcluir(id, { duracao, erro } = {}) {
  const tem = (await db.selecionar('trechos', `select=id&documento_id=eq.${db.q(id)}&limit=1`).catch(() => [])).length > 0;
  await db.atualizar('documentos', `id=eq.${db.q(id)}`, { status: tem ? 'pronto' : 'erro', duracao_seg: Math.round(Number(duracao) || 0) || null,
    erro: erro ? String(erro).slice(0, 500) : tem ? null : 'Nenhuma fala encontrada no áudio.' });
  const [doc] = await db.selecionar('documentos', `select=tipo,titulo&id=eq.${db.q(id)}`);
  if (doc?.tipo === 'video') require('./conhecimento').carregar().catch(() => {});
  console.log(`[CTA] mídia em partes ${tem ? 'pronta' : 'sem texto'}: "${doc?.titulo}"${erro ? ' (' + erro + ')' : ''}`);
  return { ok: true, pronto: tem };
}

module.exports = { midiaIniciar, midiaParte, midiaConcluir, reindexarSeMudou, REIDX, ativo: () => db.ativo, gravarTrechos, cadastrar, buscar, registrarMensagens, registrarLacuna, aprovarCaso, extrairPdf, picotar, salvarTranscricao, listarTranscricoes };
