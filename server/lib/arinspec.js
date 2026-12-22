// CTA ARInspec: ocorrências (registro aberto à mão) com ações individuais e em lote.
// Regras de negócio e permissões ficam aqui no servidor; o app só mostra o resultado. Individual e lote usam a MESMA função (executar).
// Guarda: loja "arinspec-ocorrencias" { itens, seq, legadoLimpo }.
const perfis = require('./perfis');

const loja = perfis.criarLoja('arinspec-ocorrencias', () => ({ itens: [], seq: 0, legadoLimpo: false }));

const SUPERVISORES = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'];  // editam, solucionam e inativam qualquer ocorrência
const PODE_EXCLUIR = ['admin', 'diretor', 'gerente', 'coordenador'];                // exclusão (individual e em lote)
const STATUS = ['aberta', 'solucionada', 'inativa'];
const PRIORIDADES = ['baixa', 'media', 'alta', 'critica'];
const LIMITE_LOTE = 100;                                                            // máximo de ocorrências por ação em lote
const LIMITE_HISTORICO = 50;

const txt = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const login = u => String(u.usuario || '').toLowerCase();
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const dataOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));

const somenteLeitura = u => u.nivel === 'cliente';
const ehSupervisor = u => u.papel === 'admin' || SUPERVISORES.includes(u.nivel);
const podeExcluirNivel = u => u.papel === 'admin' || PODE_EXCLUIR.includes(u.nivel);

// Quem pode agir sobre uma ocorrência: supervisor ou acima, ou quem a registrou. Excluir: coordenador ou acima. Cliente só lê.
function podeAgir(u, item, acao) {
  if (somenteLeitura(u)) return false;
  if (acao === 'excluir') return podeExcluirNivel(u);
  return ehSupervisor(u) || item.criado_por === login(u);
}

// ----- validação de campos (vazio = não alterar, no lote)
function validarCampos(c, { lote }) {
  const o = {};
  const vazio = v => v === undefined || v === null || String(v).trim() === '';
  if (!vazio(c.responsavel)) o.responsavel = txt(c.responsavel, 80);
  if (!vazio(c.prioridade)) { const p = norm(c.prioridade); if (!PRIORIDADES.includes(p)) throw erro('Prioridade inválida.'); o.prioridade = p; }
  if (!vazio(c.previsao)) { if (!dataOk(String(c.previsao))) throw erro('Previsão inválida (use dia/mês/ano).'); o.previsao = String(c.previsao); }
  if (!lote) {
    for (const [k, n] of [['titulo', 120], ['local', 120], ['ativo', 120], ['descricao', 2000]]) if (c[k] !== undefined) o[k] = txt(c[k], n);
    if (o.titulo !== undefined && !o.titulo) throw erro('Informe o título da ocorrência.');
  }
  return o;
}

// Aplica uma ação a UMA ocorrência; devolve o motivo da recusa (texto) ou null. Muda o item no lugar.
function aplicarAcao(u, item, acao, campos, agora) {
  const antes = {}, depois = {};
  const reg = (k, v) => { antes[k] = item[k] ?? ''; depois[k] = v; };
  if (!podeAgir(u, item, acao)) return acao === 'excluir' ? 'Você não tem permissão para excluir.' : 'Você não tem permissão para esta ocorrência.';
  if (acao === 'editar') {
    if (item.status === 'inativa') return 'Ocorrência inativa: reative antes de editar.';
    const mudou = Object.keys(campos).filter(k => String(item[k] ?? '') !== String(campos[k]));
    if (!mudou.length) return 'Nada a alterar.';
    mudou.forEach(k => { reg(k, campos[k]); item[k] = campos[k]; });
  } else if (acao === 'solucionar') {
    if (item.status === 'solucionada') return 'Já está solucionada.';
    if (item.status === 'inativa') return 'Ocorrência inativa: reative antes de solucionar.';
    reg('status', 'solucionada'); item.status = 'solucionada'; item.solucionada_em = agora;
  } else if (acao === 'inativar') {
    if (item.status === 'inativa') return 'Já está inativa.';
    reg('status', 'inativa'); item.status = 'inativa';
  } else if (acao === 'reabrir') {
    if (item.status === 'aberta') return 'Já está aberta.';
    reg('status', 'aberta'); item.status = 'aberta'; delete item.solucionada_em;
  } else if (acao !== 'excluir') return 'Ação inválida.';
  item.atualizado_em = agora;
  if (acao !== 'excluir') (item.historico = item.historico || []).unshift({ em: agora, por: login(u), acao, antes, depois });
  if (item.historico) item.historico.length = Math.min(item.historico.length, LIMITE_HISTORICO);
  return null;
}

// Individual e lote passam por aqui. Tudo numa única gravação da loja (leitura, validação e escrita juntas, sem N+1).
async function executar(u, acao, ids, camposBrutos = {}, { lote = false } = {}) {
  if (somenteLeitura(u)) throw erro('Seu acesso é só de leitura.', 403);
  if (!['editar', 'solucionar', 'inativar', 'reabrir', 'excluir'].includes(acao)) throw erro('Ação inválida.');
  if (!Array.isArray(ids)) throw erro('Selecione as ocorrências.');
  const unicos = [...new Set(ids.map(i => String(i)))];
  if (!unicos.length) throw erro('Selecione ao menos uma ocorrência.');
  if (unicos.length > LIMITE_LOTE) throw erro(`Máximo de ${LIMITE_LOTE} ocorrências por vez. Selecione menos itens.`);
  const campos = acao === 'editar' ? validarCampos(camposBrutos, { lote }) : {};
  if (acao === 'editar' && lote && !Object.keys(campos).length) throw erro('Preencha ao menos um campo para alterar.');
  const alterados = [], falhas = [], agora = new Date().toISOString();
  await loja.alterar(d => {
    const porId = new Map(d.itens.map(i => [i.id, i]));
    const excluir = new Set();
    for (const id of unicos) {
      const item = porId.get(id);
      if (!item) { falhas.push({ id, motivo: 'Ocorrência não encontrada (pode ter sido excluída).' }); continue; }
      const motivo = aplicarAcao(u, item, acao, campos, agora);
      if (motivo) falhas.push({ id, titulo: item.titulo, motivo }); else { alterados.push(id); if (acao === 'excluir') excluir.add(id); }
    }
    if (excluir.size) d.itens = d.itens.filter(i => !excluir.has(i.id));
  });
  return { alterados: alterados.length, ids: alterados, falhas };
}

async function criar(u, b) {
  if (somenteLeitura(u)) throw erro('Seu acesso é só de leitura.', 403);
  const c = validarCampos(b, { lote: false });
  if (!c.titulo) throw erro('Informe o título da ocorrência.');
  let item;
  await loja.alterar(d => {
    d.seq = (d.seq || 0) + 1;
    const agora = new Date().toISOString();
    item = { id: 'oc-' + d.seq, numero: d.seq, titulo: c.titulo, local: c.local || '', ativo: c.ativo || '', descricao: c.descricao || '', responsavel: c.responsavel || '',
      prioridade: c.prioridade || 'media', previsao: c.previsao || '', status: 'aberta', criado_por: login(u), criado_nome: txt(u.nome, 80), criado_em: agora, atualizado_em: agora,
      historico: [{ em: agora, por: login(u), acao: 'criar', antes: {}, depois: { titulo: c.titulo } }] };
    d.itens.push(item);
  });
  return item;
}

// Lista com filtro e página feitos no servidor (a seleção em lote do app vale só para a página mostrada)
async function listar(u, q = {}) {
  const d = await loja.ler();
  const status = STATUS.includes(q.status) ? q.status : '';
  const prioridade = PRIORIDADES.includes(q.prioridade) ? q.prioridade : '';
  const busca = norm(q.q).trim();
  const contagens = { aberta: 0, solucionada: 0, inativa: 0 };
  d.itens.forEach(i => contagens[i.status]++);
  let itens = d.itens.filter(i => (!status || i.status === status) && (!prioridade || i.prioridade === prioridade)
    && (!busca || norm([i.titulo, i.local, i.ativo, i.descricao, i.responsavel, i.numero].join(' ')).includes(busca)));
  itens.sort((a, b) => b.numero - a.numero);
  const tam = Math.min(Math.max(parseInt(q.tam) || 25, 5), 100), total = itens.length, paginas = Math.max(1, Math.ceil(total / tam));
  const pagina = Math.min(Math.max(parseInt(q.pagina) || 1, 1), paginas);
  const pagItens = itens.slice((pagina - 1) * tam, pagina * tam).map(i => ({ ...i, historico: undefined,
    pode: { agir: podeAgir(u, i, 'editar'), excluir: podeAgir(u, i, 'excluir') } }));
  return { itens: pagItens, total, pagina, paginas, tam, contagens, limiteLote: LIMITE_LOTE, podeExcluir: podeExcluirNivel(u) && !somenteLeitura(u), somenteLeitura: somenteLeitura(u) };
}

async function historico(u, id) {
  const d = await loja.ler(), i = d.itens.find(x => x.id === String(id));
  if (!i) throw erro('Ocorrência não encontrada.', 404);
  return { id: i.id, historico: i.historico || [] };
}

// ----- limpeza única do ARInspec anterior (checklist, contratos, ativos e visitas), a pedido do dono (22/12/2026).
// Zera as lojas antigas e marca como feito; o código antigo foi removido e continua no histórico do GitHub.
async function limparLegado() {
  const d = await loja.ler();
  if (d.legadoLimpo) return false;
  const antiga = perfis.criarLoja('arinspec', () => ({ contratos: [], ativos: [], planos: [], semeado: false }));
  const ant = await antiga.ler();
  for (const c of ant.contratos || []) {
    if (!/^[a-z0-9-]{1,40}$/.test(String(c.id || ''))) continue;
    await perfis.criarLoja('arinspec-v-' + c.id, () => ({ visitas: [] })).alterar(x => { x.visitas = []; });
  }
  await antiga.alterar(x => { x.contratos = []; x.ativos = []; x.planos = []; x.semeado = true; });
  await loja.alterar(x => { x.legadoLimpo = true; });
  console.log(`[CTA] ARInspec: dados do módulo anterior apagados (${(ant.contratos || []).length} contratos).`);
  return true;
}

const todas = async () => (await loja.ler()).itens;

module.exports = { todas, listar, criar, executar, historico, limparLegado, LIMITE_LOTE, podeAgir };
