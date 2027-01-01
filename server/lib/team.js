// CTA Team: Supervisão (contratos e equipe), Coordenação (supervisores) e Gerência (coordenação).
// A hierarquia vem do "chefe imediato" de cada cadastro; cada pessoa vê a aba do próprio nível (administrador vê todas).
const auth = require('./auth');
const perfis = require('./perfis');
const fotos = require('./fotos');
const pcsLib = require('./pcs');

const ABAS = { admin: ['diretoria', 'gerencia', 'coordenacao', 'supervisao'], diretor: ['diretoria', 'gerencia', 'coordenacao', 'supervisao'], gerente: ['gerencia'], coordenador: ['coordenacao'], supervisor: ['supervisao'] };
const k = s => String(s || '').toLowerCase();
// quem responde pelo contrato: supervisor principal e, quando há, os demais supervisores (contrato dividido)
const donosDe = c => [c.supervisor, ...(Array.isArray(c.supervisores) ? c.supervisores : [])].filter(Boolean);

// Hierarquia vem só do cadastro de usuários (campo "superior"): o coordenador de um supervisor é o primeiro coordenador acima dele.
function coordenadorDe(gente, login) {
  const por = new Map(gente.map(p => [k(p.usuario), p])); let atual = por.get(k(login)); const visto = new Set();
  while (atual && !visto.has(k(atual.usuario))) { visto.add(k(atual.usuario)); const s = por.get(k(atual.superior)); if (!s) return null; if (s.nivel === 'coordenador') return s; atual = s; }
  return null;
}
// Pessoa de um contrato: guarda-se só o login; nome, nível e celular são sempre lidos do cadastro de usuários.
function pessoaDoCadastro(gente, p) {
  const x = p.usuario ? gente.find(g => k(g.usuario) === k(p.usuario)) : null;
  return { nome: x ? (x.nome || x.usuario) : p.nome, papel: p.papel, usuario: p.usuario || '', nivel: x ? x.nivel : '', celular: x ? x.celular || '' : '' };
}

async function pessoas() {
  return (await auth.listarPublico()).filter(u => u.ativo).map(u => ({ usuario: u.usuario, nome: u.nome || u.usuario, nivel: u.nivel, superior: u.superior || '', acessos: u.acessos || 0, ultimoAcesso: u.ultimoAcesso || '', celular: u.celular || '' }));
}
// Quem está abaixo de alguém (filhos, netos…)
function abaixoDe(lista, login) {
  const fora = new Set(), fila = [k(login)];
  while (fila.length) {
    const atual = fila.shift();
    for (const p of lista) if (k(p.superior) === atual && !fora.has(k(p.usuario)) && k(p.usuario) !== k(login)) { fora.add(k(p.usuario)); fila.push(k(p.usuario)); }
  }
  return fora;
}

async function visao(usuario) {
  const lista = await pessoas();
  const admin = usuario.nivel === 'admin';
  const abaixo = abaixoDe(lista, usuario.usuario);
  const visiveis = admin ? lista : lista.filter(p => k(p.usuario) === k(usuario.usuario) || abaixo.has(k(p.usuario)));
  const vis = new Set(visiveis.map(p => k(p.usuario)));
  const contratos = ((await perfis.team.ler()).contratos || []).filter(c => !c.absorvidoPor);   // contrato absorvido pela base única não aparece (fica guardado, com o vínculo para o oficial)
  const doUsuario = contratos.filter(c => admin || donosDe(c).some(x => vis.has(k(x))) || k(c.coordenador) === k(usuario.usuario) || (c.tecnicos || []).some(t => k(t) === k(usuario.usuario)));
  const comPcs = (await pcsLib.anexar(usuario, doUsuario.map(c => ({ ...c })), c => 't:' + c.id));   // PCs vêm do cadastro de PCs (nunca copiadas para o contrato)
  return {
    eu: { usuario: usuario.usuario, nome: usuario.nome, nivel: usuario.nivel },
    abas: ABAS[usuario.nivel] || [],
    abasTeam: auth.abasTeam(usuario),
    campo: perfis.CAMPO,
    niveis: perfis.ROTULO,
    pessoas: visiveis,
    contratos: comPcs,
  };
}

const emailCli = e => { e = limpo(e, 120).toLowerCase(); if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new Error('E-mail do cliente inválido.'); return e; };
const limpo = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
async function contrato(dados, usuario) {
  const lista = await pessoas();
  const admin = usuario.nivel === 'admin';
  const abaixo = abaixoDe(lista, usuario.usuario);
  const podeSup = sup => admin || k(sup) === k(usuario.usuario) || abaixo.has(k(sup));
  const c = dados.contrato || {};
  if (!admin && !['supervisor', 'coordenador', 'gerente', 'diretor'].includes(usuario.nivel)) throw new Error('Somente supervisão, coordenação, gerência ou administrador editam contratos.');
  await perfis.team.alterar(d => {
    d.contratos = d.contratos || [];
    const i = d.contratos.findIndex(x => x.id === c.id);
    if (i >= 0 && !donosDe(d.contratos[i]).some(podeSup)) throw new Error('Este contrato é de outra equipe.');   // qualquer um dos supervisores do contrato pode editar
    if (dados.acao === 'apagar') { if (i < 0) throw new Error('Contrato não encontrado.'); d.contratos.splice(i, 1); fotos.definir('ct-' + c.id, '').catch(() => {}); return; }
    const nome = limpo(c.nome, 80);
    if (nome.length < 2) throw new Error('Informe o nome do contrato.');
    // um ou mais supervisores: a lista vem completa da edição; sem lista, o supervisor principal muda e os demais são PRESERVADOS (nunca se apaga o segundo ao salvar)
    const atuais = i >= 0 ? donosDe(d.contratos[i]) : [];
    const pedidos = Array.isArray(c.supervisores) ? c.supervisores : c.supervisor ? [c.supervisor, ...atuais.filter(x => k(x) !== k(c.supervisor))] : (usuario.nivel === 'supervisor' ? [usuario.usuario, ...atuais.filter(x => k(x) !== k(usuario.usuario))] : []);
    const sups = [];
    for (const l of pedidos) { const p = lista.find(x => k(x.usuario) === k(l)) || (atuais.some(a => k(a) === k(l)) ? { usuario: atuais.find(a => k(a) === k(l)) } : null); if (p && !sups.some(x => k(x) === k(p.usuario))) sups.push(p.usuario); }
    if (!sups.length) throw new Error('Escolha o supervisor responsável pelo contrato.');
    for (const l of sups) if (!atuais.some(a => k(a) === k(l)) && !podeSup(l)) throw new Error('Você só pode atribuir contratos à sua própria equipe.');
    const tecnicos = [...new Set((Array.isArray(c.tecnicos) ? c.tecnicos : []).map(t => (lista.find(p => k(p.usuario) === k(t)) || {}).usuario).filter(Boolean))];
    const novo = { ...(i >= 0 ? d.contratos[i] : {}), id: i >= 0 ? d.contratos[i].id : 'c' + Date.now().toString(36), nome, cliente: limpo(c.cliente, 80), local: limpo(c.local, 120),
      supervisor: sups[0], supervisores: sups.slice(1), tecnicos, obs: limpo(c.obs, 400), contatoCliente: 'contatoCliente' in c ? limpo(c.contatoCliente, 120) : ((d.contratos[i] || {}).contatoCliente || ''), emailCliente: 'emailCliente' in c ? emailCli(c.emailCliente) : ((d.contratos[i] || {}).emailCliente || ''), atualizadoPor: usuario.usuario, atualizadoEm: new Date().toISOString() };
    if (i >= 0) d.contratos[i] = novo; else d.contratos.push(novo);
  });
  return visao(usuario);
}

// CTA HUB › Contratos (somente leitura): supervisores visíveis para quem consulta e os contratos de cada um.
// Reaproveita os contratos do CTA Team (nada é cadastrado em dobro); quem edita continua sendo a Estrutura Operacional.
async function contratosHub(usuario) {
  const v = await visao(usuario), todos = (await auth.listarPublico()).filter(u => u.ativo);
  const nome = new Map(todos.map(p => [k(p.usuario), p.nome || p.usuario])), idx = await fotos.indice(), admin = usuario.nivel === 'admin', abaixo = abaixoDe(await pessoas(), usuario.usuario);
  const podeEd = c => (admin || ['supervisor', 'coordenador', 'gerente', 'diretor'].includes(usuario.nivel)) && (admin || donosDe(c).some(s => k(s) === k(usuario.usuario) || abaixo.has(k(s))));
  const donos = new Set(v.contratos.map(c => k(c.supervisor)));
  const sups = v.pessoas.filter(p => p.nivel === 'supervisor' || donos.has(k(p.usuario)));
  const coord = c => todos.find(p => k(p.usuario) === k(c.coordenador)) || coordenadorDe(todos, donosDe(c)[0]) || null;   // coordenador gravado no contrato (base única / exceção aprovada) vale antes da hierarquia
  const contratos = v.contratos.flatMap(c => (donosDe(c).length ? donosDe(c) : [c.supervisor]).map(sup => ({ c, sup }))).map(({ c, sup }) => ({ id: c.id, nome: c.nome, cliente: c.cliente || '', local: c.local || '', supervisor: sup, obs: c.obs || '', coordenador: (coord(c) || {}).usuario || '', coordenadorNome: (coord(c) || {}).nome || '', gestao: c.gestao || null,
    pessoas: (c.pessoas || []).map(p => pessoaDoCadastro(todos, p)),
    supervisoresNomes: donosDe(c).map(u => nome.get(k(u)) || u),
    tecnicos: (c.tecnicos || []).map(t => ({ usuario: t, nome: nome.get(k(t)) || t })), atualizadoPor: nome.get(k(c.atualizadoPor)) || c.atualizadoPor || '', atualizadoEm: c.atualizadoEm || '', fotoV: idx['ct-' + c.id] || 0, podeEditar: podeEd(c) }));
  await pcsLib.anexar(usuario, contratos, c => 't:' + c.id);
  const supervisores = sups.map(p => ({ usuario: p.usuario, nome: p.nome, celular: p.celular, qtd: contratos.filter(c => k(c.supervisor) === k(p.usuario)).length }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { supervisores, contratos };
}

// Foto do contrato (quadro): mesma regra de quem pode editar o contrato. Guardada à parte para não pesar na estrutura do Team.
async function contratoVisivel(id, usuario) { return (await visao(usuario)).contratos.find(c => c.id === id) || null; }
async function fotoContrato(dados, usuario) {
  const c = await contratoVisivel(String(dados.id || ''), usuario);
  if (!c) throw new Error('Contrato não encontrado.');
  const lista = await pessoas(), admin = usuario.nivel === 'admin', abaixo = abaixoDe(lista, usuario.usuario);
  const pode = (admin || ['supervisor', 'coordenador', 'gerente', 'diretor'].includes(usuario.nivel)) && (admin || donosDe(c).some(s => k(s) === k(usuario.usuario) || abaixo.has(k(s))));
  if (!pode) throw new Error('Você não pode alterar a foto deste contrato.');
  return fotos.definir('ct-' + c.id, dados.img);
}
async function fotoContratoObter(id, usuario) { return (await contratoVisivel(String(id || ''), usuario)) ? fotos.obter('ct-' + id) : null; }

module.exports = { coordenadorDe, pessoaDoCadastro, donosDe, visao, contrato, contratosHub, fotoContrato, fotoContratoObter };
