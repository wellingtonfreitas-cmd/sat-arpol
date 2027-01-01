// Estoque HVAC (CTA Supply): dados guardados no CTA e compartilhados com quem tem o CTA Supply.
// Mesmo formato do app original (coleções itens, pcs, locais, movimentos; cada registro é um objeto com id).
// PC: número, contrato(s), situação e descrição curta moram SÓ no cadastro de PCs do CTA (lib/pcs.js); aqui ficam apenas os dados de operação do Supply
// (local, responsável, datas, observação). A leitura devolve as duas partes juntas; a gravação separa de volta e confere a permissão no servidor.
const perfis = require('./perfis');
const pcs = require('./pcs');
const loja = perfis.criarLoja('estoque-hvac', () => ({ versao: 0, itens: {}, pcs: {}, locais: {}, movimentos: {} }));
const COLS = ['itens', 'pcs', 'locais', 'movimentos'];
const OPERACAO = ['local', 'responsavel', 'abertura', 'previsao', 'obs', 'encerrada', 'criado'];   // o que continua guardado no Supply
const IDENTIDADE = ['numero', 'status', 'descricao', 'contratos', 'contratoIds', 'regId', 'dupla', 'pendente', 'pode', 'semRegistro'];   // o que vem do cadastro de PCs (nunca duplicado aqui)

const lerBruto = () => loja.ler();
const regDe = (reg, p) => Object.values(reg.pcs || {}).find(r => r.supplyId === p.id || r.id === p.id) || Object.values(reg.pcs || {}).find(r => r.chave === pcs.chavePC(p.numero)) || null;

// PCs do Supply já com número, situação e contratos do cadastro de PCs (PC que só existe no cadastro também aparece, para receber lançamentos)
function sobrepor(d, reg, nomes, usuario, mapaOf) {
  const out = {}, usados = new Set();
  const cs = r => (r.contratos || []).map(id => ({ id, nome: nomes.nome(id) || id }));
  const pode = r => !!usuario && (usuario.nivel === 'admin' || (r.contratos || []).some(id => pcs.podeGerir(usuario, mapaOf.get(nomes.resolver(id)))) || (!(r.contratos || []).length && String(r.criadoPor || '').toLowerCase() === String(usuario.usuario || '').toLowerCase()));
  for (const p of Object.values(d.pcs || {})) {
    const r = regDe(reg, p);
    if (r) { usados.add(r.id); out[p.id] = { ...p, numero: r.numero, status: r.status || p.status || 'Aberta', descricao: r.descricao || p.descricao || '', contratos: cs(r), dupla: (r.contratos || []).length > 1, pendente: !(r.contratos || []).length, regId: r.id, pode: pode(r) }; }
    else out[p.id] = { ...p, contratos: [], pendente: true, semRegistro: true, pode: !!usuario };
  }
  for (const r of Object.values(reg.pcs || {})) if (!usados.has(r.id)) out[r.id] = { id: r.id, numero: r.numero, status: r.status || 'Aberta', descricao: r.descricao || '', contratos: cs(r), dupla: (r.contratos || []).length > 1, pendente: !(r.contratos || []).length, regId: r.id, criado: r.criadoEm, pode: pode(r) };
  return out;
}

async function ler(desde, usuario) {
  const [d, reg] = await Promise.all([loja.ler(), pcs.loja.ler()]);
  const versao = (d.versao || 0) + (reg.versao || 0);
  if (desde != null && Number(desde) === versao) return { versao, igual: true };
  const nomes = await pcs.mapaNomes(), mapaOf = new Map((await pcs.oficiais()).map(o => [o.id, o]));
  const contratos = {};
  for (const m of Object.values(d.movimentos || {})) if (m.contrato_id && !contratos[m.contrato_id]) contratos[m.contrato_id] = { nome: nomes.nome(m.contrato_id) || m.contrato_id };
  return { versao, ...Object.fromEntries(COLS.map(c => [c, d[c] || {}])), pcs: sobrepor(d, reg, nomes, usuario, mapaOf), contratos };
}

// PC que recebe/dá material no lançamento: a PC com dois contratos confirmados exige a escolha; a de um contrato só preenche sozinha; a sem contrato fica como pendência
async function conferirMovimentos(lista, d, reg, nomes) {
  for (const m of lista) {
    const chaves = [m.origem, m.destino].filter(k => typeof k === 'string' && k.startsWith('P:')).map(k => k.slice(2));
    if (!chaves.length) continue;
    const p = (d.pcs || {})[chaves[0]], r = p ? regDe(reg, p) : (reg.pcs || {})[chaves[0]] || Object.values(reg.pcs || {}).find(x => x.supplyId === chaves[0]);
    const ids = r ? (r.contratos || []) : [];
    if (ids.length > 1) {
      if (!m.contrato_id || !ids.some(i => nomes.resolver(i) === nomes.resolver(m.contrato_id))) throw new Error(`A PC ${r.numero} vale para dois contratos: escolha o contrato deste lançamento antes de gravar.`);
      m.contrato_id = ids.find(i => nomes.resolver(i) === nomes.resolver(m.contrato_id));
    } else if (ids.length === 1) { if (m.contrato_id && nomes.resolver(m.contrato_id) !== nomes.resolver(ids[0])) throw new Error(`A PC ${r.numero} pertence a outro contrato.`); m.contrato_id = ids[0]; }
    else delete m.contrato_id;   // PC sem contrato: o lançamento vale, mas a PC segue como pendência visível para o supervisor
  }
}

async function gravarPcs(lista, usuario) {
  if (!usuario) throw new Error('Usuário não identificado.');
  for (const o of lista) {
    const reg = await pcs.loja.lerFresco(), d = await loja.lerFresco();
    let r = regDe(reg, { id: o.id, numero: o.numero });
    const ligar = [].concat(o.contratoIds || []).filter(Boolean);
    if (!r) {
      const numero = pcs.numeroLimpo(o.numero); if (!pcs.chavePC(numero)) throw new Error('Informe o número da PC.');
      const novo = await pcs.criar({ numero, contratos: ligar.slice(0, 1), descricao: o.descricao, status: o.status }, usuario, { origem: 'supply', supplyId: o.id });
      r = novo.pc;
      if (novo.jaExistia) { /* a PC já existia no cadastro: o Supply só passa a apontar para ela */ }
      if (r.supplyId !== o.id && !r.supplyId) await pcs.loja.alterar(x => { if (x.pcs[r.id]) x.pcs[r.id].supplyId = o.id; });
    } else {
      if (o.numero !== undefined && pcs.chavePC(o.numero) !== r.chave) throw new Error('O número da PC é controle interno: só o CTA Administrador altera (em Contratos › PCs).');
      const mudou = {}; if (o.status !== undefined && o.status !== r.status) mudou.status = o.status; if (o.descricao !== undefined && String(o.descricao || '') !== String(r.descricao || '')) mudou.descricao = o.descricao;
      if (Object.keys(mudou).length) await pcs.editar(r.id, mudou, usuario);
      if (ligar.length && !(r.contratos || []).length) await pcs.vincular(r.id, ligar[0], usuario);
    }
    await loja.alterar(dd => { dd.pcs = dd.pcs || {}; const ant = dd.pcs[o.id] || {}, novo = { ...ant, id: o.id };
      for (const c of OPERACAO) if (o[c] !== undefined) novo[c] = o[c];
      for (const c of IDENTIDADE) delete novo[c]; dd.pcs[o.id] = novo; dd.versao = (dd.versao || 0) + 1; });
  }
  return { ok: true };
}

async function gravar({ col, objs }, usuario) {
  if (!COLS.includes(col)) throw new Error('Coleção inválida.');
  const lista = (Array.isArray(objs) ? objs : [objs]).filter(o => o && typeof o === 'object' && o.id);
  if (!lista.length) return { ok: true };
  if (col === 'pcs') { await gravarPcs(lista, usuario); const d = await loja.ler(); return { ok: true, versao: (d.versao || 0) + ((await pcs.loja.ler()).versao || 0) }; }
  if (col === 'movimentos') await conferirMovimentos(lista, await loja.lerFresco(), await pcs.loja.lerFresco(), await pcs.mapaNomes());
  let versao;
  await loja.alterar(d => { d[col] = d[col] || {}; for (const o of lista) d[col][String(o.id)] = o; versao = d.versao = (d.versao || 0) + 1; });
  return { ok: true, versao: versao + ((await pcs.loja.ler()).versao || 0) };
}
async function apagar({ col, id }, usuario) {
  if (!COLS.includes(col)) throw new Error('Coleção inválida.');
  if (col === 'pcs') {   // a PC é controle interno: só sai a pendência sem contrato; PC com contrato se encerra (Cancelada), não se apaga
    const reg = await pcs.loja.lerFresco(), r = regDe(reg, { id, numero: (await loja.lerFresco()).pcs?.[id]?.numero });
    if (r && (r.contratos || []).length) throw new Error('Esta PC está ligada a um contrato: mude a situação para Cancelada em vez de excluir.');
    if (r && usuario && usuario.nivel !== 'admin' && String(r.criadoPor).toLowerCase() !== String(usuario.usuario).toLowerCase()) throw new Error('Só quem cadastrou a PC ou o administrador a exclui.');
    if (r) await pcs.loja.alterar(d => { delete d.pcs[r.id]; d.historico.push({ quando: new Date().toISOString(), por: usuario ? usuario.usuario : '', acao: 'apagar', pc: r.id, antes: { numero: r.numero }, depois: null }); d.versao = (d.versao || 0) + 1; });
  }
  let versao;
  await loja.alterar(d => { if (d[col]) delete d[col][String(id)]; versao = d.versao = (d.versao || 0) + 1; });
  return { ok: true, versao: versao + ((await pcs.loja.ler()).versao || 0) };
}
module.exports = { ler, gravar, apagar, lerBruto, sobrepor, regDe };
