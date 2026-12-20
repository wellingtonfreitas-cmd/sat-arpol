// CTA ARInspec: PMOC da Arpol. Cadastros (contratos, ativos e planos de checklist) feitos pelo administrador em planilhas,
// e visitas preenchidas pelo técnico. As permissões são conferidas aqui no servidor.
// Guarda: loja "arinspec" (cadastros) e uma loja "arinspec-v-<contrato>" por contrato (visitas, com fotos e assinaturas).
const perfis = require('./perfis');

const EDITORES = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'];
const VE_TUDO = ['admin', 'diretor', 'gerente', 'coordenador']; // acima do supervisor: veem e editam todos os contratos
const login = v => String(v || '').trim().toLowerCase();
const FREQ = ['M', 'B', 'T', 'S', 'A']; // mensal, bimestral, trimestral, semestral, anual

const cfg = perfis.criarLoja('arinspec', () => ({ contratos: [], ativos: [], planos: [], semeado: false }));
const lojasVisitas = {};
const lojaVisitas = cid => lojasVisitas[cid] || (lojasVisitas[cid] = perfis.criarLoja('arinspec-v-' + cid, () => ({ visitas: [] })));

const modoDe = u => (u.papel === 'admin' || EDITORES.includes(u.nivel)) ? 'edicao' : (u.nivel === 'cliente' ? 'leitura' : 'tecnico');
const txt = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const idOk = v => /^[a-z0-9-]{1,40}$/.test(String(v || ''));
const slug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

// ----- plano padrão (editável pelo administrador). Itens I1–I8 e medições seguem o modelo ARInspec; os demais vêm dos planos de atividades de uso comum -----
function planosPadrao() {
  const L = [];
  const add = (plano, cod, nome, freq, tipo = 'cn', un = '', ref = '', tol = '') => L.push({ plano, cod, nome, freq, tipo, un, ref, tol });
  // tensão trifásica de referência 380,00 V (editável por ativo e na planilha de planos); tolerância ±5 % a confirmar com o responsável técnico
  const tens = pl => ['R-S', 'S-T', 'R-T'].forEach(f => add(pl, 'V.' + f, 'Tensão entre fases ' + f, 'M', 'num', 'V', '380,00', '5'));
  const T = 'Split / Cassete / Piso-teto (ANVISA RE 09)';
  add(T, 'Corr.', 'Corrente elétrica', 'M', 'num', 'A', '', '10'); add(T, 'ΔT', 'Diferença de temperatura (retorno − insuflamento)', 'M', 'num', '°C');
  [['I1', 'Filtros de ar'], ['I2', 'Bandeja de condensado'], ['I3', 'Drenagem / bomba'], ['I4', 'Gabinete / grelhas'], ['I5', 'Isolamento térmico'], ['I6', 'Renovação de ar externo']].forEach(([c, n]) => add(T, c, n, 'M'));
  add(T, 'I7', 'Serpentinas', 'T'); add(T, 'I8', 'Elétrica / bornes', 'T');
  const F = 'Fan coil (ANVISA)';
  [['Limpeza e conservação do gabinete, moldura da serpentina e bandeja', 'M'], ['Limpeza das serpentinas e bandejas', 'M'], ['Operação dos controles de vazão', 'M'], ['Drenagem de água da bandeja', 'M'], ['Isolamento termoacústico', 'T'],
    ['Vedação dos anéis de fechamento do gabinete', 'T'], ['Tensão das correias', 'T'], ['Limpeza do gabinete, ventiladores (carcaça e rotor)', 'T'], ['Filtros: frestas e limpeza do elemento filtrante', 'M'], ['Inspeção e troca do elemento filtrante', 'S']]
    .forEach(([n, f], i) => add(F, 'F' + (i + 1), n, f));
  add(F, 'T.amb', 'Temperatura de insuflamento', 'M', 'num', '°C'); add(F, 'T.água', 'Temperatura da água gelada', 'M', 'num', '°C'); add(F, 'Corr.', 'Corrente elétrica', 'M', 'num', 'A', '', '10'); tens(F);
  const V = 'VRF/VRV: evaporadora';
  [['Limpeza geral do equipamento', 'M'], ['Limpeza de drenos e bandejas', 'M'], ['Vibrações e ruídos anormais', 'M'], ['Isolamento das tubulações', 'M'], ['Limpeza ou troca do filtro', 'M']].forEach(([n, f], i) => add(V, 'E' + (i + 1), n, f));
  add(V, 'T.ins', 'Temperatura de insuflamento', 'M', 'num', '°C'); add(V, 'T.amb', 'Temperatura ambiente', 'M', 'num', '°C');
  const C = 'VRF/VRV: condensadora';
  [['Limpeza geral do equipamento', 'M'], ['Vibrações e ruídos anormais', 'M'], ['Isolamento das tubulações', 'M'], ['Funcionamento dos motores ventiladores', 'M'], ['Sujeiras, corpos estranhos e obstruções no retorno de ar', 'M']].forEach(([n, f], i) => add(C, 'C' + (i + 1), n, f));
  add(C, 'Corr.', 'Corrente de entrada (média das fases)', 'M', 'num', 'A', '', '10'); tens(C); add(C, 'P.alta', 'Pressão de alta', 'M', 'num', 'psig'); add(C, 'P.baixa', 'Pressão de baixa', 'M', 'num', 'psig'); add(C, 'T.ext', 'Temperatura externa', 'M', 'num', '°C');
  const B = 'Bomba de água gelada';
  [['Ruídos e vibrações anormais', 'M'], ['Nível de óleo', 'M'], ['Limpeza externa', 'M'], ['Vazamentos em registros e válvulas', 'M'], ['Gaxetas e selos mecânicos', 'M'], ['Dreno', 'M'], ['Superaquecimento de cabos ou conectores', 'M'],
    ['Aquecimento do motor', 'M'], ['Limpeza dos filtros "Y"', 'T'], ['Alinhamento do conjunto motor/bomba', 'T'], ['Focos de oxidação', 'S']].forEach(([n, f], i) => add(B, 'B' + (i + 1), n, f));
  add(B, 'Corr.', 'Corrente elétrica (média das fases)', 'M', 'num', 'A', '', '10'); tens(B);
  const X = 'Chiller';
  [['Funções operando', 'M'], ['Obstruções na passagem de ar de condensação', 'M'], ['Limpeza externa dos condensadores', 'T'], ['Reaperto dos conectores elétricos', 'T'], ['Ruídos e vibrações', 'M'], ['Nível de óleo dos compressores', 'M'],
    ['Visor de líquido', 'M'], ['Resistência de aquecimento do cárter', 'M'], ['Termômetros e manômetros dos circuitos', 'M'], ['Dispositivos de proteção e acionamento', 'M'], ['Isolamento das tubulações', 'T'], ['Atuação do comando e controle de capacidade', 'M']]
    .forEach(([n, f], i) => add(X, 'H' + (i + 1), n, f));
  add(X, 'T.água', 'Temperatura da água gelada', 'M', 'num', '°C'); add(X, 'T.cond', 'Temperatura da água de condensação', 'M', 'num', '°C'); add(X, 'Setpoint', 'Setpoint', 'M', 'num', '°C'); add(X, 'Corr.', 'Corrente elétrica (média das fases)', 'M', 'num', 'A', '', '10'); tens(X);
  const E = 'Ventilador / exaustor';
  [['Ruídos anormais', 'M'], ['Limpeza de carcaça e motor', 'M'], ['Alinhamento de polias e eixos', 'T'], ['Tensionamento e estado das correias', 'T'], ['Filtros de ar', 'M'], ['Proteção e acionamento', 'T'], ['Rolamentos do motor e ventilador (engraxar)', 'S'], ['Lona flexível', 'T']]
    .forEach(([n, f], i) => add(E, 'V' + (i + 1), n, f));
  add(E, 'Corr.', 'Corrente elétrica (média das fases)', 'M', 'num', 'A', '', '10'); tens(E);
  const Q = 'Quadro elétrico';
  [['Limpeza interna e externa do quadro', 'T'], ['Reaperto dos bornes e conexões', 'S'], ['Estado de contatores, disjuntores e relés térmicos', 'T'], ['Identificação e fechamento / fixação das portas', 'T'], ['Sinais de aquecimento ou oxidação', 'M']]
    .forEach(([n, f], i) => add(Q, 'Q' + (i + 1), n, f));
  tens(Q);
  return L;
}

// Contrato de exemplo (dados fictícios iguais aos do modelo) para o administrador ver o app funcionando; pode ser apagado.
function semente() {
  const T = 'Split / Cassete / Piso-teto (ANVISA RE 09)', V = 'VRF/VRV: evaporadora', C = 'VRF/VRV: condensadora';
  const a = (tag, ambiente, tipo, capacidade, plano) => ({ id: 'ex-' + slug(tag), contrato: 'exemplo', tag, ambiente, tipo, capacidade, plano, ativo: true });
  return {
    contratos: [{ id: 'exemplo', cliente: '[Nome da Empresa / Condomínio / Unidade Corporativa]', cnpj: '00.000.000/0001-00', contrato: 'CT-2026-089', art: 'ART 28027230', endereco: '[Rua/Av., Número, Bairro, Cidade - UF, CEP]',
      gestor: '[Nome do Responsável Local]', engResp: '[Nome do Engenheiro Responsável]', crea: 'CREA-SP 000000000', tecnicos: '', ativo: true, demo: true }],
    ativos: [a('AC-01-ADM', 'Administração 2º Pav.', 'Cassete', '36k BTU', T), a('AC-02-REU', 'Sala de Reuniões 01', 'Hi-Wall', '24k BTU', T), a('AC-03-REC', 'Recepção Térreo', 'Piso-Teto', '48k BTU', T),
      a('AC-04-CPD', 'Sala Servidores / TI', 'Hi-Wall', '18k BTU', T), a('AC-05-DIR', 'Diretoria Executiva', 'Cassete', '24k BTU', T), a('AC-06-OPE', 'Salão Operacional A', 'VRF Evap.', '60k BTU', V),
      a('AC-07-OPE', 'Salão Operacional B', 'VRF Evap.', '60k BTU', V), a('CD-01-VRF', 'Cobertura / Casa Máq.', 'Cond. VRF', '20 HP', C)],
    planos: planosPadrao(), planosV: PLANOS_V, semeado: true,
  };
}

const PLANOS_V = 2;
// Planos já gravados só ganham itens novos (nunca perdem nem trocam nada do que o administrador editou)
function atualizarPlanos(d) {
  if ((d.planosV || 0) >= PLANOS_V) return;
  const tem = new Set(d.planos.map(i => i.plano + '|' + i.cod));
  for (const i of planosPadrao()) if (!tem.has(i.plano + '|' + i.cod)) d.planos.push(i);
  for (const i of d.planos) if (i.tipo === 'num' && i.un === 'A' && !i.tol) i.tol = '10';
  d.planosV = PLANOS_V;
}

async function garantirSemente() {
  const d = await cfg.ler();
  if (d.semeado && (d.planosV || 0) >= PLANOS_V) return d;
  await cfg.alterar(x => { if (!x.semeado) Object.assign(x, semente()); atualizarPlanos(x); });
  return cfg.ler();
}

const limparContrato = c => ({ id: idOk(c.id) ? c.id : slug(c.contrato || c.cliente) || ('c' + Date.now().toString(36)), cliente: txt(c.cliente, 140), cnpj: txt(c.cnpj, 24), contrato: txt(c.contrato, 60), art: txt(c.art, 60),
  endereco: txt(c.endereco, 200), gestor: txt(c.gestor, 100), engResp: txt(c.engResp, 100), crea: txt(c.crea, 40), tecnicos: txt(c.tecnicos, 300), supervisor: login(c.supervisor).slice(0, 60), clientes: txt(c.clientes, 300), origem: txt(c.origem, 60), ativo: c.ativo !== false && String(c.ativo).toLowerCase() !== 'não' && String(c.ativo).toLowerCase() !== 'nao', demo: !!c.demo });
const limparAtivo = a => ({ id: txt(a.id, 60) || '', contrato: txt(a.contrato, 40), tag: txt(a.tag, 40), ambiente: txt(a.ambiente, 100), tipo: txt(a.tipo, 60), capacidade: txt(a.capacidade, 40), plano: txt(a.plano, 80), serie: txt(a.serie, 40), tensao: txt(a.tensao, 10), corrente: txt(a.corrente, 10), origem: txt(a.origem, 60), ativo: a.ativo !== false && !/^n[aã]o$/i.test(String(a.ativo)) });
const limparItem = i => ({ plano: txt(i.plano, 80), cod: txt(i.cod, 16), nome: txt(i.nome, 140), freq: FREQ.includes(String(i.freq).toUpperCase()) ? String(i.freq).toUpperCase() : 'M', tipo: /^(n|m)/.test(String(i.tipo).toLowerCase()) ? 'num' : 'cn', un: txt(i.un, 10), ref: txt(i.ref, 20), tol: txt(i.tol, 6) });

// Quem está acima de quem: sobe pela cadeia de "superior imediato" cadastrada em Usuários
async function mapaSuperiores() {
  const m = {};
  for (const [k, p] of Object.entries(await perfis.todosPerfis())) if (p && p.superior) m[k] = login(p.superior);
  return m;
}
const chefes = (map, quem) => { const r = new Set(); let x = login(quem); for (let i = 0; i < 12 && map[x] && !r.has(map[x]); i++) { x = map[x]; r.add(x); } return r; };
const veTudo = u => u.papel === 'admin' || VE_TUDO.includes(u.nivel);
const ehSupervisor = u => u.nivel === 'supervisor';

// Contrato do supervisor: ele e a equipe dele (quem tem o supervisor na cadeia de chefia ou está na lista de técnicos);
// coordenador, gerente, diretor e administrador veem todos; cliente só os contratos em que está listado.
function visivel(u, c, map) {
  const modo = modoDe(u), eu = login(u.usuario);
  if (!c.ativo && modo !== 'edicao') return false;
  if (veTudo(u)) return true;
  const lista = String(c.tecnicos || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (modo === 'leitura') return String(c.clientes || '').toLowerCase().split(/[\s,;]+/).filter(Boolean).includes(eu);
  if (login(c.supervisor) === eu) return true;
  if (modo === 'edicao') return false; // outro supervisor
  if (lista.includes(eu)) return true;
  return !!c.supervisor && !lista.length && chefes(map, eu).has(login(c.supervisor));
}
const podeEditarContrato = (u, c) => veTudo(u) || (ehSupervisor(u) && login(c.supervisor) === login(u.usuario));

async function resumoVisitas(cid) {
  const d = await lojaVisitas(cid).ler();
  return (d.visitas || []).map(v => ({ id: v.id, contrato: v.contrato, lote: v.lote, mes: v.mes, ano: v.ano, data: v.data, status: v.status, tecnico: v.tecnico?.nome || '', atualizadoEm: v.atualizadoEm }))
    .sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm))).slice(0, 40);
}

async function carregar(u) {
  const d = await garantirSemente();
  const map = await mapaSuperiores();
  const contratos = d.contratos.filter(c => visivel(u, c, map));
  const ids = new Set(contratos.map(c => c.id));
  const visitas = [];
  for (const c of contratos) visitas.push(...await resumoVisitas(c.id));
  return { modo: modoDe(u), usuario: { login: u.usuario, nome: u.nome || u.usuario }, contratos, ativos: d.ativos.filter(a => ids.has(a.contrato) && (a.ativo || modoDe(u) === 'edicao')), planos: d.planos, visitas, editaPlanos: veTudo(u), editaTodos: veTudo(u), meus: contratos.filter(c => podeEditarContrato(u, c)).map(c => c.id) };
}

async function salvarCadastros(u, corpo) {
  if (modoDe(u) !== 'edicao') { const e = new Error('Só o modo edição (Supervisor ou acima) altera os cadastros.'); e.status = 403; throw e; }
  const todos = veTudo(u), eu = login(u.usuario);
  const contratos = (Array.isArray(corpo.contratos) ? corpo.contratos : []).slice(0, 300).map(limparContrato).filter(c => c.cliente || c.contrato);
  const aviso = [];
  const atual = await cfg.ler();
  const anterior = new Map(atual.contratos.map(c => [c.id, c]));
  if (!todos) {
    // supervisor: só mexe nos contratos dele; os novos passam a ser dele
    for (const c of contratos) {
      const ant = anterior.get(c.id);
      if (ant && !podeEditarContrato(u, ant)) { aviso.push(`Contrato ${c.contrato || c.cliente}: pertence a outro supervisor, não foi alterado.`); continue; }
      c.supervisor = eu;
    }
  }
  const vistos = new Set(); contratos.forEach(c => { while (vistos.has(c.id)) c.id += 'x'; vistos.add(c.id); });
  const suposto = new Set(Object.keys(await perfis.todosPerfis()));
  contratos.forEach(c => { if (c.supervisor && suposto.size && !suposto.has(c.supervisor)) aviso.push(`Contrato ${c.contrato || c.cliente}: supervisor "${c.supervisor}" não é um login cadastrado.`); });
  // o contrato de uma linha pode vir pelo id ou pelo nº do contrato (planilha)
  const porRef = new Map(); contratos.forEach(c => { porRef.set(c.id, c.id); if (c.contrato) porRef.set(c.contrato.toLowerCase(), c.id); });
  const planosEnviados = (Array.isArray(corpo.planos) ? corpo.planos : []).slice(0, 3000).map(limparItem).filter(i => i.plano && i.cod && i.nome);
  const planos = todos ? planosEnviados : atual.planos;
  if (!todos && JSON.stringify(planosEnviados) !== JSON.stringify(atual.planos)) aviso.push('Os planos de checklist são comuns a todos os contratos: só coordenador ou acima altera.');
  const nomesPlano = new Set(planos.map(p => p.plano));
  const idsAtivo = new Set();
  let ativos = (Array.isArray(corpo.ativos) ? corpo.ativos : []).slice(0, 5000).map(limparAtivo).filter(a => a.tag).map(a => {
    a.contrato = porRef.get(a.contrato) || porRef.get(a.contrato.toLowerCase()) || ''; if (!a.id || idsAtivo.has(a.id)) a.id = slug(a.contrato + '-' + a.tag) || ('a' + idsAtivo.size); idsAtivo.add(a.id); return a;
  }).filter(a => a.contrato);
  ativos.forEach(a => { if (a.plano && !nomesPlano.has(a.plano)) aviso.push(`O ativo ${a.tag} usa o plano "${a.plano}", que não existe na aba Planos.`); });
  let final = contratos, finalAtivos = ativos;
  if (!todos) {
    // o que o supervisor não enxerga fica exatamente como estava
    const meus = new Set(contratos.filter(c => { const ant = anterior.get(c.id); return !ant || podeEditarContrato(u, ant); }).map(c => c.id));
    const donos = new Set(atual.contratos.filter(c => podeEditarContrato(u, c)).map(c => c.id));
    const map = await mapaSuperiores();
    const invisiveis = atual.contratos.filter(c => !visivel(u, c, map) || (!donos.has(c.id)));
    const invis = new Set(invisiveis.map(c => c.id));
    final = [...invisiveis, ...contratos.filter(c => !invis.has(c.id) && meus.has(c.id))];
    finalAtivos = [...atual.ativos.filter(a => invis.has(a.contrato)), ...ativos.filter(a => !invis.has(a.contrato) && meus.has(a.contrato))];
    // contrato visível mas de outro: mantém como estava
    for (const c of atual.contratos) if (!final.some(x => x.id === c.id) && !donos.has(c.id)) { final.push(c); finalAtivos.push(...atual.ativos.filter(a => a.contrato === c.id)); }
  }
  await cfg.alterar(d => { d.contratos = final; d.ativos = finalAtivos; d.planos = planos; d.semeado = true; });
  return { ok: true, contratos: final.length, ativos: finalAtivos.length, itens: planos.length, avisos: aviso.slice(0, 20) };
}


// Tipo do equipamento no CTA HUB (implantação) → plano de checklist. Pode ser trocado depois na planilha de ativos.
const PLANO_DO_TIPO = [
  [/chiller/i, 'Chiller'], [/condensador.*vrf|vrf.*cond|condensadora/i, 'VRF/VRV: condensadora'], [/evaporador.*vrf|vrf.*evap|fancolete|fan-?coil?ete/i, 'VRF/VRV: evaporadora'],
  [/fancoil|fan coil|\buta\b/i, 'Fan coil (ANVISA)'], [/k7|cassete|cassette|split|hi-?wall|piso/i, 'Split / Cassete / Piso-teto (ANVISA RE 09)'],
  [/exaust|ventilador|coifa|cortina/i, 'Ventilador / exaustor'], [/quadro/i, 'Quadro elétrico'], [/bomba/i, 'Bomba de água gelada'],
];
const planoDoTipo = t => (PLANO_DO_TIPO.find(([rx]) => rx.test(String(t || ''))) || [])[1] || '';

// Traz os equipamentos de um projeto do CTA HUB para um contrato do ARInspec. Só acrescenta: TAG que já existe no contrato não é tocada.
async function importarProjeto(u, proj, supervisor) {
  if (modoDe(u) !== 'edicao') { const e = new Error('Só o modo edição (Supervisor ou acima) importa projetos.'); e.status = 403; throw e; }
  const idc = 'impl-' + slug(proj.id);
  const dados = proj.dados || {};
  const sup = veTudo(u) ? login(supervisor) : login(u.usuario);
  const lista = Array.isArray(dados.at) ? dados.at : [];
  return cfg.alterar(d => {
    let c = d.contratos.find(x => x.id === idc);
    if (c && !podeEditarContrato(u, c)) { const e = new Error('Este contrato pertence a outro supervisor.'); e.status = 403; throw e; }
    if (!c) { c = limparContrato({ id: idc, cliente: proj.nome, contrato: String(proj.nome || '').toUpperCase(), supervisor: sup, origem: 'hub:' + proj.id, ativo: true }); d.contratos.push(c); }
    else if (veTudo(u) && sup) c.supervisor = sup;
    const tags = new Set(d.ativos.filter(a => a.contrato === idc).map(a => a.tag.toLowerCase()));
    const ids = new Set(d.ativos.map(a => a.id));
    let novos = 0, semPlano = 0, semTag = 0, inativos = 0;
    for (const [pos, a] of lista.entries()) {
      const texto = [a.d, a.l, a.a, a.te].join(' ');
      const nome = txt(a.t) || txt(a.d, 40);
      if (!nome) continue;
      let tag = txt(a.t, 40);
      if (!tag) { semTag++; tag = txt(a.d, 28) + ' #' + (pos + 1); }
      if (tags.has(tag.toLowerCase())) continue;
      const naoExiste = /n[ãa]o instalad|n[ãa]o existe/i.test(texto);
      const plano = planoDoTipo(a.te);
      const x = limparAtivo({ contrato: idc, tag, ambiente: [a.p, a.l].filter(Boolean).join(' — '), tipo: a.te, capacidade: '', plano, ativo: !naoExiste, serie: a.s, origem: 'hub:' + proj.id });
      let id = slug(idc + '-' + tag) || ('a' + ids.size); while (ids.has(id)) id += 'x';
      x.id = id; ids.add(id); tags.add(tag.toLowerCase()); d.ativos.push(x);
      novos++; if (!plano) semPlano++; if (naoExiste) inativos++;
    }
    return { ok: true, contrato: idc, novos, semPlano, semTag, inativos, total: lista.length };
  });
}

const limparVisita = (v, ant, u) => {
  const o = {
    id: ant?.id || ('v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)), contrato: ant?.contrato || txt(v.contrato, 40), lote: ant?.lote || txt(v.lote, 30),
    mes: Math.min(12, Math.max(1, Number(v.mes) || 1)), ano: Number(v.ano) || new Date().getFullYear(), data: txt(v.data, 10), inicio: txt(v.inicio, 5), fim: txt(v.fim, 5),
    gps: v.gps && Number.isFinite(+v.gps.lat) ? { lat: +(+v.gps.lat).toFixed(5), lng: +(+v.gps.lng).toFixed(5) } : null,
    tecnico: ant?.tecnico || { login: u.usuario, nome: u.nome || u.usuario }, status: v.status === 'finalizada' ? 'finalizada' : 'andamento',
    resp: {}, nc: [], fotos: [], obs: {}, parecer: txt(v.parecer, 2000), nomeCli: txt(v.nomeCli, 100), docCli: txt(v.docCli, 40), nomeTec: txt(v.nomeTec, 100),
    assTec: /^data:image\/png;base64,/.test(v.assTec || '') && v.assTec.length < 250_000 ? v.assTec : '', assCli: /^data:image\/png;base64,/.test(v.assCli || '') && v.assCli.length < 250_000 ? v.assCli : '',
    validadoEm: txt(v.validadoEm, 30), criadoEm: ant?.criadoEm || new Date().toISOString(), atualizadoEm: new Date().toISOString(),
  };
  for (const [aid, itens] of Object.entries(v.resp && typeof v.resp === 'object' ? v.resp : {}).slice(0, 2000)) {
    if (!itens || typeof itens !== 'object') continue; o.resp[txt(aid, 60)] = {};
    for (const [cod, val] of Object.entries(itens).slice(0, 80)) o.resp[txt(aid, 60)][txt(cod, 16)] = txt(val, 20);
  }
  o.nc = (Array.isArray(v.nc) ? v.nc : []).slice(0, 500).map(n => ({ ativo: txt(n.ativo, 60), cod: txt(n.cod, 16), desc: txt(n.desc, 600), acao: txt(n.acao, 600), prio: ['BAIXA', 'MÉDIA', 'ALTA'].includes(n.prio) ? n.prio : 'MÉDIA' }));
  o.fotos = (Array.isArray(v.fotos) ? v.fotos : []).slice(0, 60).filter(f => /^data:image\/jpeg;base64,/.test(f.img || '') && f.img.length < 400_000)
    .map(f => ({ ativo: txt(f.ativo, 60), cod: txt(f.cod, 16), legenda: txt(f.legenda, 100), img: f.img }));
  for (const [aid, t] of Object.entries(v.obs && typeof v.obs === 'object' ? v.obs : {}).slice(0, 2000)) if (txt(t, 600)) o.obs[txt(aid, 60)] = txt(t, 600);
  return o;
};

async function salvarVisita(u, corpo) {
  const modo = modoDe(u);
  if (modo === 'leitura') { const e = new Error('Perfil Cliente: somente visualização.'); e.status = 403; throw e; }
  const dc = await cfg.ler();
  const c = dc.contratos.find(x => x.id === corpo.contrato || x.id === (corpo.visita && corpo.visita.contrato));
  const v = corpo.visita || {};
  const cid = c ? c.id : '';
  if (!c || !visivel(u, c, await mapaSuperiores())) { const e = new Error('Contrato não encontrado ou sem acesso.'); e.status = 403; throw e; }
  const loja = lojaVisitas(cid);
  return loja.alterar(d => {
    d.visitas = d.visitas || [];
    let ant = v.id ? d.visitas.find(x => x.id === v.id) : null;
    if (ant) {
      if (modo === 'tecnico' && ant.tecnico?.login !== u.usuario) { const e = new Error('Esta visita é de outro técnico.'); e.status = 403; throw e; }
      if (ant.status === 'finalizada' && modo !== 'edicao') { const e = new Error('Visita finalizada: só o modo edição pode reabrir.'); e.status = 403; throw e; }
    }
    const o = limparVisita({ ...v, contrato: cid }, ant, u);
    if (!ant) { const n = d.visitas.filter(x => x.ano === o.ano).length + 1; o.lote = `#${o.ano}-${String(n).padStart(4, '0')}-M`; d.visitas.push(o); }
    else Object.assign(ant, o);
    return { ok: true, visita: o };
  });
}

async function obterVisita(u, cid, id) {
  const dc = await cfg.ler();
  const c = dc.contratos.find(x => x.id === cid);
  if (!c || !visivel(u, c, await mapaSuperiores())) { const e = new Error('Contrato não encontrado ou sem acesso.'); e.status = 403; throw e; }
  const d = await lojaVisitas(cid).ler();
  const v = (d.visitas || []).find(x => x.id === id);
  if (!v) { const e = new Error('Visita não encontrada.'); e.status = 404; throw e; }
  if (modoDe(u) === 'tecnico' && v.tecnico?.login !== u.usuario && v.status !== 'finalizada') { const e = new Error('Esta visita é de outro técnico.'); e.status = 403; throw e; }
  if (modoDe(u) === 'leitura' && v.status !== 'finalizada') { const e = new Error('O cliente só vê relatórios finalizados.'); e.status = 403; throw e; }
  return { visita: v };
}

async function apagarVisita(u, cid, id) {
  if (modoDe(u) !== 'edicao') { const e = new Error('Só o modo edição apaga visitas.'); e.status = 403; throw e; }
  if (!idOk(cid)) { const e = new Error('Contrato inválido.'); e.status = 400; throw e; }
  await lojaVisitas(String(cid)).alterar(d => { d.visitas = (d.visitas || []).filter(x => x.id !== id); });
  return { ok: true };
}

module.exports = { importarProjeto, planoDoTipo, carregar, salvarCadastros, salvarVisita, obterVisita, apagarVisita, modoDe };
