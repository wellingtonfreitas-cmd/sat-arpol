// CTA ARInspec › PMOC (Plano de Manutenção, Operação e Controle): cadastro por cliente, documento mensal com revisões,
// PDF e registro/envio. Regras e permissões ficam aqui no servidor. Nada é preenchido por conta própria:
// só entra no documento o que está cadastrado ou foi registrado no período.
// Guarda: loja "pmoc-clientes" { clientes, seq } e loja "pmoc-docs" { docs, seq }.
const perfis = require('./perfis');
const arinspec = require('./arinspec');
const auth = require('./auth');
const team = require('./team');

const lojaC = perfis.criarLoja('pmoc-clientes', () => ({ clientes: [], seq: 0 }));
const lojaD = perfis.criarLoja('pmoc-docs', () => ({ docs: [], seq: 0 }));

const EDITORES = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor']; // cadastro, rascunho, revisão e finalização
const ENVIADORES = ['admin', 'diretor', 'gerente', 'coordenador'];              // envio e registro de envio
const FREQ = { M: 'Mensal', T: 'Trimestral', S: 'Semestral', A: 'Anual' };
const MESES_FREQ = { M: m => true, T: m => m % 3 === 0, S: m => m % 6 === 0, A: m => m === 12 };
const ABERTOS = ['rascunho', 'em_revisao'];
const MAX_LOTE = 100;

const txt = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const longo = (v, n = 4000) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const erro = (m, s = 400) => Object.assign(new Error(m), { status: s });
const login = u => String(u.usuario || '').toLowerCase();
const podeEditar = u => u.papel === 'admin' || EDITORES.includes(u.nivel);
const podeEnviar = u => u.papel === 'admin' || ENVIADORES.includes(u.nivel);
const refOk = r => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(r || ''));
const emailOk = e => !e || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const exigirEditar = u => { if (!podeEditar(u)) throw erro('Você não tem permissão para editar o PMOC.', 403); };
const exigirEnviar = u => { if (!podeEnviar(u)) throw erro('Você não tem permissão para enviar o PMOC.', 403); };

// ----- clientes (cadastro do PMOC)
function limparCliente(b, atual = {}) {
  const email = txt(b.email, 120).toLowerCase();
  if (!emailOk(email)) throw erro('E-mail do cliente inválido.');
  const dia = parseInt(b.diaEnvio); if (b.diaEnvio !== undefined && b.diaEnvio !== '' && !(dia >= 1 && dia <= 28)) throw erro('Dia de envio deve ser de 1 a 28.');
  const lista = (a, f) => (Array.isArray(a) ? a : []).slice(0, 1000).map(f).filter(Boolean);
  let n = 0; const id = p => p + '-' + (++n);
  const ativos = lista(b.ativos, a => (txt(a.tag, 100) || txt(a.tipo, 100)) ? { id: txt(a.id, 40) || id('eq'), tag: txt(a.tag, 100), tipo: txt(a.tipo, 100), marca: txt(a.marca, 80), modelo: txt(a.modelo, 100),
    serie: txt(a.serie, 80), capacidade: txt(a.capacidade, 60), local: txt(a.local, 160), unidade: txt(a.unidade, 80),
    refrigerante: txt(a.refrigerante, 40), eletrica: txt(a.eletrica, 100), origemEtiqueta: Array.isArray(a.origemEtiqueta) ? a.origemEtiqueta.slice(0, 20) : undefined } : null);
  const unidades = [...new Set([...(Array.isArray(b.unidades) ? b.unidades : []).map(u => txt(u, 80)), ...ativos.map(a => a.unidade)].filter(Boolean))].slice(0, 100);
  const procs = lista(b.procedimentos, p => txt(p.tipo, 60) ? { id: txt(p.id, 40) || id('pr'), tipo: txt(p.tipo, 60), frequencia: FREQ[p.frequencia] ? p.frequencia : 'M',
    itens: (Array.isArray(p.itens) ? p.itens : String(p.itens || '').split('\n')).map(i => txt(i, 200)).filter(Boolean).slice(0, 60) } : null);
  const qar = lista(b.qar, q => txt(q.parametro, 80) ? { parametro: txt(q.parametro, 80), unidade: txt(q.unidade, 20), referencia: txt(q.referencia, 120) } : null);
  return { nome: txt(b.nome, 120), local: txt(b.local, 120), endereco: txt(b.endereco, 200), contato: txt(b.contato, 120), email,
    rt: { nome: txt(b.rt?.nome, 100), registro: txt(b.rt?.registro, 40), art: txt(b.rt?.art, 40) },
    periodicidade: 'mensal', diaEnvio: dia >= 1 && dia <= 28 ? dia : (atual.diaEnvio || 10), ativos, unidades, procedimentos: procs, qar, inativo: !!b.inativo };
}

async function salvarCliente(u, b) {
  exigirEditar(u);
  let out;
  await lojaC.alterar(d => {
    const atual = b.id ? d.clientes.find(c => c.id === b.id) : null;
    if (b.id && !atual) throw erro('Cliente não encontrado.', 404);
    const novo = limparCliente(b, atual || {});
    if (!novo.nome) throw erro('Informe o nome do cliente.');
    if (atual) { Object.assign(atual, novo, { atualizado_em: new Date().toISOString(), atualizado_por: login(u) }); out = atual; }
    else { d.seq++; out = { id: 'cl-' + d.seq, ...novo, criado_em: new Date().toISOString(), criado_por: login(u) }; d.clientes.push(out); }
  });
  return out;
}
const listarClientes = async () => (await lojaC.ler()).clientes;
// Carga de gestão de contratos: só acrescenta/atualiza o bloco "gestao" do cadastro; ativos, unidades, procedimentos e histórico nunca são tocados
const alterarClientes = fn => lojaC.alterar(d => fn(d.clientes));

// Traz os ativos de um projeto de implantação (sem duplicar pela TAG). Só copia o que está cadastrado lá.
async function importarAtivos(u, clienteId, projetoId) {
  exigirEditar(u);
  const implantacao = require('./implantacao');
  const proj = await implantacao.obter(String(projetoId));
  if (!proj || !proj.dados) throw erro('Projeto não encontrado.', 404);
  const origem = Array.isArray(proj.dados.at) ? proj.dados.at : [];
  let novos = 0;
  await lojaC.alterar(d => {
    const c = d.clientes.find(x => x.id === clienteId); if (!c) throw erro('Cliente não encontrado.', 404);
    const tags = new Set(c.ativos.map(a => a.tag.toLowerCase()).filter(Boolean));
    for (const a of origem) {
      const tag = txt(a.t, 60); if (!tag || tags.has(tag.toLowerCase())) continue;
      if (c.ativos.length >= 1000) break;
      tags.add(tag.toLowerCase());
      c.ativos.push({ id: 'eq-i' + (c.ativos.length + 1) + '-' + Math.random().toString(36).slice(2, 6), tag, tipo: txt(a.te, 60), marca: '', modelo: txt(a.d, 80), capacidade: txt(a.o, 40), local: txt([a.p, a.l].filter(Boolean).join(' · '), 120) });
      novos++;
    }
  });
  return { novos, total: origem.length };
}

// ----- carga em massa (ex.: contratos de PMOC vindos de planilha) e planilha de ativos do contrato
const chaveTag = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
const CAMPOS_ATIVO = ['tipo', 'marca', 'modelo', 'serie', 'capacidade', 'local', 'unidade', 'refrigerante', 'eletrica'];
const vazioOrigem = v => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return /^(n[aã]o consta|null|-|—)?$/i.test(t) ? '' : t; };
// Aplica as linhas {cliente, unidade, tag, tipo, marca, modelo, serie, capacidade, localizacao} no estado d. Idempotente:
// contrato = nome do cliente; ativo = contrato + tag; ativo existente só recebe campos que estavam vazios.
function mesclarCarga(d, linhas, contratos, quem) {
  const rel = { contratos: {}, rejeitadas: [], total: { ativosNovos: 0, ativosAtualizados: 0, repetidosNaOrigem: 0 } };
  const agora = new Date().toISOString(), vistos = new Set();
  for (const cfg of contratos) {
    let c = d.clientes.find(x => x.nome.toLowerCase() === cfg.nome.toLowerCase());
    const r = rel.contratos[cfg.nome] = { clienteNovo: !c, unidadesNovas: [], ativosNovos: 0, ativosAtualizados: 0, ativosNaOrigem: 0, semModelo: 0, semSerie: 0, semCapacidade: 0 };
    if (!c) { d.seq++; c = { id: 'cl-' + d.seq, nome: cfg.nome, local: '', endereco: '', contato: cfg.contato || '', email: cfg.email || '', rt: { nome: '', registro: '', art: '' }, periodicidade: 'mensal',
      diaEnvio: cfg.diaEnvio || 5, ativos: [], unidades: [], procedimentos: [], qar: [], inativo: false, criado_em: agora, criado_por: quem }; d.clientes.push(c); }
    else { if (!c.contato && cfg.contato) c.contato = cfg.contato; if (!c.email && cfg.email) c.email = cfg.email; }
    c.unidades = c.unidades || [];
    const porTag = new Map(c.ativos.map(a => [chaveTag(a.tag), a]));
    for (const l of linhas.filter(x => x.cliente.toLowerCase() === cfg.nome.toLowerCase())) {
      const tag = String(l.tag || '').replace(/\s+/g, ' ').trim();
      if (!tag) { rel.rejeitadas.push({ cliente: cfg.nome, tag: '', motivo: 'sem tag' }); continue; }
      const k = cfg.nome.toLowerCase() + '|' + chaveTag(tag);
      if (vistos.has(k)) { rel.total.repetidosNaOrigem++; continue; }
      vistos.add(k); r.ativosNaOrigem++;
      const dados = { tipo: vazioOrigem(l.tipo), marca: vazioOrigem(l.marca), modelo: vazioOrigem(l.modelo), serie: vazioOrigem(l.serie), capacidade: vazioOrigem(l.capacidade),
        local: vazioOrigem(l.localizacao), unidade: vazioOrigem(l.unidade) };
      if (dados.unidade && !c.unidades.includes(dados.unidade)) { c.unidades.push(dados.unidade); r.unidadesNovas.push(dados.unidade); }
      let a = porTag.get(chaveTag(tag)), mudou = false;
      if (!a) { d.seqEq = (d.seqEq || 0) + 1; a = { id: 'eq-' + d.seqEq, tag, tipo: '', marca: '', modelo: '', serie: '', capacidade: '', local: '', unidade: '' }; c.ativos.push(a); porTag.set(chaveTag(tag), a); r.ativosNovos++; rel.total.ativosNovos++; mudou = true; }
      for (const f of CAMPOS_ATIVO) if (!a[f] && dados[f]) { a[f] = dados[f]; if (!mudou) mudou = 'upd'; }
      if (mudou === 'upd') { r.ativosAtualizados++; rel.total.ativosAtualizados++; }
      if (!a.modelo) r.semModelo++; if (!a.serie) r.semSerie++; if (!a.capacidade) r.semCapacidade++;
    }
  }
  const nomes = new Set(contratos.map(c => c.nome.toLowerCase()));
  for (const l of linhas) if (!nomes.has(l.cliente.toLowerCase())) rel.rejeitadas.push({ cliente: l.cliente, tag: l.tag, motivo: 'cliente fora da lista de contratos' });
  return rel;
}
async function cargaEmMassa(u, linhas, contratos, { gravar = false } = {}) {
  if (u !== 'sistema') exigirEditar(u);
  const quem = u === 'sistema' ? 'carga' : login(u);
  if (!gravar) return mesclarCarga(JSON.parse(JSON.stringify(await lojaC.ler())), linhas, contratos, quem);
  let rel; await lojaC.alterar(d => { rel = mesclarCarga(d, linhas, contratos, quem); }); return rel;
}

// Visão para a aba Contratos do CTA HUB: contratos de PMOC com planilha de ativos (edição de um ativo por vez, sem duplicar)
const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function contratosHub(u) {
  const { CONTRATOS } = require('./pmocCarga');
  const gente = (await auth.listarPublico()).filter(p => p.ativo);
  const quem = nome => { const ws = semAcento(nome).split(/\s+/).filter(Boolean); return gente.find(p => ws.every(w => semAcento(p.nome || p.usuario).includes(w))) || null; };
  const visiveis = u.nivel === 'admin' ? null : new Set((await team.visao(u)).pessoas.map(p => String(p.usuario).toLowerCase()));
  const supDe = new Map(CONTRATOS.map(c => [semAcento(c.nome), c.supervisor]));
  const out = [];
  for (const c of (await listarClientes()).filter(c => !c.inativo)) {
    const g = c.gestao || {}, porLogin = l => gente.find(p => String(p.usuario).toLowerCase() === String(l).toLowerCase());
    // supervisores vêm do cadastro do contrato (gestao); o mapa fixo só vale enquanto o contrato não tem gestão
    const donos = [...new Set([g.supervisor, ...(g.supervisores || [])].filter(Boolean))].map(porLogin).filter(Boolean);
    const s = donos[0] || quem(supDe.get(semAcento(c.nome)) || ''), todosDonos = donos.length ? donos : (s ? [s] : []);
    const coGravado = g.coordenador ? porLogin(g.coordenador) : null;
    if (visiveis && !todosDonos.some(d => visiveis.has(String(d.usuario).toLowerCase())) && !(coGravado && visiveis.has(String(coGravado.usuario).toLowerCase()))) continue;   // o coordenador gravado no contrato também enxerga
    const co = coGravado || (s ? team.coordenadorDe(gente, s.usuario) : null);
    out.push({ id: c.id, nome: c.nome, gestao: c.gestao || null, contato: c.contato, local: c.local, supervisor: s ? s.usuario : '', supervisorNome: s ? (s.nome || s.usuario) : '',
      supervisores: todosDonos.map(d => d.usuario), supervisoresNomes: todosDonos.map(d => d.nome || d.usuario), coordenadorNome: co ? (co.nome || co.usuario) : '',
      // para o cartão padrão do contrato (só leitura, vindo do cadastro): cliente e equipe alocada
      cliente: c.cliente || '', tecnicos: (g.pessoas || []).map(p => ({ usuario: p.usuario || '', nome: p.nome || p.usuario || '' })), fotoV: 0,
      unidades: [...new Set([...(c.unidades || []), ...c.ativos.map(a => a.unidade).filter(Boolean)])], ativos: c.ativos });
  }
  await require('./pcs').anexar(u, out, c => 'p:' + c.id);   // PCs do contrato oficial (cadastro único de PCs)
  return { pode: { editar: podeEditar(u) }, contratos: out.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) };
}
async function atualizarAtivo(u, clienteId, ativoId, campos = {}) {
  exigirEditar(u);
  let out;
  await lojaC.alterar(d => {
    const c = d.clientes.find(x => x.id === clienteId); if (!c) throw erro('Contrato não encontrado.', 404);
    const a = c.ativos.find(x => x.id === ativoId); if (!a) throw erro('Ativo não encontrado.', 404);
    if (campos.tag !== undefined) {
      const tag = txt(campos.tag, 100); if (!tag) throw erro('A tag não pode ficar vazia.');
      if (c.ativos.some(x => x !== a && chaveTag(x.tag) === chaveTag(tag))) throw erro('Já existe outro ativo com esta tag neste contrato.', 409);
      a.tag = tag;
    }
    const lim = { tipo: 100, marca: 80, modelo: 100, serie: 80, capacidade: 60, local: 160, unidade: 80, refrigerante: 40, eletrica: 100 };
    for (const f of CAMPOS_ATIVO) if (campos[f] !== undefined) a[f] = txt(campos[f], lim[f]);
    if (a.unidade && !(c.unidades || []).includes(a.unidade)) (c.unidades = c.unidades || []).push(a.unidade);
    c.atualizado_em = new Date().toISOString(); c.atualizado_por = login(u); out = a;
  });
  return out;
}

// ----- foto da etiqueta: completa campos do ativo após confirmação; conflito só é trocado se a pessoa decidir
const CAMPOS_ETIQUETA = ['marca', 'modelo', 'serie', 'capacidade', 'refrigerante', 'eletrica'];
async function aplicarEtiqueta(u, clienteId, ativoId, campos, sobrescrever, origem) {
  exigirEditar(u);
  const res = { aplicados: [], conflitos: [] };
  await lojaC.alterar(d => {
    const c = d.clientes.find(x => x.id === clienteId); if (!c) throw erro('Contrato não encontrado.', 404);
    const a = c.ativos.find(x => x.id === ativoId); if (!a) throw erro('Ativo não encontrado.', 404);
    const lim = { marca: 80, modelo: 100, serie: 80, capacidade: 60, refrigerante: 40, eletrica: 100 };
    for (const f of CAMPOS_ETIQUETA) {
      const novo = txt(campos[f], lim[f]); if (!novo) continue;
      const atual = a[f] || '';
      if (!atual) { a[f] = novo; res.aplicados.push({ campo: f, de: '', para: novo }); }
      else if (atual.toLowerCase() !== novo.toLowerCase()) {
        if ((sobrescrever || []).includes(f)) { a[f] = novo; res.aplicados.push({ campo: f, de: atual, para: novo }); } else res.conflitos.push({ campo: f, atual, etiqueta: novo });
      }
    }
    if (res.aplicados.length) { (a.origemEtiqueta = a.origemEtiqueta || []).unshift({ por: login(u), em: new Date().toISOString(), registro: origem, campos: res.aplicados }); a.origemEtiqueta.length = Math.min(a.origemEtiqueta.length, 20); }
  });
  return res;
}
async function criarAtivoDaEtiqueta(u, clienteId, { unidade, tag, campos }, origem) {
  exigirEditar(u);
  tag = txt(tag, 100); if (!tag) throw erro('Informe a tag do equipamento.');
  let out;
  await lojaC.alterar(d => {
    const c = d.clientes.find(x => x.id === clienteId); if (!c) throw erro('Contrato não encontrado.', 404);
    if (c.ativos.some(x => chaveTag(x.tag) === chaveTag(tag))) throw erro('Já existe um ativo com esta tag neste contrato.', 409);
    if (c.ativos.length >= 1000) throw erro('Limite de ativos do contrato atingido.');
    d.seqEq = (d.seqEq || 0) + 1;
    const lim = { marca: 80, modelo: 100, serie: 80, capacidade: 60, refrigerante: 40, eletrica: 100 };
    out = { id: 'eq-' + d.seqEq, tag, tipo: '', unidade: txt(unidade, 80), local: '', marca: '', modelo: '', serie: '', capacidade: '', refrigerante: '', eletrica: '' };
    for (const f of CAMPOS_ETIQUETA) out[f] = txt(campos[f], lim[f]);
    out.origemEtiqueta = [{ por: login(u), em: new Date().toISOString(), registro: origem, campos: [{ campo: 'cadastro', de: '', para: 'criado pela etiqueta' }] }];
    c.ativos.push(out); c.unidades = c.unidades || []; if (out.unidade && !c.unidades.includes(out.unidade)) c.unidades.push(out.unidade);
  });
  return out;
}
async function situacaoCliente(clienteId) {
  const d = await lojaD.ler(), docs = d.docs.filter(x => x.clienteId === clienteId).sort((a, b) => b.ref.localeCompare(a.ref) || b.rev - a.rev);
  return docs[0] ? { ref: docs[0].ref, rev: docs[0].rev, status: docs[0].status } : null;
}

// ----- documento do mês
function previstos(cliente, ref) {
  const mes = parseInt(ref.slice(5));
  const tipos = new Map(); cliente.ativos.forEach(a => tipos.set(a.tipo.toLowerCase(), (tipos.get(a.tipo.toLowerCase()) || 0) + 1));
  return cliente.procedimentos.filter(p => MESES_FREQ[p.frequencia](mes)).map(p => ({ tipo: p.tipo, frequencia: p.frequencia, equipamentos: tipos.get(p.tipo.toLowerCase()) || 0, itens: p.itens }));
}
// Ocorrências do ARInspec do período ligadas ao cliente (pela TAG/ativo ou pelo local dos equipamentos cadastrados)
async function ocorrenciasDoPeriodo(cliente, ref) {
  const [a, m] = ref.split('-').map(Number), ini = new Date(Date.UTC(a, m - 1, 1)), fim = new Date(Date.UTC(a, m, 1));
  const chaves = [...cliente.ativos.map(x => x.tag), ...cliente.ativos.map(x => x.local)].map(s => s.toLowerCase()).filter(s => s.length >= 3);
  if (!chaves.length) return [];
  const d = await arinspec.todas();
  const dentro = s => s && new Date(s) >= ini && new Date(s) < fim;
  return d.filter(o => (dentro(o.criado_em) || dentro(o.solucionada_em)) && chaves.some(k => `${o.ativo} ${o.local}`.toLowerCase().includes(k)))
    .map(o => ({ numero: o.numero, titulo: o.titulo, local: o.local, ativo: o.ativo, status: o.status, aberta_em: o.criado_em, solucionada_em: o.solucionada_em || '' }));
}
const copiaCliente = c => JSON.parse(JSON.stringify({ id: c.id, nome: c.nome, local: c.local, endereco: c.endereco, contato: c.contato, email: c.email, rt: c.rt, diaEnvio: c.diaEnvio,
  ativos: c.ativos, procedimentos: c.procedimentos, qar: c.qar }));

function avisos(doc) {
  const c = doc.cliente, v = [];
  if (!c.rt.nome) v.push('Falta o responsável técnico.'); else if (!c.rt.registro) v.push('Falta o registro profissional (CREA/CAU) do responsável técnico.');
  if (!c.rt.art) v.push('Falta o número da ART/RRT.');
  if (!c.email) v.push('Falta o e-mail do cliente para o envio.');
  const comProc = new Set(c.procedimentos.map(p => p.tipo.toLowerCase()));
  const sem = c.ativos.filter(a => !comProc.has((a.tipo || '').toLowerCase()));
  if (sem.length) v.push(`${sem.length} equipamento(s) sem procedimento vinculado: ${sem.slice(0, 5).map(a => a.tag || a.tipo || '—').join(', ')}${sem.length > 5 ? '…' : ''}.`);
  return v;
}
function bloqueios(doc) {
  const c = doc.cliente, v = [];
  if (!c.nome) v.push('cliente'); if (!refOk(doc.ref)) v.push('período');
  if (!c.rt.nome) v.push('responsável técnico'); if (!c.ativos.length) v.push('equipamentos'); if (!c.procedimentos.length) v.push('procedimentos');
  return v;
}
const vista = doc => ({ ...doc, avisos: avisos(doc), pendenciasFinalizar: bloqueios(doc) });

async function criarRascunho(u, clienteId, ref) {
  exigirEditar(u);
  if (!refOk(ref)) throw erro('Mês de referência inválido.');
  const cs = await listarClientes(), c = cs.find(x => x.id === clienteId);
  if (!c) throw erro('Cliente não encontrado.', 404);
  if (c.inativo) throw erro('Cliente inativo.');
  const [prev, oc] = [previstos(c, ref), await ocorrenciasDoPeriodo(c, ref)];
  let doc;
  await lojaD.alterar(d => {
    if (d.docs.some(x => x.clienteId === clienteId && x.ref === ref)) throw erro('Já existe PMOC deste cliente neste mês. Abra o existente.', 409);
    d.seq++; const agora = new Date().toISOString();
    doc = { id: 'pm-' + d.seq, clienteId, ref, rev: 1, status: 'rascunho', cliente: copiaCliente(c), previstos: prev, ocorrencias: oc,
      conteudo: { servicos: '', observacoes: '', pendencias: '', recomendacoes: '', medicoes: '' }, envios: [],
      criado_por: login(u), criado_em: agora, atualizado_em: agora, historico: [{ em: agora, por: login(u), acao: 'criar rascunho' }] };
    d.docs.push(doc);
  });
  return vista(doc);
}

async function gerarLote(u, ref, ids) {
  exigirEditar(u);
  if (!Array.isArray(ids) || !ids.length) throw erro('Selecione ao menos um cliente.');
  if (ids.length > MAX_LOTE) throw erro(`Máximo de ${MAX_LOTE} clientes por vez.`);
  const ok = [], falhas = [];
  for (const id of [...new Set(ids)]) { try { await criarRascunho(u, String(id), ref); ok.push(id); } catch (e) { falhas.push({ id, motivo: e.message }); } }
  return { alterados: ok.length, ids: ok, falhas };
}

const achar = (d, id) => { const x = d.docs.find(y => y.id === id); if (!x) throw erro('PMOC não encontrado.', 404); return x; };
const registrar = (doc, u, acao) => { const agora = new Date().toISOString(); doc.atualizado_em = agora; doc.historico.unshift({ em: agora, por: login(u), acao }); doc.historico.length = Math.min(doc.historico.length, 80); };

async function obter(id) { const d = await lojaD.ler(); const x = achar(d, id); const rev = d.docs.filter(y => y.clienteId === x.clienteId && y.ref === x.ref).map(y => ({ id: y.id, rev: y.rev, status: y.status })).sort((a, b) => b.rev - a.rev);
  return { ...vista(x), revisoes: rev, ultima: rev[0].id === x.id }; }

async function salvar(u, id, b) {
  exigirEditar(u);
  let out;
  await lojaD.alterar(d => {
    const x = achar(d, id);
    if (!ABERTOS.includes(x.status)) throw erro('Documento finalizado: crie uma nova revisão para corrigir.', 409);
    const c = b.conteudo || {};
    for (const k of ['servicos', 'observacoes', 'pendencias', 'recomendacoes', 'medicoes']) if (c[k] !== undefined) x.conteudo[k] = longo(c[k]);
    registrar(x, u, 'editou'); out = x;
  });
  return vista(out);
}

async function mudarStatus(u, id, acao) {
  exigirEditar(u);
  let out;
  await lojaD.alterar(d => {
    const x = achar(d, id);
    if (acao === 'revisao') {
      if (x.status !== 'rascunho') throw erro('Só um rascunho vai para revisão.', 409);
      x.status = 'em_revisao'; registrar(x, u, 'enviou para revisão');
    } else if (acao === 'rascunho') {
      if (x.status !== 'em_revisao') throw erro('Só um documento em revisão volta a rascunho.', 409);
      x.status = 'rascunho'; registrar(x, u, 'voltou a rascunho');
    } else if (acao === 'finalizar') {
      if (!ABERTOS.includes(x.status)) throw erro('Documento já finalizado.', 409);
      const f = bloqueios(x);
      if (f.length) throw erro('Para finalizar, falta: ' + f.join(', ') + '.');
      x.status = 'finalizado'; x.finalizado_por = login(u); x.finalizado_em = new Date().toISOString(); registrar(x, u, 'finalizou');
    } else if (acao === 'revisar') {
      if (!['finalizado', 'enviado'].includes(x.status)) throw erro('Só um documento finalizado ou enviado ganha nova revisão.', 409);
      const rev = d.docs.filter(y => y.clienteId === x.clienteId && y.ref === x.ref).reduce((m, y) => Math.max(m, y.rev), 0);
      if (x.rev !== rev) throw erro('Já existe revisão mais nova deste PMOC.', 409);
      d.seq++; const agora = new Date().toISOString();
      const nova = { ...JSON.parse(JSON.stringify(x)), id: 'pm-' + d.seq, rev: rev + 1, status: 'rascunho', envios: [], criado_por: login(u), criado_em: agora, atualizado_em: agora,
        finalizado_por: undefined, finalizado_em: undefined, revisao_de: x.id, historico: [{ em: agora, por: login(u), acao: `criou revisão ${rev + 1} a partir da revisão ${x.rev}` }] };
      d.docs.push(nova); registrar(x, u, `gerou revisão ${rev + 1}`); x.substituido_por = nova.id; out = nova; return;
    } else throw erro('Ação inválida.');
    out = x;
  });
  return vista(out);
}

// ----- PDF
async function gerarPdf(id) {
  const PDFDocument = require('pdfkit');
  const d = await lojaD.ler(), x = achar(d, id), c = x.cliente;
  const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const periodo = `${MES[parseInt(x.ref.slice(5)) - 1]} de ${x.ref.slice(0, 4)}`;
  const pdf = new PDFDocument({ size: 'A4', margins: { top: 50, left: 50, right: 50, bottom: 30 }, bufferPages: true, info: { Title: `PMOC ${c.nome} ${x.ref}`, Author: 'Arpol' } });
  const parts = []; pdf.on('data', b => parts.push(b));
  const fim = new Promise(r => pdf.on('end', r));
  const W = pdf.page.width - 100, azul = '#262a6b';
  const h = t => { if (pdf.y > 700) pdf.addPage(); pdf.x = 50; pdf.moveDown(0.8).fillColor(azul).font('Helvetica-Bold').fontSize(13).text(t); pdf.moveTo(50, pdf.y + 2).lineTo(50 + W, pdf.y + 2).strokeColor(azul).stroke(); pdf.moveDown(0.5).fillColor('#000').font('Helvetica').fontSize(10); };
  const par = (t, vazio = 'Sem registros no período.') => pdf.text('', 50, pdf.y).font('Helvetica').fontSize(10).fillColor(t ? '#000' : '#666').text(t || vazio, { width: W });
  const linha = (cols, larg, negrito) => {
    const y0 = pdf.y; if (y0 > 740) { pdf.addPage(); }
    const y = pdf.y; let x0 = 50, alt = 0;
    pdf.font(negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor('#000');
    cols.forEach((t, i) => { const hh = pdf.heightOfString(String(t || '—'), { width: larg[i] - 6 }); alt = Math.max(alt, hh); });
    if (negrito) pdf.rect(50, y - 2, W, alt + 6).fill('#e6e8f5').fillColor('#000');
    cols.forEach((t, i) => { pdf.font(negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor('#000').text(String(t || '—'), x0 + 2, y, { width: larg[i] - 6 }); x0 += larg[i]; });
    pdf.x = 50; pdf.y = y + alt + 5; pdf.moveTo(50, pdf.y - 2).lineTo(50 + W, pdf.y - 2).strokeColor('#ccc').lineWidth(0.5).stroke();
  };
  // capa
  pdf.rect(0, 0, pdf.page.width, 150).fill(azul);
  pdf.fillColor('#fff').font('Helvetica-Bold').fontSize(26).text('PMOC', 50, 50).fontSize(12).font('Helvetica').text('Plano de Manutenção, Operação e Controle', 50, 84);
  pdf.fontSize(11).text(`Revisão ${x.rev}${x.status === 'rascunho' || x.status === 'em_revisao' ? ' · MINUTA (não finalizado)' : ''}`, 50, 110);
  pdf.fillColor('#000').font('Helvetica-Bold').fontSize(20).text(c.nome, 50, 190, { width: W });
  pdf.font('Helvetica').fontSize(12).fillColor('#333').text(`Período de referência: ${periodo}`).moveDown(1.2);
  const ident = [['Local / unidade', c.local], ['Endereço', c.endereco], ['Contato', c.contato], ['E-mail', c.email], ['Responsável técnico', c.rt.nome], ['Registro profissional', c.rt.registro], ['ART/RRT', c.rt.art]];
  for (const [k, v] of ident) pdf.font('Helvetica-Bold').fontSize(10).fillColor('#000').text(k + ': ', { continued: true }).font('Helvetica').text(v || 'não informado');
  // equipamentos
  pdf.addPage(); h('1. Relação de equipamentos');
  const l1 = [70, 85, 70, 90, 60, W - 375];
  linha(['TAG / ID', 'Tipo', 'Marca', 'Modelo', 'Capac.', 'Localização'], l1, true);
  c.ativos.forEach(a => linha([a.tag, a.tipo, a.marca, a.modelo, a.capacidade, a.local], l1));
  if (!c.ativos.length) par('', 'Nenhum equipamento cadastrado.');
  h('2. Plano de manutenção e procedimentos');
  c.procedimentos.forEach(p => { if (pdf.y > 700) pdf.addPage(); pdf.x = 50; pdf.font('Helvetica-Bold').fontSize(10).text(`${p.tipo} — ${FREQ[p.frequencia]}`, 50, pdf.y); p.itens.forEach(i => pdf.font('Helvetica').fontSize(9.5).text('[  ] ' + i, 60, pdf.y, { width: W - 10 })); pdf.moveDown(0.4); });
  if (!c.procedimentos.length) par('', 'Nenhum procedimento cadastrado.');
  if (c.qar.length) { h('3. Parâmetros de controle (qualidade do ar e conforto)'); const l = [150, 60, W - 210]; linha(['Parâmetro', 'Unidade', 'Referência'], l, true); c.qar.forEach(q => linha([q.parametro, q.unidade, q.referencia], l)); }
  // registros do mês
  pdf.addPage(); h(`${c.qar.length ? 4 : 3}. Registros do mês (${periodo})`);
  pdf.font('Helvetica-Bold').fontSize(10).text('Manutenções previstas no plano para o mês'); pdf.moveDown(0.2);
  if (x.previstos.length) { const l = [200, 80, W - 280]; linha(['Procedimento', 'Frequência', 'Equipamentos'], l, true); x.previstos.forEach(p => linha([p.tipo, FREQ[p.frequencia], String(p.equipamentos)], l)); } else par('');
  pdf.moveDown(0.6).font('Helvetica-Bold').fontSize(10).text('Serviços executados'); par(x.conteudo.servicos);
  pdf.moveDown(0.6).font('Helvetica-Bold').fontSize(10).text('Ocorrências / corretivas do período');
  if (x.ocorrencias.length) { const l = [40, 190, 80, 80, W - 390]; linha(['Nº', 'Título', 'Ativo', 'Local', 'Situação'], l, true); x.ocorrencias.forEach(o => linha(['#' + o.numero, o.titulo, o.ativo, o.local, o.status], l)); } else par('');
  if (x.conteudo.medicoes) { pdf.moveDown(0.6).font('Helvetica-Bold').fontSize(10).text('Medições registradas'); par(x.conteudo.medicoes); }
  pdf.moveDown(0.6).font('Helvetica-Bold').fontSize(10).text('Observações do mês'); par(x.conteudo.observacoes);
  h(`${c.qar.length ? 5 : 4}. Pendências e recomendações`);
  pdf.font('Helvetica-Bold').fontSize(10).text('Pendências'); par(x.conteudo.pendencias, 'Sem pendências registradas.');
  pdf.moveDown(0.5).font('Helvetica-Bold').fontSize(10).text('Recomendações'); par(x.conteudo.recomendacoes, 'Sem recomendações registradas.');
  // assinatura
  if (pdf.y > 640) pdf.addPage(); pdf.moveDown(3);
  const ya = pdf.y; pdf.moveTo(50, ya).lineTo(270, ya).strokeColor('#000').lineWidth(0.7).stroke(); pdf.moveTo(310, ya).lineTo(50 + W, ya).stroke();
  pdf.font('Helvetica').fontSize(9).fillColor('#000').text(`${c.rt.nome || 'Responsável técnico'}${c.rt.registro ? ' · ' + c.rt.registro : ''}`, 50, ya + 4, { width: 220 }).text(`Cliente: ${c.nome}`, 310, ya + 4, { width: W - 260 });
  const n = pdf.bufferedPageRange(); for (let i = n.start; i < n.start + n.count; i++) { pdf.switchToPage(i); pdf.fontSize(8).fillColor('#888').text(`PMOC ${c.nome} · ${x.ref} · Revisão ${x.rev} · Página ${i + 1} de ${n.count}`, 50, 800, { width: W, align: 'center', lineBreak: false }); }
  pdf.end(); await fim;
  return { buffer: Buffer.concat(parts), nome: `PMOC-${c.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40)}-${x.ref}-rev${x.rev}.pdf` };
}

// ----- envio (Resend com anexo, se houver chave; senão registro manual do envio)
async function emailComAnexo(para, assunto, texto, anexo) {
  const chave = process.env.RESEND_API_KEY, de = process.env.EMAIL_REMETENTE;
  if (!chave || !de) return false;
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: de, to: [para], subject: assunto, text: texto, attachments: [{ filename: anexo.nome, content: anexo.buffer.toString('base64') }] }), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw erro('O e-mail não foi aceito pelo provedor. Baixe o PDF e use "Registrar envio manual".', 502);
  return true;
}
async function enviar(u, id, { reenviar = false, manual = false, para = '' } = {}) {
  exigirEnviar(u);
  const d0 = await lojaD.ler(), x0 = achar(d0, id);
  if (!['finalizado', 'enviado'].includes(x0.status)) throw erro('Finalize o PMOC antes de enviar.', 409);
  if (x0.envios.length && !reenviar) throw erro('Este PMOC já foi enviado. Confirme o reenvio para enviar de novo.', 409);
  if (x0.substituido_por) throw erro('Existe revisão mais nova deste PMOC. Envie a revisão atual.', 409);
  const dest = txt(para, 120).toLowerCase() || x0.cliente.email;
  if (!manual && (!dest || !emailOk(dest))) throw erro('Informe um e-mail válido do cliente para enviar.');
  let modo = 'manual';
  if (!manual) {
    const pdf = await gerarPdf(id);
    const ok = await emailComAnexo(dest, `PMOC ${x0.cliente.nome} — ${x0.ref}`, `Segue em anexo o PMOC de ${x0.cliente.nome}, referência ${x0.ref}, revisão ${x0.rev}.`, pdf);
    if (!ok) throw erro('O envio automático de e-mail não está ativo. Baixe o PDF e use "Registrar envio manual".', 409);
    modo = 'e-mail';
  }
  let out;
  await lojaD.alterar(d => {
    const x = achar(d, id);
    if (x.envios.length && !reenviar) throw erro('Este PMOC já foi enviado.', 409);
    x.envios.unshift({ em: new Date().toISOString(), por: login(u), para: dest || '', modo, reenvio: x.envios.length > 0 });
    x.status = 'enviado'; registrar(x, u, `${x.envios[0].reenvio ? 'reenviou' : 'enviou'} (${modo})${dest ? ' para ' + dest : ''}`); out = x;
  });
  return vista(out);
}
async function marcarEnviadoLote(u, ids) {
  exigirEnviar(u);
  if (!Array.isArray(ids) || !ids.length) throw erro('Selecione ao menos um PMOC.');
  if (ids.length > MAX_LOTE) throw erro(`Máximo de ${MAX_LOTE} por vez.`);
  const ok = [], falhas = [];
  for (const id of [...new Set(ids)]) { try { await enviar(u, String(id), { manual: true }); ok.push(id); } catch (e) { falhas.push({ id, motivo: e.message }); } }
  return { alterados: ok.length, ids: ok, falhas };
}

// ----- controle mensal
function situacao(doc, c, ref, hoje) {
  const [a, m] = ref.split('-').map(Number), prazo = new Date(Date.UTC(a, m - 1, c.diaEnvio || 10));
  const dias = Math.floor((prazo - Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate())) / 86400000);
  if (doc && doc.status === 'enviado') return { grupo: 'enviado', alerta: '' };
  const alerta = dias < 0 ? 'atrasado' : dias <= 3 ? 'vencendo' : '';
  return { grupo: doc && doc.status === 'finalizado' ? 'finalizado' : 'pendente', alerta, prazo: prazo.toISOString().slice(0, 10) };
}
async function listar(u, q = {}, hoje = new Date()) {
  const ref = refOk(q.ref) ? q.ref : `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, '0')}`;
  const [cs, dd] = [await listarClientes(), await lojaD.ler()];
  const ult = new Map(); dd.docs.filter(x => x.ref === ref).forEach(x => { const o = ult.get(x.clienteId); if (!o || x.rev > o.rev) ult.set(x.clienteId, x); });
  const linhas = cs.filter(c => !c.inativo).map(c => { const doc = ult.get(c.id) || null, s = situacao(doc, c, ref, hoje);
    return { clienteId: c.id, cliente: c.nome, rt: c.rt.nome, diaEnvio: c.diaEnvio, docId: doc ? doc.id : null, rev: doc ? doc.rev : null, status: doc ? doc.status : 'sem_documento',
      ultimoEnvio: doc && doc.envios[0] ? doc.envios[0] : null, ...s, prazo: s.prazo || '' }; });
  const busca = String(q.q || '').toLowerCase();
  const filtradas = linhas.filter(l => (!q.status || l.status === q.status) && (!q.cliente || l.clienteId === q.cliente) && (!busca || l.cliente.toLowerCase().includes(busca))
    && (!q.rt || l.rt.toLowerCase().includes(String(q.rt).toLowerCase())) && (!q.alerta || l.alerta === q.alerta));
  const ind = { pendentes: linhas.filter(l => l.grupo === 'pendente').length, finalizados: linhas.filter(l => l.grupo === 'finalizado').length,
    enviados: linhas.filter(l => l.grupo === 'enviado').length, atrasados: linhas.filter(l => l.alerta === 'atrasado').length };
  return { ref, emailAtivo: !!(process.env.RESEND_API_KEY && process.env.EMAIL_REMETENTE), indicadores: ind, linhas: filtradas, pode: { editar: podeEditar(u), enviar: podeEnviar(u) }, maxLote: MAX_LOTE };
}
async function historicoCliente(clienteId) {
  const d = await lojaD.ler();
  return d.docs.filter(x => x.clienteId === clienteId).sort((a, b) => b.ref.localeCompare(a.ref) || b.rev - a.rev)
    .map(x => ({ id: x.id, ref: x.ref, rev: x.rev, status: x.status, envios: x.envios }));
}

module.exports = { alterarClientes, aplicarEtiqueta, criarAtivoDaEtiqueta, situacaoCliente, podeEditar, cargaEmMassa, mesclarCarga, contratosHub, atualizarAtivo, salvarCliente, listarClientes, importarAtivos, criarRascunho, gerarLote, obter, salvar, mudarStatus, gerarPdf, enviar, marcarEnviadoLote, listar, historicoCliente, avisos, MAX_LOTE };
