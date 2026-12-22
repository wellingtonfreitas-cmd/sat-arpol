// CTA Team: Supervisão (contratos e equipe), Coordenação (supervisores) e Gerência (coordenação).
// A hierarquia vem do "chefe imediato" de cada cadastro; cada pessoa vê a aba do próprio nível (administrador vê todas).
const auth = require('./auth');
const perfis = require('./perfis');

const ABAS = { admin: ['diretoria', 'gerencia', 'coordenacao', 'supervisao'], diretor: ['diretoria', 'gerencia', 'coordenacao', 'supervisao'], gerente: ['gerencia'], coordenador: ['coordenacao'], supervisor: ['supervisao'] };
const k = s => String(s || '').toLowerCase();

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
  const { contratos = [] } = await perfis.team.ler();
  return {
    eu: { usuario: usuario.usuario, nome: usuario.nome, nivel: usuario.nivel },
    abas: ABAS[usuario.nivel] || [],
    abasTeam: auth.abasTeam(usuario),
    campo: perfis.CAMPO,
    niveis: perfis.ROTULO,
    pessoas: visiveis,
    contratos: contratos.filter(c => admin || vis.has(k(c.supervisor))),
  };
}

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
    if (i >= 0 && !podeSup(d.contratos[i].supervisor)) throw new Error('Este contrato é de outra equipe.');
    if (dados.acao === 'apagar') { if (i < 0) throw new Error('Contrato não encontrado.'); d.contratos.splice(i, 1); return; }
    const nome = limpo(c.nome, 80);
    if (nome.length < 2) throw new Error('Informe o nome do contrato.');
    const sup = c.supervisor ? lista.find(p => k(p.usuario) === k(c.supervisor)) : (usuario.nivel === 'supervisor' ? lista.find(p => k(p.usuario) === k(usuario.usuario)) : null);
    if (!sup) throw new Error('Escolha o supervisor responsável pelo contrato.');
    if (!podeSup(sup.usuario)) throw new Error('Você só pode atribuir contratos à sua própria equipe.');
    const tecnicos = [...new Set((Array.isArray(c.tecnicos) ? c.tecnicos : []).map(t => (lista.find(p => k(p.usuario) === k(t)) || {}).usuario).filter(Boolean))];
    const novo = { id: i >= 0 ? d.contratos[i].id : 'c' + Date.now().toString(36), nome, cliente: limpo(c.cliente, 80), local: limpo(c.local, 120),
      supervisor: sup.usuario, tecnicos, obs: limpo(c.obs, 400), atualizadoPor: usuario.usuario, atualizadoEm: new Date().toISOString() };
    if (i >= 0) d.contratos[i] = novo; else d.contratos.push(novo);
  });
  return visao(usuario);
}

// CTA HUB › Contratos (somente leitura): supervisores visíveis para quem consulta e os contratos de cada um.
// Reaproveita os contratos do CTA Team (nada é cadastrado em dobro); quem edita continua sendo a Estrutura Operacional.
async function contratosHub(usuario) {
  const v = await visao(usuario), nome = new Map(v.pessoas.map(p => [k(p.usuario), p.nome]));
  const donos = new Set(v.contratos.map(c => k(c.supervisor)));
  const sups = v.pessoas.filter(p => p.nivel === 'supervisor' || donos.has(k(p.usuario)));
  const contratos = v.contratos.map(c => ({ id: c.id, nome: c.nome, cliente: c.cliente || '', local: c.local || '', supervisor: c.supervisor, obs: c.obs || '',
    tecnicos: (c.tecnicos || []).map(t => ({ usuario: t, nome: nome.get(k(t)) || t })), atualizadoPor: nome.get(k(c.atualizadoPor)) || c.atualizadoPor || '', atualizadoEm: c.atualizadoEm || '' }));
  const supervisores = sups.map(p => ({ usuario: p.usuario, nome: p.nome, celular: p.celular, qtd: contratos.filter(c => k(c.supervisor) === k(p.usuario)).length }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { supervisores, contratos };
}

module.exports = { visao, contrato, contratosHub };
