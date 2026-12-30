// Central de avisos do CTA: Reuniões e Chamados (CTA Team) e Cursos pela Arpol (Active Mind).
// Cada aviso vai para as pessoas escolhidas; o cartão do módulo pisca/vibra até cada uma marcar "Ciente".
//
// Níveis de alerta (do mais fraco ao mais forte):
//   verde    = chamado criticidade 2 (Mínimo)        — cartão pisca verde
//   amarelo  = chamado criticidade 1 (Regular), reunião, curso — cartão vibra/pisca amarelo
//   vermelho = chamado criticidade 0 (Crítico), reunião marcada por Diretor — cartão pisca vermelho
//   extremo  = Extrema urgência (só Diretor/Administrador) — vermelho/vermelho escuro + sirene na tela
const crypto = require('crypto');
const perfis = require('./perfis');
const auth = require('./auth');

const loja = perfis.criarLoja('avisos', () => ({ itens: [] }));
const k = s => String(s || '').toLowerCase();
const limpo = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const FORCA = { verde: 1, amarelo: 2, vermelho: 3, extremo: 4 };
const MODULO = { reuniao: 'field', chamado: 'field', curso: 'activemind', tst: 'tst', thermal: 'thermal' };
const CRITICIDADE = {
  '2': { nivel: 'verde', nome: 'Mínimo', texto: 'Programação e intervenção a médio prazo. Pequenos prejuízos à estética ou atividade programável, sem risco crítico; baixo ou nenhum comprometimento do equipamento ou sistema.' },
  '1': { nivel: 'amarelo', nome: 'Regular', texto: 'Programação e intervenção a curto prazo. Pode provocar perda de funcionalidade sem prejuízo à operação direta, perda pontual de desempenho (recuperável) e deterioração precoce; médio risco.' },
  '0': { nivel: 'vermelho', nome: 'Crítico', texto: 'Intervenção imediata. Risco de danos ao equipamento, à segurança das pessoas e/ou ao meio ambiente, perda excessiva de desempenho com possíveis paralisações, aumento de custo e risco elevado.' },
  'extremo': { nivel: 'extremo', nome: 'Extrema urgência', texto: 'Intervenção imediata, atenção máxima. Além dos riscos do nível Crítico, há pessoas influentes envolvidas na ocorrência: risco total.' },
};
const LIDERANCA = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'];
const podeCriar = u => LIDERANCA.includes(u.nivel);
const podeExtremo = u => u.nivel === 'diretor' || u.nivel === 'admin';
// mover na Matriz de Eisenhower / mudar o prazo: quem abriu, Diretor ou CTA Administrador
const podeMover = (a, u) => k(a.de.usuario) === k(u.usuario) || u.nivel === 'admin' || u.nivel === 'diretor';
const QUADS = ['q1', 'q2', 'q3', 'q4'];
const hojeBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const diaDe = iso => iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : '';
const amanhaBR = () => { const d = new Date(hojeBR() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

async function pessoas() {
  return (await auth.listarPublico()).filter(u => u.ativo && !u.bloqueado && u.nivel !== 'cliente')
    .map(u => ({ usuario: u.usuario, nome: u.nome || u.usuario, nivel: u.nivel }));
}

// Lembrete de curso: no dia anterior à data do curso, quem já tinha dado "Ciente" recebe de novo o alerta
const lembreteAtivo = a => a.tipo === 'curso' && a.quando && diaDe(a.quando) === amanhaBR();
function pendente(a, login) {
  const l = k(login);
  if (!a.para.some(p => k(p) === l) || a.encerrado) return false;
  // expira: reunião/curso um dia depois da data; chamado só quando encerrado
  if (a.quando && a.tipo !== 'chamado' && diaDe(a.quando) < hojeBR()) return false;
  if (!a.ciente[l]) return true;
  return lembreteAtivo(a) && !a.cienteLembrete?.[l];
}

function publico(a, u) {
  const l = k(u.usuario);
  return { id: a.id, tipo: a.tipo, modulo: a.modulo, nivel: a.nivel, criticidade: a.criticidade ?? null, criticidadeNome: a.criticidadeNome || '',
    titulo: a.titulo, texto: a.texto, local: a.local || '', quando: a.quando || '', organizador: a.organizador || '',
    de: a.de, criadoEm: a.criadoEm, encerrado: !!a.encerrado, encerradoEm: a.encerradoEm || null, encerradoPor: a.encerradoPor ? (a.nomes?.[k(a.encerradoPor)] || (k(a.encerradoPor) === k(a.de.usuario) ? a.de.nome : a.encerradoPor)) : '', lembrete: lembreteAtivo(a) && !!a.ciente[l],
    meu: k(a.de.usuario) === l, pendente: pendente(a, u.usuario),
    // Matriz de Eisenhower: quadrante escolhido à mão (vazio = automático) e quem pode mexer
    quadrante: a.quadrante || '', quadPor: a.quadPor || '', quadEm: a.quadEm || '', podeMover: a.tipo === 'chamado' && podeMover(a, u),
    // quem criou (ou administrador) vê a lista de participantes com o ✓ de ciente
    participantes: (k(a.de.usuario) === l || u.nivel === 'admin' || u.nivel === 'diretor')
      ? a.para.map(p => ({ usuario: p, nome: a.nomes?.[k(p)] || p, ciente: a.ciente[k(p)] || null })) : undefined,
    total: a.para.length, cientes: Object.keys(a.ciente).length };
}

async function listar(u) {
  const { itens = [] } = await loja.ler();
  const l = k(u.usuario);
  const meus = itens.filter(a => a.para.some(p => k(p) === l) || k(a.de.usuario) === l || u.nivel === 'admin' || u.nivel === 'diretor');
  return {
    itens: meus.sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 200).map(a => publico(a, u)),
    podeCriar: podeCriar(u), podeExtremo: podeExtremo(u), criticidades: CRITICIDADE,
    pessoas: podeCriar(u) ? await pessoas() : [],
  };
}

// Para a tela principal: o alerta mais forte pendente de cada módulo + a lista do que falta dar ciente
async function pendentes(u) {
  const { itens = [] } = await loja.ler();
  const lista = itens.filter(a => pendente(a, u.usuario));
  const porModulo = {};
  for (const a of lista) {
    const atual = porModulo[a.modulo] || { total: 0 };
    porModulo[a.modulo] = !atual.nivel || FORCA[a.nivel] > FORCA[atual.nivel] ? { nivel: a.nivel, titulo: a.titulo, total: atual.total + 1 } : { ...atual, total: atual.total + 1 };
  }
  return { porModulo, itens: lista.sort((a, b) => FORCA[b.nivel] - FORCA[a.nivel] || String(b.criadoEm).localeCompare(String(a.criadoEm))).map(a => publico(a, u)) };
}

async function acao(dados, u) {
  const a = String(dados.acao || '');
  if (a === 'ciente') {
    let ok = false;
    await loja.alterar(d => {
      const av = (d.itens || []).find(x => x.id === dados.id);
      if (!av || !av.para.some(p => k(p) === k(u.usuario))) return;
      const agora = new Date().toISOString();
      if (av.ciente[k(u.usuario)] && lembreteAtivo(av)) { av.cienteLembrete = av.cienteLembrete || {}; av.cienteLembrete[k(u.usuario)] = agora; }
      else av.ciente[k(u.usuario)] = agora;
      ok = true;
    });
    if (!ok) throw new Error('Aviso não encontrado.');
    return { ok: true };
  }
  if (a === 'encerrar') {
    await loja.alterar(d => {
      const av = (d.itens || []).find(x => x.id === dados.id);
      if (!av) throw new Error('Aviso não encontrado.');
      if (k(av.de.usuario) !== k(u.usuario) && u.nivel !== 'admin') throw new Error('Só quem criou (ou o administrador) pode encerrar.');
      av.encerrado = true; av.encerradoEm = new Date().toISOString(); av.encerradoPor = u.usuario;
    });
    return { ok: true };
  }
  if (a === 'quadrante' || a === 'prazo') {
    let ok = false;
    await loja.alterar(d => {
      const av = (d.itens || []).find(x => x.id === dados.id);
      if (!av || av.tipo !== 'chamado') throw new Error('Ação / Providência não encontrada.');
      if (!podeMover(av, u)) throw new Error('Só quem abriu, o Diretor ou o CTA Administrador pode mudar a prioridade.');
      if (av.encerrado) throw new Error('Esta ação / providência já foi encerrada.');
      if (a === 'quadrante') {
        const q = String(dados.quadrante || '');
        if (q && !QUADS.includes(q)) throw new Error('Quadrante inválido.');
        if (q) { av.quadrante = q; av.quadPor = u.nome || u.usuario; av.quadEm = new Date().toISOString(); }
        else { delete av.quadrante; delete av.quadPor; delete av.quadEm; }
      } else {
        const q = dados.quando ? new Date(dados.quando) : null;
        if (dados.quando && isNaN(q)) throw new Error('Data inválida.');
        av.quando = q ? q.toISOString() : '';
        delete av.quadrante; delete av.quadPor; delete av.quadEm;   // a matriz segue o prazo
      }
      ok = true;
    });
    return { ok };
  }
  // excluir o registro de um chamado/reunião ENCERRADO: só quem abriu ou o CTA Administrador
  if (a === 'apagar') {
    let achou = false;
    await loja.alterar(d => {
      const av = (d.itens || []).find(x => x.id === dados.id);
      if (!av) return;
      if (k(av.de.usuario) !== k(u.usuario) && u.nivel !== 'admin') throw new Error('Só quem abriu (ou o CTA Administrador) pode excluir este registro.');
      if (!av.encerrado) throw new Error('Encerre antes de excluir.');
      d.itens = d.itens.filter(x => x.id !== dados.id); achou = true;
    });
    if (!achou) throw new Error('Registro não encontrado.');
    return { ok: true };
  }
  if (a !== 'criar') throw new Error('Ação desconhecida.');

  const tipo = String(dados.tipo || '');
  if (!MODULO[tipo]) throw new Error('Tipo de aviso inválido.');
  if (!podeCriar(u)) throw new Error('Somente Supervisor ou acima na hierarquia.');
  const todos = await pessoas();
  const para = [...new Set((Array.isArray(dados.para) ? dados.para : []).map(x => (todos.find(p => k(p.usuario) === k(x)) || {}).usuario).filter(Boolean))]
    .filter(x => k(x) !== k(u.usuario) || tipo === 'curso');
  if (!para.length) throw new Error('Selecione pelo menos uma pessoa.');
  const titulo = limpo(dados.titulo, 120);
  if (titulo.length < 3) throw new Error('Informe o título.');
  const quando = dados.quando ? new Date(dados.quando) : null;
  if (dados.quando && isNaN(quando)) throw new Error('Data inválida.');
  if ((tipo === 'reuniao' || tipo === 'curso') && !quando) throw new Error('Informe a data e o horário.');

  let nivel = 'amarelo', crit = null;
  if (tipo === 'chamado') {
    crit = String(dados.criticidade ?? '');
    if (!CRITICIDADE[crit]) throw new Error('Escolha a criticidade da ação / providência.');
    if (crit === 'extremo' && !podeExtremo(u)) throw new Error('Somente Diretor pode abrir ação / providência de Extrema urgência.');
    nivel = CRITICIDADE[crit].nivel;
  } else if (tipo === 'reuniao' && u.nivel === 'diretor') nivel = 'vermelho'; // reunião da Diretoria: alerta máximo

  const nomes = Object.fromEntries(todos.filter(p => para.some(x => k(x) === k(p.usuario))).map(p => [k(p.usuario), p.nome]));
  const novo = { id: crypto.randomUUID(), tipo, modulo: MODULO[tipo], nivel, criticidade: crit, criticidadeNome: crit ? CRITICIDADE[crit].nome : '',
    titulo, texto: limpo(dados.texto, 1500), local: limpo(dados.local, 160), quando: quando ? quando.toISOString() : '',
    organizador: tipo === 'curso' ? (limpo(dados.organizador, 80) || u.nome || u.usuario) : '',
    de: { usuario: u.usuario, nome: u.nome || u.usuario, nivel: u.nivel }, para, nomes, ciente: {}, criadoEm: new Date().toISOString() };
  await loja.alterar(d => { d.itens = [...(d.itens || []), novo].slice(-500); });
  console.log(`[CTA] aviso ${tipo} (${nivel}) "${titulo}" de ${u.usuario} para ${para.length} pessoa(s)`);
  return { ok: true, aviso: publico(novo, u) };
}

// Aviso automático de um módulo (ex.: CTA TST): vai só para as pessoas indicadas e fica pendente até dar "Ciente"
async function notificar(tipo, { titulo, texto, para, de }) {
  const todos = await pessoas();
  const destino = [...new Set((para || []).map(k))].map(x => todos.find(p => k(p.usuario) === x)).filter(Boolean);
  if (!destino.length) return 0;
  const nomes = Object.fromEntries(destino.map(p => [k(p.usuario), p.nome]));
  const novo = { id: crypto.randomUUID(), tipo, modulo: MODULO[tipo], nivel: 'amarelo', criticidade: null, criticidadeNome: '', titulo: limpo(titulo, 120), texto: limpo(texto, 600),
    local: '', quando: '', organizador: '', de: { usuario: de?.usuario || '', nome: de?.nome || de?.usuario || 'CTA', nivel: de?.nivel || '' }, para: destino.map(p => p.usuario), nomes, ciente: {}, criadoEm: new Date().toISOString() };
  await loja.alterar(d => { d.itens = [...(d.itens || []), novo].slice(-500); });
  return destino.length;
}

module.exports = { listar, pendentes, acao, notificar, CRITICIDADE, podeCriar, loja };
