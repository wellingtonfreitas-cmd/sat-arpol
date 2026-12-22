// Projetos (módulos) do CTA HUB: CTA CyberBot, CTA Screen, CTA Supply e os que o moderador criar.
// Ficam na tabela "projetos" do Supabase; sem a tabela, o HUB funciona com a lista padrão em memória.
const db = require('./db');
const { temApp } = require('./modulos');
const { ehModerador } = require('./admin');
// Módulos em desenvolvimento: só o login do dono (Administrador, ou o definido em CTA_MODERADOR), seja qual for o status.
// Para liberar a outras pessoas, retirar a chave desta lista.
const SO_DONO = new Set(['arinspec']);
const ehDono = u => !!u && u.nivel === 'admin' && String(u.usuario || '').toLowerCase() === String(process.env.CTA_MODERADOR || 'administrador').toLowerCase();

const STATUS = ['ativo', 'desenvolvimento', 'oculto'];
const AM_DESC = 'Ação, foco, inteligência e evolução constante.';
const AM_DESC_ANTIGA = 'Ação, produtividade e foco: inteligência a serviço da evolução constante.';
const TEAM_DESC = 'Supervisão, coordenação e gerência: contratos, equipes e hierarquia.';

const PADRAO = [
  { chave: 'cyberbot', nome: 'CTA CyberBot', descricao: 'Assistente técnico HVAC-R com On e Ona: conversa por voz, manuais e vídeos.', icone: '🤖', imagem: 'assets/projeto-cyberbot.jpg', cor: '#5ae1ff', status: 'ativo', ordem: 1, fixo: true },
  { chave: 'screen', nome: 'CTA Screen', descricao: 'Apresentações e relatórios técnicos: Relatório Técnico, Relatório Mensal, PowerPoint e PDF.', icone: '🖥️', imagem: 'assets/projeto-screen.jpg', cor: '#ffb020', status: 'ativo', ordem: 2, fixo: true },
  { chave: 'field', nome: 'CTA Team', descricao: 'Supervisão, coordenação e gerência: contratos, equipes e hierarquia.', icone: '👥', imagem: 'assets/projeto-team.jpg', cor: '#ff6b3d', status: 'ativo', ordem: 4, fixo: true },
  { chave: 'feedback', nome: 'CTA Feedback', descricao: 'Opiniões e sugestões de melhoria do CTA: envie a sua, apoie as dos colegas e acompanhe as respostas.', icone: '💬', imagem: 'assets/projeto-feedback.jpg', cor: '#4fc3ff', status: 'ativo', ordem: 5, fixo: true },
  { chave: 'activemind', nome: 'Active Mind', descricao: AM_DESC, icone: '🧠', imagem: 'assets/projeto-activemind.jpg', cor: '#e8b84a', status: 'ativo', ordem: 6, fixo: true },
  { chave: 'tst', nome: 'CTA TST', descricao: 'Treinamentos de Segurança do Trabalho: aulas EAD, avaliação final e certificado.', icone: '🦺', imagem: 'assets/projeto-tst.jpg', cor: '#f5b942', status: 'ativo', ordem: 7, fixo: true },
  { chave: 'arinspec', nome: 'CTA ARInspec', descricao: 'Ocorrências de campo: registro, edição, solução e inativação, individual ou em lote.', icone: '✅', imagem: 'assets/projeto-arinspec.jpg', cor: '#f5a623', status: 'oculto', ordem: 8, fixo: true },
  { chave: 'pmoc', nome: 'CTA PMOC', descricao: 'PMOC mensal dos clientes: plano, registros do mês, PDF e envio por e-mail, sem planilha.', icone: '📋', imagem: 'assets/projeto-pmoc.jpg', cor: '#4fd1c5', status: 'ativo', ordem: 9, fixo: true },
  { chave: 'supply', nome: 'CTA Supply', descricao: 'Ferramentas em estoque, com quem está cada uma e transferência por QR Code.', icone: '📦', imagem: 'assets/projeto-supply.jpg', cor: '#33e08a', status: 'ativo', ordem: 3, fixo: true },
];

let memoria = PADRAO.map(p => ({ ...p }));
let tabelaOk = db.ativo; // vira false se a tabela ainda não existir no banco

const limpar = p => ({
  chave: p.chave, nome: p.nome, descricao: p.descricao || '', icone: p.icone || '📁', imagem: p.imagem || '', cor: p.cor || '#5ae1ff',
  status: STATUS.includes(p.status) ? p.status : 'desenvolvimento', ordem: Number(p.ordem) || 99, fixo: !!p.fixo,
});

// V.115: o CTA Feedback estava gravado no banco como "em desenvolvimento". Passa para "ativo" UMA vez
// (fica marcado nas migrações); depois o moderador continua podendo mudar o status quando quiser.
let migracoes = null;
async function ativarFeedbackUmaVez(linhas) {
  const fb = linhas.find(l => l.chave === 'feedback');
  if (!fb || fb.status !== 'desenvolvimento') return;
  try {
    migracoes = migracoes || require('./perfis').criarLoja('migracoes', () => ({}));
    const m = await migracoes.ler();
    if (m.feedbackAtivo) return;
    // marca primeiro: se a marca não puder ser gravada, não mexe (assim nunca sobrescreve a escolha do moderador)
    await migracoes.alterar(d => { d.feedbackAtivo = new Date().toISOString(); });
    if (!(await migracoes.ler()).feedbackAtivo) return;
    await db.atualizar('projetos', 'chave=eq.feedback', { status: 'ativo' });
    fb.status = 'ativo';
    console.log('[hub] CTA Feedback saiu de "em desenvolvimento" e ficou ativo.');
  } catch (e) { console.warn('[hub] não consegui ativar o CTA Feedback:', e.message); }
}

// V.118: o Active Mind ganhou telas próprias; sai de "em desenvolvimento" UMA vez (o game segue em desenvolvimento dentro dele)
async function ativarUmaVez(linhas, chave, marcaChave) {
  const l = linhas.find(x => x.chave === chave);
  if (!l || l.status !== 'desenvolvimento') return;
  try {
    migracoes = migracoes || require('./perfis').criarLoja('migracoes', () => ({}));
    if ((await migracoes.ler())[marcaChave]) return;
    await migracoes.alterar(d => { d[marcaChave] = new Date().toISOString(); });
    if (!(await migracoes.ler())[marcaChave]) return;
    await db.atualizar('projetos', `chave=eq.${chave}`, { status: 'ativo' });
    l.status = 'ativo';
  } catch (e) { console.warn(`[hub] não consegui ativar ${chave}:`, e.message); }
}

async function todos() {
  if (tabelaOk) {
    try {
      let linhas = await db.selecionar('projetos', 'select=*&order=ordem.asc,criado_em.asc');
      const faltando = PADRAO.filter(p => !linhas.some(l => l.chave === p.chave));
      if (faltando.length) {
        // todas as linhas com as mesmas colunas (o banco recusa lote com campos diferentes)
        try {
          await db.inserir('projetos', faltando.map(limpar), { retornar: false, upsert: true });
          linhas = await db.selecionar('projetos', 'select=*&order=ordem.asc,criado_em.asc');
        } catch (e) {
          console.warn('[hub] não consegui gravar os módulos padrão:', e.message);
          linhas = linhas.concat(faltando);   // o HUB continua mostrando todos os módulos
        }
      }
      await ativarFeedbackUmaVez(linhas);
      await ativarUmaVez(linhas, 'activemind', 'activemindAtivo');
      return linhas.map(l => { const d = PADRAO.find(p => p.chave === l.chave); return limpar(d && (!l.imagem || l.imagem === 'assets/avatar.png') ? { ...l, imagem: d.imagem } : l); });
    } catch (e) {
      if (/projetos|42P01|PGRST205/.test(e.message)) { tabelaOk = false; console.warn('[hub] tabela "projetos" não existe; usando lista em memória.'); }
      else throw e;
    }
  }
  return memoria.map(limpar).sort((a, b) => a.ordem - b.ordem);
}

// O que cada usuário enxerga: o moderador vê tudo; os demais não veem projetos ocultos.
// "liberado" diz se a pessoa pode abrir o módulo (os outros aparecem apagados, com cadeado).
async function listar(usuario) {
  const lista = (await todos()).map(p => {
    // CTA Team passou a ter tela própria (V.76): sai de "em desenvolvimento" se ainda estiver com o texto padrão
    if (p.chave === 'field' && p.status === 'desenvolvimento' && /em desenvolvimento/i.test(p.descricao || '')) p = { ...p, status: 'ativo', descricao: TEAM_DESC };
    // Active Mind: troca a descrição antiga (gravada no banco) pela nova; descrição editada pelo moderador fica como está
    if (p.chave === 'activemind' && p.descricao === AM_DESC_ANTIGA) p = { ...p, descricao: AM_DESC };
    // TST: entrou no banco como "TST"; passa para "CTA TST" (padrão dos outros módulos). Nome editado pelo moderador fica como está
    if (p.chave === 'tst' && p.nome === 'TST') p = { ...p, nome: 'CTA TST' };
    return { ...p, app: temApp(p.chave), liberado: usuario.modulos.includes('*') || usuario.modulos.includes(p.chave) };
  });
  // oculto e "só login Administrador" aparecem apenas para o dono; qualquer outra conta não vê, nem outro CTA Administrador
  return ehDono(usuario) ? lista : lista.filter(p => p.status !== 'oculto' && !SO_DONO.has(p.chave));
}

function chaveDe(nome) {
  return String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/^cta\s+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'projeto';
}

async function salvar(dados, autor) {
  const nome = String(dados.nome || '').trim().slice(0, 60);
  if (!nome) throw new Error('Informe o nome do projeto.');
  const lista = await todos();
  const existente = dados.chave && lista.find(p => p.chave === dados.chave);
  const p = limpar({
    ...(existente || {}),
    chave: existente ? existente.chave : chaveDe(nome),
    nome,
    descricao: String(dados.descricao ?? existente?.descricao ?? '').trim().slice(0, 300),
    icone: String(dados.icone || existente?.icone || '📁').trim().slice(0, 8),
    imagem: /^(assets\/|https:\/\/)/.test(dados.imagem || '') ? String(dados.imagem).slice(0, 300) : (existente?.imagem || ''),
    cor: /^#[0-9a-f]{6}$/i.test(dados.cor || '') ? dados.cor : (existente?.cor || '#5ae1ff'),
    status: dados.status || existente?.status || 'desenvolvimento',
    ordem: existente ? existente.ordem : Math.max(0, ...lista.map(x => x.ordem)) + 1,
    fixo: existente?.fixo,
  });
  if (!existente && lista.some(x => x.chave === p.chave)) throw new Error('Já existe um projeto com esse nome.');
  if (p.chave === 'cyberbot' && p.status !== 'ativo') throw new Error('O CTA CyberBot precisa continuar ativo.');
  if (tabelaOk) {
    await db.inserir('projetos', [{ ...p, atualizado_por: autor, atualizado_em: new Date().toISOString() }], { retornar: false, upsert: true });
  } else {
    memoria = memoria.filter(x => x.chave !== p.chave).concat(p);
  }
  return p;
}

async function apagar(chave) {
  const p = (await todos()).find(x => x.chave === chave);
  if (!p) throw new Error('Projeto não encontrado.');
  if (p.fixo) throw new Error('Os módulos principais não podem ser apagados (dá para ocultar).');
  if (tabelaOk) await db.apagar('projetos', `chave=eq.${db.q(chave)}`);
  else memoria = memoria.filter(x => x.chave !== chave);
}

// Módulo oculto (ex.: CTA ARInspec em desenvolvimento) só abre para o moderador, mesmo que alguém tenha a chave no cadastro.
async function podeAbrirOculto(usuario, chave) {
  if (ehDono(usuario)) return true;
  if (SO_DONO.has(chave)) return false;
  const p = (await todos()).find(x => x.chave === chave);
  return !p || p.status !== 'oculto';
}

module.exports = { podeAbrirOculto, listar, salvar, apagar, persistente: () => tabelaOk };
