// Dados extras das contas (nível, chefe imediato, bloqueio, pedidos de senha, sessão) e do CTA Team (contratos).
// Ficam em linhas JSON da tabela "conexoes" (provedor = 'perfis' / 'team'), assim não é preciso mudar o banco.
// Sem banco (ou sem a tabela), usam um arquivo local na pasta de dados.
const fs = require('fs');
const path = require('path');
const db = require('./db');

const DATA = process.env.SAT_DATA_DIR || path.join(__dirname, '..', 'data');
// Equipe de campo: técnico e as funções abaixo têm o mesmo acesso (não gerenciam cadastros)
const CAMPO = ['tecnico', 'mecanico-especialista', 'mecanico', 'meio-oficial', 'assistente'];
const NIVEIS = ['admin', 'gerente', 'coordenador', 'supervisor', ...CAMPO];
const ROTULO = { admin: 'Administrador', gerente: 'Gerente', coordenador: 'Coordenador', supervisor: 'Supervisor', tecnico: 'Técnico',
  'mecanico-especialista': 'Mecânico Especialista', mecanico: 'Mecânico', 'meio-oficial': '1/2 Oficial', assistente: 'Assistente' };

function criarLoja(chave, vazio) {
  const arq = path.join(DATA, `${chave}.json`);
  let cache = null, quando = 0, tabelaOk = db.ativo, fila = Promise.resolve();
  const lerArquivo = () => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return vazio(); } };
  const gravarArquivo = d => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(arq, JSON.stringify(d, null, 1)); } catch (e) { console.warn(`[${chave}] não gravei o arquivo:`, e.message); } };

  async function ler() {
    if (cache && Date.now() - quando < 30_000) return cache;
    if (tabelaOk) {
      try {
        const [l] = await db.selecionar('conexoes', `select=dados&provedor=eq.${chave}`);
        cache = (l && l.dados) || vazio(); quando = Date.now(); return cache;
      } catch (e) {
        if (/conexoes|42P01|PGRST205/.test(e.message)) { tabelaOk = false; console.warn(`[${chave}] tabela "conexoes" indisponível; usando arquivo local.`); }
        else { console.warn(`[${chave}] leitura falhou (${e.message.slice(0, 120)}); seguindo com a última cópia.`); return cache || vazio(); }
      }
    }
    cache = cache || lerArquivo(); quando = Date.now(); return cache;
  }
  // Alterações em fila: uma de cada vez, sempre sobre a versão mais nova
  function alterar(fn) {
    const prox = fila.catch(() => {}).then(async () => {
      quando = 0;
      const d = JSON.parse(JSON.stringify(await ler()));
      const r = await fn(d);
      if (tabelaOk) await db.inserir('conexoes', [{ provedor: chave, dados: d, atualizado_em: new Date().toISOString() }], { upsert: true, retornar: false });
      else gravarArquivo(d);
      cache = d; quando = Date.now();
      return r;
    });
    fila = prox;
    return prox;
  }
  return { ler, alterar };
}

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

module.exports = { CAMPO, NIVEIS, ROTULO, perfil, todosPerfis, mudarPerfil, apagarPerfil, nivelDe, team, chaveU };
