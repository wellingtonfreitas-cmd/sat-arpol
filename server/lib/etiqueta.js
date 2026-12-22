// Foto da etiqueta no CyberBot: lê a etiqueta (visão da IA), cruza com os ativos dos contratos de PMOC, os manuais/casos da base e as
// ocorrências do ARInspec, e devolve a ficha do equipamento. Permissões conferidas aqui: quem não vê o contrato não vê cliente,
// local nem histórico. Dado lido da etiqueta só entra no cadastro depois de confirmação, e conflito nunca é sobrescrito sozinho.
const perfis = require('./perfis');
const fotos = require('./fotos');
const auth = require('./auth');
const pmoc = require('./pmoc');

const loja = perfis.criarLoja('etiquetas', () => ({ registros: [], seq: 0, metricas: { recebidas: 0, ilegiveis: 0, identificadas: 0, varios: 0, naoEncontradas: 0, confirmadas: 0, cadastros: 0, correcoes: 0 } }));
const erro = (m, s = 400) => Object.assign(new Error(m), { status: s });
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const txt = (v, n = 100) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n); return /^(n[aã]o lido.*|null|n\/a)$/i.test(t) ? '' : t; };
const CAMPOS = ['marca', 'modelo', 'serie', 'capacidade', 'refrigerante', 'carga', 'tensao_frequencia', 'corrente_potencia', 'fabricacao'];

const PROMPT_LEITURA = `Você lê etiquetas (placas de identificação) de equipamentos de climatização e refrigeração. Leia SOMENTE o que está legível na foto.
Responda apenas com JSON, sem texto fora dele, neste formato:
{"legivel": true|false, "confianca": "alta"|"media"|"baixa", "varios_equipamentos": true|false, "faltou": "o que não deu para ler e por quê (ou vazio)",
 "campos": {"marca": null, "modelo": null, "serie": null, "capacidade": null, "refrigerante": null, "carga": null, "tensao_frequencia": null, "corrente_potencia": null, "fabricacao": null}, "codigos": []}
Regras: campo que não dá para ler = null (nunca invente nem complete de memória); "codigos" = tags ou códigos extras visíveis; "legivel" = false se não for uma etiqueta ou não der para ler marca/modelo/série; copie modelo e série exatamente como impressos.`;

// Chama a IA com a imagem (Google primeiro; Anthropic como reserva)
async function lerImagem(imagem) {
  const google = require('./google');
  const bloco = { type: 'image', source: { type: 'base64', media_type: imagem.tipo, data: imagem.dados } };
  const msg = [{ role: 'user', content: [bloco, { type: 'text', text: 'Leia a etiqueta desta foto e responda no formato JSON pedido.' }] }];
  let bruto;
  if (google.usar()) bruto = (await google.conversar({ sistema: PROMPT_LEITURA, mensagens: msg, maxTokens: 900, json: true })).texto;
  else if (process.env.ANTHROPIC_API_KEY) {
    const r = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 900, system: PROMPT_LEITURA, messages: msg }) });
    if (!r.ok) throw new Error('A IA não conseguiu ler a foto agora. Tente de novo em instantes.');
    bruto = ((await r.json()).content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  } else throw new Error('A IA não está configurada no servidor.');
  return interpretar(bruto);
}
function interpretar(bruto) {
  let j; try { j = JSON.parse(String(bruto).replace(/^```(?:json)?|```$/gim, '').trim()); } catch { return { legivel: false, confianca: 'baixa', varios: false, faltou: 'A leitura não veio num formato válido.', campos: {}, codigos: [] }; }
  const campos = {}; for (const k of CAMPOS) campos[k] = txt((j.campos || {})[k], k === 'serie' || k === 'modelo' ? 60 : 80);
  const lidos = CAMPOS.filter(k => campos[k]).length;
  campos.eletrica = [campos.tensao_frequencia, campos.corrente_potencia].filter(Boolean).join(' · ');
  return { legivel: j.legivel !== false && lidos >= 2 && !!(campos.modelo || campos.serie), confianca: ['alta', 'media', 'baixa'].includes(j.confianca) ? j.confianca : 'baixa',
    varios: !!j.varios_equipamentos, faltou: txt(j.faltou, 300), campos, codigos: (Array.isArray(j.codigos) ? j.codigos : []).map(c => txt(c, 60)).filter(Boolean).slice(0, 10) };
}

const temAcessoContratos = u => !!u && (auth.podeAbaHub(u, 'contratos') || auth.podeAbrir(u, 'pmoc'));

// Pontua cada ativo: série igual (forte), tag igual a um código lido (forte) ou modelo igual (candidato)
function pontuar(lido, ativo) {
  const c = lido.campos, serie = norm(c.serie), modelo = norm(c.modelo), tags = lido.codigos.map(norm).filter(x => x.length >= 3);
  if (serie.length >= 5 && norm(ativo.serie) === serie) return { nivel: 'forte', por: 'número de série' };
  if (ativo.tag && tags.includes(norm(ativo.tag))) return { nivel: 'forte', por: 'tag' };
  if (modelo.length >= 4 && norm(ativo.modelo) && (norm(ativo.modelo) === modelo || norm(ativo.modelo).includes(modelo) || modelo.includes(norm(ativo.modelo)) && norm(ativo.modelo).length >= 5)) return { nivel: 'modelo', por: 'modelo' };
  return null;
}
const fichaAtivo = (c, a, lido, situacao, por) => ({ clienteId: c.id, cliente: c.nome, ativoId: a.id, unidade: a.unidade, local: a.local, tag: a.tag, tipo: a.tipo, marca: a.marca, modelo: a.modelo, serie: a.serie,
  capacidade: a.capacidade, refrigerante: a.refrigerante || '', eletrica: a.eletrica || '', pmoc: situacao, encontradoPor: por,
  completar: ['marca', 'modelo', 'serie', 'capacidade', 'refrigerante', 'eletrica'].filter(f => !a[f] && lido.campos[f]),
  conflitos: ['marca', 'modelo', 'serie', 'capacidade', 'refrigerante', 'eletrica'].filter(f => a[f] && lido.campos[f] && norm(a[f]) !== norm(lido.campos[f])) });

async function cruzar(u, lido) {
  const out = { candidatos: [], manuais: [], experiencias: [], historico: [], semAcesso: false };
  if (temAcessoContratos(u)) {
    const achados = [];
    for (const c of await pmoc.listarClientes()) for (const a of c.ativos) { const p = pontuar(lido, a); if (p) achados.push({ c, a, p }); }
    const fortes = achados.filter(x => x.p.nivel === 'forte');
    for (const x of (fortes.length ? fortes : achados).slice(0, 12)) out.candidatos.push(fichaAtivo(x.c, x.a, lido, await pmoc.situacaoCliente(x.c.id), x.p.por));
    out.forte = fortes.length === 1 && out.candidatos.length === 1;
  } else out.semAcesso = true;
  // base de conhecimento: manuais e normas do modelo/tipo; casos de campo aprovados (experiências)
  try {
    const m = await require('./kbHvac').modeloDaBase(lido.campos.marca, lido.campos.modelo).catch(() => null);
    if (m) out.modeloBase = { marca: m.marca, modelo: m.modelo, tipo: m.tipo, prioridade: m.prioridade, quantidade: out.semAcesso ? null : m.quantidade };
    const baseDados = require('./baseDados'), q = [lido.campos.marca, lido.campos.modelo].filter(Boolean).join(' ');
    if (q) {
      const t = await baseDados.buscar(q, 8), vistos = new Set();
      for (const x of t) { const k = x.fonte + '|' + x.pagina; if (vistos.has(k)) continue; vistos.add(k);
        (x.tipo === 'caso' ? out.experiencias : out.manuais).push({ fonte: x.fonte, tipo: x.tipo, pagina: x.pagina || null, trecho: String(x.texto || '').slice(0, 220) }); }
      out.manuais = out.manuais.slice(0, 4); out.experiencias = out.experiencias.slice(0, 3);
    }
    const tipo = out.candidatos[0] && out.candidatos[0].tipo;
    if (tipo) { const p = await baseDados.buscar(`manutenção preventiva ${tipo} procedimento`, 4); out.procedimentos = p.slice(0, 3).map(x => ({ fonte: x.fonte, pagina: x.pagina || null })); }
  } catch (e) { console.warn('[CTA] etiqueta: base de conhecimento indisponível:', e.message); }
  // ocorrências do ativo (ARInspec): só para quem pode abrir o módulo
  try {
    const projetos = require('./projetos');
    if (out.candidatos.length === 1 && auth.podeAbrir(u, 'arinspec') && await projetos.podeAbrirOculto(u, 'arinspec')) {
      const tag = norm(out.candidatos[0].tag);
      if (tag.length >= 3) out.historico = (await require('./arinspec').todas()).filter(o => norm(o.ativo).includes(tag)).sort((a, b) => b.numero - a.numero).slice(0, 5)
        .map(o => ({ numero: o.numero, titulo: o.titulo, status: o.status, em: o.criado_em }));
    }
  } catch {}
  return out;
}

const ganchos = { ler: lerImagem }; // os testes trocam a leitura pela IA
async function processar(u, { imagem, canal = 'chat' }) {
  if (!imagem || !/^image\/(jpeg|png|webp)$/.test(imagem.tipo || '') || !imagem.dados || imagem.dados.length > 5_500_000) throw erro('Envie uma foto válida (JPG, PNG ou WEBP).');
  const lido = await ganchos.ler(imagem);
  let id, fotoGuardada = false;
  await loja.alterar(d => { d.seq++; id = 'et-' + d.seq; d.metricas.recebidas++; if (!lido.legivel) d.metricas.ilegiveis++; });
  try { await fotos.definir(id, `data:${imagem.tipo};base64,${imagem.dados}`); fotoGuardada = true; } catch (e) { console.warn('[CTA] etiqueta: foto não guardada:', e.message); }
  const base = { registroId: id, lido: lido.campos, codigos: lido.codigos, confianca: lido.confianca, faltou: lido.faltou, fotoGuardada, podeEditar: pmoc.podeEditar(u), podeVerContratos: auth.podeAbaHub(u, 'contratos'), podeOcorrencia: auth.podeAbrir(u, 'arinspec') };
  if (!lido.legivel) {
    await registrar(u, id, canal, lido, 'ilegivel', fotoGuardada);
    return { ...base, status: 'ilegivel', dica: 'Não consegui ler a etiqueta. Tire outra foto de perto, com boa luz, sem reflexo e com a etiqueta inteira no quadro.' };
  }
  const x = await cruzar(u, lido);
  const status = x.candidatos.length === 0 ? 'nao_encontrado' : x.forte ? 'identificado' : 'varios';
  await loja.alterar(d => { if (status === 'identificado') d.metricas.identificadas++; else if (status === 'varios') d.metricas.varios++; else d.metricas.naoEncontradas++; });
  await registrar(u, id, canal, lido, status, fotoGuardada);
  return { ...base, status, confirmar: lido.confianca === 'baixa' || lido.varios || status === 'varios', variosNaFoto: lido.varios, semAcesso: x.semAcesso, candidatos: x.candidatos,
    modeloBase: x.modeloBase || null, manuais: x.manuais, experiencias: x.experiencias, procedimentos: x.procedimentos || [], historico: x.historico };
}
async function registrar(u, id, canal, lido, status, foto) {
  await loja.alterar(d => { d.registros.unshift({ id, em: new Date().toISOString(), usuario: String(u.usuario).toLowerCase(), canal, status, foto, lido: lido.campos, confianca: lido.confianca }); d.registros.length = Math.min(d.registros.length, 1000); });
}
const registroDe = async (id, u) => { const r = (await loja.ler()).registros.find(x => x.id === String(id) && x.usuario === String(u.usuario).toLowerCase()); if (!r) throw erro('Leitura não encontrada. Envie a foto de novo.', 404); return r; };

// Confirmação: preenche campos vazios; conflito só troca se a pessoa mandou em "sobrescrever". Conta correções feitas na leitura.
async function confirmar(u, { registroId, clienteId, ativoId, campos = {}, sobrescrever = [] }) {
  const reg = await registroDe(registroId, u), res = await pmoc.aplicarEtiqueta(u, String(clienteId), String(ativoId), campos, sobrescrever, registroId);
  const corr = Object.keys(reg.lido).filter(k => campos[k] !== undefined && txt(campos[k]) !== (reg.lido[k] || '')).length;
  await loja.alterar(d => { d.metricas.confirmadas++; d.metricas.correcoes += corr; const r = d.registros.find(x => x.id === registroId); if (r) { r.status = 'confirmado'; r.ativo = ativoId; r.confirmadoPor = String(u.usuario).toLowerCase(); r.confirmadoEm = new Date().toISOString(); } });
  return res;
}
async function cadastrar(u, { registroId, clienteId, unidade, tag, campos = {} }) {
  const reg = await registroDe(registroId, u), a = await pmoc.criarAtivoDaEtiqueta(u, String(clienteId), { unidade, tag, campos }, registroId);
  const corr = Object.keys(reg.lido).filter(k => campos[k] !== undefined && txt(campos[k]) !== (reg.lido[k] || '')).length;
  await loja.alterar(d => { d.metricas.cadastros++; d.metricas.correcoes += corr; const r = d.registros.find(x => x.id === registroId); if (r) { r.status = 'cadastrado'; r.ativo = a.id; r.confirmadoPor = String(u.usuario).toLowerCase(); r.confirmadoEm = new Date().toISOString(); } });
  return a;
}
async function metricas() { const d = await loja.ler(); return { ...d.metricas, ultimos: d.registros.slice(0, 20).map(r => ({ id: r.id, em: r.em, usuario: r.usuario, canal: r.canal, status: r.status, confianca: r.confianca })) }; }

module.exports = { ganchos, processar, confirmar, cadastrar, metricas, interpretar, pontuar, cruzar, lerImagem };
