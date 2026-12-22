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
  // corta perto do fim de um parágrafo ou de uma frase (não no meio da palavra), com sobreposição
  for (let i = 0; i < limpo.length;) {
    let fim = Math.min(limpo.length, i + TAM);
    if (fim < limpo.length) {
      const janela = limpo.slice(i + TAM * 0.6, fim);
      const corte = Math.max(janela.lastIndexOf('\n'), janela.lastIndexOf('. '), janela.lastIndexOf('; '));
      if (corte > 0) fim = i + Math.floor(TAM * 0.6) + corte + 1;
    }
    const t = limpo.slice(i, fim).trim();
    if (t.length > 40) out.push({ ...extra, texto: t });
    if (fim >= limpo.length) break;
    let prox = fim - SOBRA; const esp = limpo.indexOf(' ', prox); if (esp > 0 && esp < fim) prox = esp + 1;
    i = Math.max(prox, i + 1);
  }
  return out;
}
// texto convertido de PDF com marcas "[[PAGINA n]]": cada trecho guarda a página (o bot cita "pág. n")
function picotarComPaginas(texto, extra = {}) {
  const s = String(texto || '');
  if (!/\[\[PAGINA \d+\]\]/.test(s)) return picotar(s, extra);
  const out = [];
  for (const parte of s.split(/\[\[PAGINA (?=\d+\]\])/)) {
    const m = /^(\d+)\]\]\s*([\s\S]*)$/.exec(parte);
    if (m) out.push(...picotar(m[2], { ...extra, pagina: Number(m[1]) })); else if (parte.trim()) out.push(...picotar(parte, extra));
  }
  return out;
}

function cabecalhoDoc(d) {
  return [d.titulo, d.marca, d.modelo, d.equipamento, d.assunto].filter(Boolean).join(' | ');
}

const ANDAMENTO = new Map();   // documento → { feitos, total } (mostrado na lista da Base enquanto lê)
let SEM_VETOR_ATE = 0;         // cota de vetores do Google esgotada: grava só o texto até essa hora
async function gravarTrechos(doc, trechos, ordemBase = 0) {
  // em lotes: o que já foi gravado fica salvo (se o servidor reiniciar, continua de onde parou)
  const LOTE = 40;
  for (let i = 0; i < trechos.length; i += LOTE) {
    const parte = trechos.slice(i, i + LOTE);
    let vetores = null;
    if (Date.now() > SEM_VETOR_ATE) {
      // O cabeçalho (título/marca/modelo) entra no vetor para melhorar a busca
      try { vetores = await gerarVetores(parte.map(t => `${cabecalhoDoc(doc)}\n${t.texto}`)); }
      catch (e) {
        if (!e.limite && !/429|cota|quota|limit/i.test(e.message)) throw e;
        // cota do Google acabou: o texto entra assim mesmo (a busca por palavras já encontra) e os vetores vêm depois
        SEM_VETOR_ATE = Date.now() + (e.diaria ? 60 : 10) * 60000;
        console.warn(`[CTA] sem vetores por ${e.diaria ? 60 : 10} min (cota do Google); gravando só o texto de "${doc.titulo}"`);
      }
    }
    const linhas = parte.map((t, j) => ({
      documento_id: doc.id, ordem: ordemBase + i + j, pagina: t.pagina ?? null, inicio_seg: t.inicio_seg ?? null,
      texto: t.texto, embedding: vetores && vetores[j] ? paraPg(vetores[j]) : null,
    }));
    await db.inserir('trechos', linhas, { retornar: false });
    ANDAMENTO.set(doc.id, { feitos: ordemBase + i + parte.length, total: ordemBase + trechos.length });
  }
}

// ---------------- vetores que ficaram para depois (cota do Google): completa aos poucos, em segundo plano ----------------
const COMPLETAR = { rodando: false, feitos: 0 };
async function completarVetores() {
  if (!db.ativo || COMPLETAR.rodando || Date.now() < SEM_VETOR_ATE) return;
  COMPLETAR.rodando = true;
  try {
    const docs = new Map();
    for (let rodada = 0; rodada < 50; rodada++) {
      const lote = await db.selecionar('trechos', 'select=id,documento_id,texto&embedding=is.null&order=id.asc&limit=40');
      if (!lote.length) break;
      const faltam = [...new Set(lote.map(t => t.documento_id))].filter(id => !docs.has(id));
      if (faltam.length) for (const d of await db.selecionar('documentos', `select=*&id=in.(${faltam.join(',')})`)) docs.set(d.id, d);
      let vet;
      try { vet = await gerarVetores(lote.map(t => `${cabecalhoDoc(docs.get(t.documento_id) || {})}\n${t.texto}`)); }
      catch (e) { if (e.limite || /429/.test(e.message)) SEM_VETOR_ATE = Date.now() + (e.diaria ? 60 : 10) * 60000; break; }
      for (let i = 0; i < lote.length; i++) await db.atualizar('trechos', `id=eq.${lote[i].id}`, { embedding: paraPg(vet[i]) });
      COMPLETAR.feitos += lote.length;
    }
    if (COMPLETAR.feitos) console.log(`[CTA] vetores completados: ${COMPLETAR.feitos} trechos`);
  } catch (e) { console.error('[CTA] completar vetores:', e.message); }
  finally { COMPLETAR.rodando = false; }
}

// ---------------- fila: um conteúdo por vez (vários arquivos de uma vez não estouram a cota do Google) ----------------
let FILA = Promise.resolve(), NA_FILA = 0;
function enfileirar(fn) {
  NA_FILA++;
  const p = FILA.then(fn).finally(() => { NA_FILA--; });
  FILA = p.catch(() => {});
  return p;
}
// conteúdos que estavam sendo lidos quando o servidor reiniciou: continua de onde parou
const INICIO = Date.now();   // só retoma o que já estava pendente antes deste servidor ligar
async function retomarPendentes() {
  if (!db.ativo) return;
  try {
    const docs = (await db.selecionar('documentos', "select=*&status=eq.processando&tipo=in.(manual,nota)&order=criado_em.asc&limit=200"))
      .filter(d => new Date(d.criado_em).getTime() < INICIO - 5000);
    for (const d of docs) {
      if (!d.arquivo) {
        if (Date.now() - new Date(d.criado_em).getTime() > 3600e3) await db.atualizar('documentos', `id=eq.${d.id}`, { status: 'erro', erro: 'A leitura foi interrompida. Envie de novo.' });
        continue;
      }
      enfileirar(async () => {
        const [agora] = await db.selecionar('documentos', `select=status&id=eq.${d.id}`);
        if (!agora || agora.status !== 'processando') return;   // já terminou ou foi apagado
        const [ult] = await db.selecionar('trechos', `select=ordem&documento_id=eq.${d.id}&order=ordem.desc&limit=1`);
        const feitos = ult ? ult.ordem + 1 : 0;
        const buffer = await db.baixarArquivo(d.arquivo);
        console.log(`[CTA] retomando a leitura de "${d.titulo}" a partir do trecho ${feitos}`);
        await processar(d, d, buffer, d.arquivo, feitos);
      }).catch(async e => {
        console.error('[CTA] erro ao retomar', d.titulo, e.message);
        await db.atualizar('documentos', `id=eq.${d.id}`, { status: 'erro', erro: e.message.slice(0, 500) }).catch(() => {});
      });
    }
    if (docs.length) console.log(`[CTA] ${docs.length} conteúdo(s) para continuar lendo`);
  } catch (e) { console.error('[CTA] retomar leituras:', e.message); }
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
  // Processa em segundo plano, na fila (um por vez; arquivos grandes podem levar alguns minutos)
  enfileirar(async () => {
    // Link de nuvem: baixa em segundo plano (não guarda cópia; o link original fica como "Abrir")
    if (obter) { const arq = await obter(); buffer = arq.buffer; nomeArquivo = arq.nome; }
    await processar(doc, meta, buffer, nomeArquivo);
  }).catch(async e => {
    console.error('[CTA] erro ao processar', doc.titulo, e.message);
    await db.atualizar('documentos', `id=eq.${doc.id}`, { status: 'erro', erro: e.message.slice(0, 500) }).catch(() => {});
  });
  return doc;
}

async function processar(doc, meta, buffer, nomeArquivo, jaFeitos = 0) {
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
    trechos = picotarComPaginas(buffer.toString('utf8'));
    const pags = buffer.toString('utf8').match(/\[\[PAGINA \d+\]\]/g); if (pags) extra.paginas = pags.length;
  } else if (buffer) {
    const { blocos, duracao } = await transcreverMidia(buffer, nomeArquivo);
    blocos.forEach(b => trechos.push(...picotar(b.texto, { inicio_seg: b.inicio_seg })));
    extra.duracao_seg = duracao;
  }
  if (meta.texto) trechos.push(...picotarComPaginas(meta.texto));   // nota escrita ou transcrição colada (ex.: vídeo do YouTube)
  if (!trechos.length) throw new Error('Nenhum texto encontrado para cadastrar.');
  ANDAMENTO.set(doc.id, { feitos: jaFeitos, total: trechos.length });
  try { if (jaFeitos < trechos.length) await gravarTrechos(doc, trechos.slice(jaFeitos), jaFeitos); }
  finally { ANDAMENTO.delete(doc.id); }
  if (Date.now() < SEM_VETOR_ATE) setTimeout(() => completarVetores().catch(() => {}), SEM_VETOR_ATE - Date.now() + 5000);
  await db.atualizar('documentos', `id=eq.${doc.id}`, { status: 'pronto', ...extra });
  console.log(`[CTA] conteúdo pronto: "${doc.titulo}" (${trechos.length} trechos)`);
  if (doc.tipo === 'video') require('./conhecimento').carregar().catch(() => {});   // aparece na aba Vídeos
}

// ---------------- busca ----------------
// Híbrida: significado (vetor) + palavras-chave. As palavras pesam de verdade (código de erro, modelo, "VRV III",
// "fusível", "IPM"), e a busca por palavras funciona sozinha se o Google recusar o vetor (cota): o bot nunca fica sem base.
const PARADAS = new Set(('a o e é as os um uma uns umas de do da dos das no na nos nas em por para pra pro com sem que se ' +
  'como qual quais quando onde porque por que pq isso isto esse essa este esta aquele aquela ele ela eles elas eu voce você ' +
  'me te nos lhe meu minha seu sua ao aos à às ou mas mais menos muito pouco já não nao sim tem ter está esta tá ta estão ' +
  'estao ser foi era vai vou fazer faz fica ficar dar dá deu pode posso preciso quero gostaria sobre entre até ate também ' +
  'tambem então entao aí ai la lá aqui ali bem bom boa tipo coisa algo alguém alguem todo toda todos todas cada outro outra ' +
  'oi olá ola bot ona on cta favor obrigado obrigada dia tarde noite tudo').split(/\s+/));
const semAc = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function termosDe(consulta) {
  const vistos = new Set(), out = [];
  for (const bruto of String(consulta || '').toLowerCase().match(/[\p{L}\p{N}]+(?:[.,/-][\p{L}\p{N}]+)*/gu) || []) {
    for (const t of bruto.split(/[.,/-]/)) {
      if (t.length < 2) continue;
      if (PARADAS.has(t) || vistos.has(semAc(t))) continue;
      vistos.add(semAc(t)); out.push(t);
    }
  }
  return out.slice(0, 14);
}
// peso: código/modelo (tem número ou letra+número) e siglas valem mais que palavra comum
const pesoTermo = t => /\d/.test(t) ? 2.5 : t.length <= 4 ? 1.5 : 1;
async function buscarPalavras(termos, limite) {
  const ok = termos.filter(t => /^[\p{L}\p{N}]+$/u.test(t));
  if (!ok.length) return [];
  // o banco não ordena por relevância nessa consulta: primeiro pede trechos com TODAS as palavras juntas e vai soltando
  // as menos importantes (palavra comum sai antes de código/modelo); por último, qualquer uma delas
  const consultar = (expr, n) => db.selecionar('trechos',
    `select=id,documento_id,pagina,inicio_seg,texto,documentos!inner(titulo,tipo,marca,modelo,origem,status)&documentos.status=eq.pronto&busca=fts(portuguese).${encodeURIComponent(expr)}&limit=${n}`).catch(() => []);
  // códigos/siglas (ex.: "NBR", "5410", "VRV") muitas vezes estão só no título do documento: as palavras do assunto
  // ("queda", "tensão", "circuitos") é que precisam estar juntas no texto. Pede: todas; só as palavras; e as palavras
  // tirando uma de cada vez. Por último, qualquer uma delas.
  const palavras = ok.filter(t => !/\d/.test(t) && t.length > 3);
  const conjuntos = [ok, palavras, ...(palavras.length > 2 ? palavras.map((_, i) => palavras.filter((__, j) => j !== i)) : [])]
    .filter(c => c.length >= 2).map(c => c.join(' & '));
  const pedidos = [...new Set(conjuntos)].slice(0, 9).map(e => consultar(e, 25));
  pedidos.push(consultar(ok.join(' | '), limite));
  const vistos = new Map();
  for (const lista of await Promise.all(pedidos)) for (const l of lista || []) if (!vistos.has(l.id)) vistos.set(l.id, l);
  const linhas = [...vistos.values()];
  const total = ok.reduce((s, t) => s + pesoTermo(t), 0);
  return linhas.map(l => {
    const d = l.documentos || {}, alvo = semAc(`${d.titulo} ${d.marca || ''} ${d.modelo || ''} ${l.texto}`);
    let pegou = 0, n = 0;
    for (const t of ok) if (new RegExp(`${/\d/.test(t) ? '' : '(^|[^a-z0-9])'}${semAc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(alvo)) { pegou += pesoTermo(t); n++; }
    return { id: l.id, documento_id: l.documento_id, pagina: l.pagina, inicio_seg: l.inicio_seg, texto: l.texto,
      titulo: d.titulo, tipo: d.tipo, marca: d.marca, modelo: d.modelo, origem: d.origem, cobertura: pegou / total, n };
  });
}
async function buscar(consulta, limite = 6) {
  if (!db.ativo) return [];
  const termos = termosDe(consulta), juntos = new Map();
  // 1) por significado (vetor)
  try {
    // a pergunta usa o mesmo modelo com que os manuais foram indexados (até a reindexação terminar)
    let prov = '';
    try { const cfg = await lojaIA().ler(); prov = String(cfg.vetores || 'openai').split(':')[0]; } catch {}
    if (prov === 'openai' && !process.env.OPENAI_API_KEY) prov = '';
    const [vetor] = await gerarVetores([consulta], 'RETRIEVAL_QUERY', prov);
    const linhas = await db.rpc('buscar_trechos', { consulta_embedding: paraPg(vetor), consulta_texto: termos.join(' or ').slice(0, 300), limite: limite * 2 });
    for (const l of linhas || []) if (l.pontuacao > 0.3) juntos.set(l.trecho_id, { ...l, id: l.trecho_id, nota: l.pontuacao });
  } catch (e) { console.error('[CTA] busca por significado indisponível (seguindo só por palavras):', e.message); }
  // 2) por palavras-chave (sempre)
  try {
    const n = termos.length, minimo = n <= 2 ? 1 : 2;
    for (const l of await buscarPalavras(termos, 80)) {
      if (l.cobertura < 0.5 && (l.n < minimo || l.cobertura < 0.35)) continue;   // pouco a ver com a pergunta: fica de fora
      const nota = 0.3 + 0.6 * l.cobertura, ja = juntos.get(l.id);
      if (ja) ja.nota = Math.max(ja.nota, nota) + 0.15 * Math.min(ja.nota, nota);
      else juntos.set(l.id, { ...l, trecho_id: l.id, nota });
    }
  } catch (e) { console.error('[CTA] busca por palavras falhou:', e.message); }
  // no máximo 3 trechos do mesmo documento e página vizinha, para variar as fontes
  const porDoc = new Map(), saida = [];
  for (const l of [...juntos.values()].sort((a, b) => b.nota - a.nota)) {
    const k = l.documento_id, c = porDoc.get(k) || 0; if (c >= 3) continue; porDoc.set(k, c + 1);
    saida.push({ fonte: l.titulo, tipo: l.tipo, pagina: l.pagina, inicio_seg: l.inicio_seg, origem: l.origem,
      marca: l.marca, modelo: l.modelo, texto: l.texto, documento_id: l.documento_id, pontuacao: Math.round(l.nota * 1000) / 1000 });
    if (saida.length >= limite) break;
  }
  return saida;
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

// Correção do moderador para uma resposta que o técnico marcou com 👎: entra na base como nota aprovada e o bot passa a usá-la
async function gravarCorrecao({ pergunta, correcao, fonte, moderador }) {
  const p = String(pergunta || '').trim().slice(0, 500), c = String(correcao || '').trim().slice(0, 6000);
  if (p.length < 3 || c.length < 10) throw new Error('Informe a pergunta e a correção (mínimo de 10 letras).');
  const texto = `PERGUNTA: ${p}\nRESPOSTA CORRETA: ${c}${fonte ? `\nFONTE: ${String(fonte).slice(0, 300)}` : '\nFONTE: correção do moderador (a confirmar com o manual do fabricante)'}\n(Correção revisada por ${moderador}.)`;
  const [doc] = await db.inserir('documentos', [{ tipo: 'caso', titulo: `Correção: ${p.slice(0, 90)}`, assunto: 'correção do moderador', origem: 'correcao', status: 'processando', criado_por: moderador }]);
  await gravarTrechos(doc, picotar(texto));
  await db.atualizar('documentos', `id=eq.${doc.id}`, { status: 'pronto' });
  return doc.id;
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

module.exports = { liberarVetores: () => { SEM_VETOR_ATE = 0; }, termosDe, enfileirar, retomarPendentes, completarVetores, ANDAMENTO, fila: () => NA_FILA, midiaIniciar, midiaParte, midiaConcluir, reindexarSeMudou, REIDX, ativo: () => db.ativo, gravarTrechos, cadastrar, buscar, registrarMensagens, registrarLacuna, aprovarCaso, gravarCorrecao, extrairPdf, picotar, salvarTranscricao, listarTranscricoes };
