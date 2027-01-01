// CTA › PCs (pedidos de compra) ligadas ao contrato OFICIAL da base única. Fonte única para todo o sistema (Team, Hub, CTA Supply e CyberBot).
// Regras do dono: a PC é controle interno da Arpol; uma PC pertence a UM contrato (mesma PC em outro contrato = conflito, sem vínculo automático);
// exceção: uma PC pode valer para DOIS contratos, só quando o administrador confirma (com motivo). O número só o administrador altera (com motivo e histórico).
// Adicionar / mudar situação / remover vínculo: só supervisor do contrato, coordenador do contrato ou administrador (conferido no servidor).
// Nenhum dado real aqui: nomes e números chegam em tempo de execução.
const crypto = require('crypto');
const perfis = require('./perfis');

const STATUS = ['Aberta', 'Em execução', 'Aguardando material', 'Concluída', 'Cancelada'];
const K = s => String(s || '').toLowerCase();
const limpo = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
const igual = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const semAc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const loja = perfis.criarLoja('pcs-contratos', () => ({ versao: 0, pcs: {}, conflitos: [], historico: [] }));
const lojaBase = perfis.criarLoja('base-unica', () => ({ versao: 0, contratos: [], redirecionamentos: {}, aplicacoes: [], copias: [], restauracoes: [], historico: [] }));

// "PC 0901248/21" e "901248/21" são a mesma PC: a chave só tem os algarismos (sem zeros à esquerda)
const chavePC = n => String(n || '').replace(/\D/g, '').replace(/^0+/, '');
const numeroLimpo = n => limpo(String(n || '').replace(/^\s*pc[\s\-_.:]*/i, ''), 30);
const erro = (msg, codigo = 400) => Object.assign(new Error(msg), { codigo });

// ---------- contratos oficiais (base única) ----------
async function oficiais() {
  const b = await lojaBase.lerFresco(), redir = b.redirecionamentos || {};
  return (b.contratos || []).filter(c => c && c.id && !c.absorvidoPor && !redir[c.id]);
}
// nome do contrato oficial a partir de qualquer ID (segue a fusão: o ID de um contrato absorvido leva ao que permanece)
async function mapaNomes() {
  const b = await lojaBase.lerFresco(), redir = b.redirecionamentos || {}, todos = new Map((b.contratos || []).map(c => [c.id, c]));
  const resolver = id => { let x = id, n = 0; while (redir[x] && n++ < 6) x = redir[x]; return x; };
  return { resolver, nome: id => (todos.get(resolver(id)) || {}).nome || '' };
}
const porId = lista => new Map(lista.map(c => [c.id, c]));
// quem responde pelo contrato: supervisor(es) e coordenador; o administrador responde por todos
const podeGerir = (usuario, o) => !!usuario && !!o && (usuario.nivel === 'admin' || (o.supervisores || []).some(s => K(s) === K(usuario.usuario)) || (!!o.coordenador && K(o.coordenador) === K(usuario.usuario)));
const veContrato = (usuario, o) => podeGerir(usuario, o) || (o.equipe || []).some(e => e.usuario && K(e.usuario) === K(usuario.usuario));

const vazia = () => ({ versao: 0, pcs: {}, conflitos: [], historico: [] });
const marca = (h, por, acao, pc, antes, depois, extra = {}) => h.push({ quando: new Date().toISOString(), por, acao, pc, antes: antes ?? null, depois: depois ?? null, ...extra });
const doisContratos = p => (p.contratos || []).length > 1;
const achar = (d, ref) => { const r = String(ref || ''); return d.pcs[r] || Object.values(d.pcs).find(p => p.supplyId === r || p.chave === chavePC(r)) || null; };

// visão de uma PC para quem consulta
function vista(p, mapa, usuario) {
  const cs = (p.contratos || []).map(id => ({ id, nome: (mapa.get(id) || {}).nome || id, pode: podeGerir(usuario, mapa.get(id)) }));
  return { id: p.id, numero: p.numero, descricao: p.descricao || '', status: p.status || 'Aberta', contratos: cs, dupla: doisContratos(p), pendente: !cs.length,
    criadoPor: p.criadoPor || '', criadoEm: p.criadoEm || '', origem: p.origem || '', supplyId: p.supplyId || '',
    pode: usuario.nivel === 'admin' || cs.some(c => c.pode) || (!cs.length && K(p.criadoPor) === K(usuario.usuario)) };
}

async function listar(usuario) {
  const [d, of] = await Promise.all([loja.lerFresco(), oficiais()]), mapa = porId(of);
  return { versao: d.versao || 0, status: STATUS,
    pcs: Object.values(d.pcs).map(p => vista(p, mapa, usuario)).sort((a, b) => a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true })),
    contratos: of.map(o => ({ id: o.id, nome: o.nome, pode: podeGerir(usuario, o) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    admin: usuario.nivel === 'admin', ...(usuario.nivel === 'admin' ? { conflitos: d.conflitos } : {}) };
}
// PCs de cada contrato oficial (para o cartão do contrato); chave: ID oficial ("t:…" ou "p:…")
async function doContrato(usuario, ids) {
  const d = await loja.lerFresco(), of = await oficiais(), mapa = porId(of), saida = {};
  for (const id of ids) saida[id] = Object.values(d.pcs).filter(p => (p.contratos || []).includes(id)).map(p => vista(p, mapa, usuario));
  return saida;
}

// acrescenta "pcs" e "podePcs" a cada contrato de uma lista (cartões do Team e do Hub); idDe(c) devolve o ID oficial
async function anexar(usuario, itens, idDe) {
  const d = await loja.lerFresco(), mapa = porId(await oficiais()), nomes = await mapaNomes(), todas = Object.values(d.pcs);
  for (const c of itens) { const oid = nomes.resolver(idDe(c));
    c.pcs = todas.filter(p => (p.contratos || []).some(x => nomes.resolver(x) === oid)).map(p => vista(p, mapa, usuario)).sort((a, b) => a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true }));
    c.podePcs = podeGerir(usuario, mapa.get(oid)); }
  return itens;
}

// ---------- criar / vincular / editar ----------
async function criar(dados, usuario, { origem = 'manual', supplyId = '' } = {}) {
  const numero = numeroLimpo(dados.numero), chave = chavePC(numero);
  if (!chave) throw erro('Informe o número da PC.');
  const of = await oficiais(), mapa = porId(of), alvo = [...new Set([].concat(dados.contratos || (dados.contrato ? [dados.contrato] : [])).filter(Boolean))];
  if (alvo.length > 1) throw erro('Uma PC pertence a um contrato só. Quando vale para dois, o administrador confirma em "PC em dois contratos".');
  for (const id of alvo) { const o = mapa.get(id); if (!o) throw erro('Contrato não encontrado na base única.'); if (!podeGerir(usuario, o)) throw erro(`Você não é supervisor nem coordenador de "${o.nome}": a PC ficará como pendência para o supervisor ligar.`, 403); }
  let dup = null;
  await loja.alterar(d => {
    const ja = Object.values(d.pcs).find(p => p.chave === chave);
    if (ja) {
      if (alvo.length && (ja.contratos || []).length && !ja.contratos.includes(alvo[0])) { d.conflitos.push({ quando: new Date().toISOString(), por: usuario.usuario, pc: ja.numero, contratoTentado: alvo[0], contratoAtual: ja.contratos }); marca(d.historico, usuario.usuario, 'conflito', ja.id, ja.contratos, alvo[0]); d.versao = (d.versao || 0) + 1; dup = { conflito: true, ja }; return; }
      dup = { ja }; return;
    }
    const id = 'pc-' + chave + '-' + crypto.randomBytes(2).toString('hex');
    const p = { id, numero, chave, contratos: alvo, descricao: limpo(dados.descricao, 80), status: STATUS.includes(dados.status) ? dados.status : 'Aberta', criadoPor: usuario.usuario, criadoEm: new Date().toISOString(), origem };
    if (supplyId) p.supplyId = supplyId;
    d.pcs[id] = p; marca(d.historico, usuario.usuario, 'criar', id, null, { numero, contratos: alvo, origem }); d.versao = (d.versao || 0) + 1; dup = { nova: p };
  });
  if (dup.conflito) throw erro(`A PC ${dup.ja.numero} já pertence a outro contrato. Nada foi ligado; o administrador foi avisado do conflito.`, 409);
  if (dup.ja) {
    if (alvo.length && !(dup.ja.contratos || []).length) return vincular(dup.ja.id, alvo[0], usuario);   // PC que estava como pendência ganha o contrato
    return { ok: true, jaExistia: true, pc: dup.ja };
  }
  return { ok: true, pc: dup.nova };
}

async function vincular(ref, contratoId, usuario) {
  const mapa = porId(await oficiais()), o = mapa.get(contratoId);
  if (!o) throw erro('Contrato não encontrado na base única.');
  if (!podeGerir(usuario, o)) throw erro(`Só o supervisor, o coordenador de "${o.nome}" ou o administrador ligam uma PC a este contrato.`, 403);
  let conflito = null, res;
  await loja.alterar(d => {
    const p = achar(d, ref); if (!p) throw erro('PC não encontrada.', 404);
    if (p.contratos.includes(contratoId)) { res = p; return; }
    if (p.contratos.length) { conflito = p; d.conflitos.push({ quando: new Date().toISOString(), por: usuario.usuario, pc: p.numero, contratoTentado: contratoId, contratoAtual: [...p.contratos] }); marca(d.historico, usuario.usuario, 'conflito', p.id, p.contratos, contratoId); d.versao = (d.versao || 0) + 1; return; }
    marca(d.historico, usuario.usuario, 'vincular', p.id, p.contratos, [contratoId]); p.contratos = [contratoId]; d.versao = (d.versao || 0) + 1; res = p;
  });
  if (conflito) throw erro(`A PC ${conflito.numero} já pertence a outro contrato. Nada foi ligado; o administrador foi avisado do conflito.`, 409);
  return { ok: true, pc: res };
}
async function desvincular(ref, contratoId, usuario) {
  const mapa = porId(await oficiais()), o = mapa.get(contratoId);
  if (o && !podeGerir(usuario, o)) throw erro('Só o supervisor, o coordenador do contrato ou o administrador removem este vínculo.', 403);
  if (!o && usuario.nivel !== 'admin') throw erro('Contrato não encontrado na base única.');
  let res;
  await loja.alterar(d => { const p = achar(d, ref); if (!p) throw erro('PC não encontrada.', 404); if (!p.contratos.includes(contratoId)) throw erro('Esta PC não está ligada a esse contrato.');
    marca(d.historico, usuario.usuario, 'desvincular', p.id, [...p.contratos], p.contratos.filter(x => x !== contratoId)); p.contratos = p.contratos.filter(x => x !== contratoId); d.versao = (d.versao || 0) + 1; res = p; });
  return { ok: true, pc: res };
}
// situação e descrição curta: quem responde pelo contrato (ou, na pendência, quem a informou) e o administrador
async function editar(ref, campos, usuario) {
  const mapa = porId(await oficiais()); let res;
  await loja.alterar(d => {
    const p = achar(d, ref); if (!p) throw erro('PC não encontrada.', 404);
    const pode = usuario.nivel === 'admin' || p.contratos.some(id => podeGerir(usuario, mapa.get(id))) || (!p.contratos.length && K(p.criadoPor) === K(usuario.usuario));
    if (!pode) throw erro('Só o supervisor, o coordenador do contrato ou o administrador alteram esta PC.', 403);
    const antes = { status: p.status, descricao: p.descricao };
    if (campos.status !== undefined) { if (!STATUS.includes(campos.status)) throw erro('Situação inválida.'); p.status = campos.status; }
    if (campos.descricao !== undefined) p.descricao = limpo(campos.descricao, 80);
    if (!igual(antes, { status: p.status, descricao: p.descricao })) { marca(d.historico, usuario.usuario, 'editar', p.id, antes, { status: p.status, descricao: p.descricao }); d.versao = (d.versao || 0) + 1; }
    res = p; });
  return { ok: true, pc: res };
}
async function alterarNumero(ref, novo, motivo, usuario) {
  if (usuario.nivel !== 'admin') throw erro('O número da PC é controle interno: só o CTA Administrador altera.', 403);
  const n = numeroLimpo(novo), chave = chavePC(n), m = limpo(motivo, 200);
  if (!chave) throw erro('Informe o novo número.'); if (m.length < 5) throw erro('Escreva o motivo da alteração do número.');
  let res;
  await loja.alterar(d => { const p = achar(d, ref); if (!p) throw erro('PC não encontrada.', 404);
    if (Object.values(d.pcs).some(x => x.id !== p.id && x.chave === chave)) throw erro('Já existe outra PC com esse número.');
    marca(d.historico, usuario.usuario, 'numero', p.id, p.numero, n, { motivo: m }); p.numero = n; p.chave = chave; d.versao = (d.versao || 0) + 1; res = p; });
  return { ok: true, pc: res };
}
// PC que vale para dois contratos (ex.: um prédio dividido): decisão do administrador, com motivo
async function confirmarDupla(ref, contratos, motivo, usuario) {
  if (usuario.nivel !== 'admin') throw erro('Só o CTA Administrador confirma uma PC em dois contratos.', 403);
  const ids = [...new Set([].concat(contratos || []))], m = limpo(motivo, 200), mapa = porId(await oficiais());
  if (ids.length !== 2 || ids.some(i => !mapa.has(i))) throw erro('Escolha exatamente dois contratos da base única.'); if (m.length < 5) throw erro('Escreva o motivo.');
  let res;
  await loja.alterar(d => { const p = achar(d, ref); if (!p) throw erro('PC não encontrada.', 404);
    marca(d.historico, usuario.usuario, 'dupla', p.id, [...p.contratos], ids, { motivo: m }); p.contratos = ids; p.duplaConfirmadaPor = usuario.usuario; d.versao = (d.versao || 0) + 1; res = p; });
  return { ok: true, pc: res };
}
// pendências para o supervisor: PCs sem contrato (cadastradas no Supply ou informadas) que ele ou o coordenador podem ligar
async function pendencias(usuario) {
  const l = await listar(usuario);
  return l.pcs.filter(p => p.pendente);
}

// ---------- leitura para o CyberBot / relatórios (respeita permissão) ----------
// admin vê tudo; os demais só veem PCs de contratos que coordenam, supervisionam ou em que estão alocados
async function consultar(termo, usuario) {
  const d = await loja.lerFresco(), of = await oficiais(), mapa = porId(of), t = chavePC(termo), txt = semAc(termo);
  const res = [];
  for (const p of Object.values(d.pcs)) {
    const cs = p.contratos.map(id => mapa.get(id)).filter(Boolean);
    const ok = usuario.nivel === 'admin' || cs.some(o => veContrato(usuario, o)) || (!cs.length && K(p.criadoPor) === K(usuario.usuario));
    if (!ok) continue;
    if (!((t && t.length >= 4 && p.chave.includes(t)) || (txt.length >= 3 && [p.descricao, ...cs.map(o => o.nome)].some(x => semAc(x).includes(txt))))) continue;
    res.push({ pc: p.numero, situacao: p.status, descricao: p.descricao || undefined, pendente: !cs.length || undefined,
      contratos: cs.map(o => ({ id: o.id, nome: o.nome, supervisores: o.supervisores || [], coordenador: o.coordenador || '' })) });
  }
  return res;
}

module.exports = { anexar, mapaNomes, STATUS, chavePC, numeroLimpo, oficiais, podeGerir, veContrato, listar, doContrato, criar, vincular, desvincular, editar, alterarNumero, confirmarDupla, pendencias, consultar, loja, lojaBase, achar, vazia, igual, canon };
