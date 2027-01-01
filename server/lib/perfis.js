// Dados extras das contas (nível, chefe imediato, bloqueio, pedidos de senha, sessão) e do CTA Team (contratos).
// Ficam em linhas JSON da tabela "conexoes" (provedor = 'perfis' / 'team'), assim não é preciso mudar o banco.
// Sem banco (ou sem a tabela), usam um arquivo local na pasta de dados.
const fs = require('fs');
const path = require('path');
const db = require('./db');

const DATA = process.env.SAT_DATA_DIR || path.join(__dirname, '..', 'data');
// Equipe de campo: técnico e as funções abaixo têm o mesmo acesso (não gerenciam cadastros)
const CAMPO = ['gestor', 'gestor-tst', 'lider', 'tecnico', 'mecanico-especialista', 'mecanico', 'meio-oficial', 'assistente', 'auxiliar', 'auxiliar-administrativo'];
// Cliente: só visualiza o que for liberado; não altera nada e não usa o CyberBot
const NIVEIS = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor', ...CAMPO, 'cliente'];
const ROTULO = { admin: 'CTA Administrador', diretor: 'Diretor', gerente: 'Gerente', coordenador: 'Coordenador', supervisor: 'Supervisor', gestor: 'Gestor', 'gestor-tst': 'Gestor TST', lider: 'Líder', tecnico: 'Técnico',
  'mecanico-especialista': 'Mecânico Especialista', mecanico: 'Mecânico de Ref.', 'meio-oficial': '1/2 Oficial de Ref.', assistente: 'Assistente', auxiliar: 'Auxiliar', 'auxiliar-administrativo': 'Auxiliar administrativo', cliente: 'Cliente' };

// Onde guardar: 1) tabela "conexoes"; 2) se ela não existir, uma linha da tabela "implantacoes" (sempre existe);
// 3) sem banco, arquivo local. O arquivo do servidor do Render é apagado a cada publicação, então só serve sem banco.
const estadoLojas = {}, instancias = [];
function criarLoja(chave, vazio) {
  const arq = path.join(DATA, `${chave}.json`);
  const idLinha = `__cta-${chave}`;
  let cache = null, quando = 0, modo = db.ativo ? 'conexoes' : 'arquivo', fila = Promise.resolve();
  const lerArquivo = () => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return null; } };
  const gravarArquivo = d => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(arq, JSON.stringify(d, null, 1)); } catch (e) { console.warn(`[${chave}] não gravei o arquivo:`, e.message); } };
  const faltaTabela = e => /42P01|PGRST205|Could not find the table|does not exist/i.test(e.message);
  estadoLojas[chave] = () => modo;

  // leitura direto da fonte (lança erro se o banco falhar: nunca gravar por cima com dados vazios)
  async function lerFonte() {
    if (modo === 'conexoes') {
      try { const [l] = await db.selecionar('conexoes', `select=dados&provedor=eq.${chave}`); return (l && l.dados) || null; }
      catch (e) { if (!faltaTabela(e)) throw e; modo = 'implantacoes'; console.warn(`[${chave}] tabela "conexoes" não existe; guardando na tabela "implantacoes".`); }
    }
    if (modo === 'implantacoes') {
      const [l] = await db.selecionar('implantacoes', `select=dados&id=eq.${idLinha}`);
      return (l && l.dados) || null;
    }
    return lerArquivo();
  }
  async function gravarFonte(d) {
    if (modo === 'conexoes') return db.inserir('conexoes', [{ provedor: chave, dados: d, atualizado_em: new Date().toISOString() }], { upsert: true, retornar: false });
    if (modo === 'implantacoes') return db.inserir('implantacoes', [{ id: idLinha, nome: `CTA · ${chave}`, modelo: 'sistema', dados: d, rev: Date.now(), criado_por: 'sistema', atualizado_por: 'sistema', atualizado_em: new Date().toISOString() }], { upsert: true, retornar: false });
    gravarArquivo(d);
  }
  async function ler() {
    if (cache && Date.now() - quando < 30_000) return cache;
    try {
      let d = await lerFonte();
      if (!d) { const velho = lerArquivo(); if (velho && modo !== 'arquivo') { await gravarFonte(velho).catch(() => {}); console.log(`[${chave}] dados do arquivo local levados para o banco.`); } d = velho || vazio(); }
      cache = d; quando = Date.now(); return cache;
    } catch (e) {
      console.warn(`[${chave}] leitura falhou (${String(e.message).slice(0, 120)}); usando a última cópia.`);
      return cache || vazio();
    }
  }
  // Alterações em fila, sempre sobre a versão mais nova lida do banco (se a leitura falhar, não grava)
  function alterar(fn) {
    const prox = fila.catch(() => {}).then(async () => {
      let atual = await lerFonte();
      if (!atual) atual = cache || lerArquivo() || vazio();
      const d = JSON.parse(JSON.stringify(atual));
      const r = await fn(d);
      await gravarFonte(d);
      cache = d; quando = Date.now();
      return r;
    });
    fila = prox;
    return prox;
  }
  // leitura direto da fonte, ignorando o cache (usada na cópia de segurança e na conferência depois da gravação)
  const existe = async () => !!(await lerFonte().catch(() => null));
  async function lerFresco() { const d = await lerFonte(); return d || lerArquivo() || vazio(); }
  const inst = { ler, alterar, lerFresco, existe, invalidar: () => { cache = null; quando = 0; } };
  instancias.push(inst);
  return inst;
}
const invalidarTudo = () => instancias.forEach(l => l.invalidar());

const perfis = criarLoja('perfis', () => ({ u: {} }));
const team = criarLoja('team', () => ({ contratos: [] }));
const chaveU = login => String(login || '').trim().toLowerCase();

async function perfil(login) { return (await perfis.ler()).u[chaveU(login)] || {}; }
async function todosPerfis() { return (await perfis.ler()).u || {}; }
function mudarPerfil(login, fn) {
  return perfis.alterar(d => { d.u = d.u || {}; const k = chaveU(login); const p = d.u[k] || {}; const r = fn(p); d.u[k] = p; return r; });
}
function apagarPerfil(login) { return perfis.alterar(d => { delete (d.u || {})[chaveU(login)]; }); }

// Nível da conta: "admin" vem da coluna papel; os demais ficam no perfil
const nivelDe = (u, p) => (u && u.papel === 'admin') ? 'admin' : (NIVEIS.includes(p && p.nivel) && p.nivel !== 'admin' ? p.nivel : 'tecnico');

const feedback = criarLoja('feedback', () => ({ itens: [] }));
module.exports = { criarLoja, invalidarTudo, feedback, estado: () => Object.fromEntries(Object.entries(estadoLojas).map(([k, f]) => [k, f()])), CAMPO, NIVEIS, ROTULO, perfil, todosPerfis, mudarPerfil, apagarPerfil, nivelDe, team, chaveU };
