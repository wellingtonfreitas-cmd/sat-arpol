// Referências cruzadas do bot: contratos e projetos com o mesmo equipamento ou problema, respeitando o acesso
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-ref-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const implantacao = require('../lib/implantacao'), pmoc = require('../lib/pmoc'), auth = require('../lib/auth');
const ref = require('../lib/referencias');
const adm = { usuario: 'adm', nivel: 'admin', papel: 'admin' };

implantacao.listar = async () => [{ id: 'p1', nome: 'MELICIDADE' }, { id: 'p2', nome: 'WTNU' }];
implantacao.obter = async id => ({ dados: { at: id === 'p1'
  ? [{ t: 'FC-01', d: 'Fan coil LG ARNU28GBGA2', p: '1º ANDAR', l: 'Sala 1', v: 'Aprov. com Pendência', a: '• Pendência remanescente: dreno entupido' }, { t: 'FC-02', d: 'Fan coil LG ARNU28GBGA2', p: '2º ANDAR', v: 'Aprovado' }]
  : [{ t: 'X-1', d: 'Chiller Carrier 30XA', p: 'COBERTURA' }] } });
const permitido = { p1: true, p2: false };
const podeOrig = auth.podeProjetoImpl;
auth.podeProjetoImpl = (u, id) => permitido[id];
pmoc.contratosHub = async () => ({ contratos: [{ nome: 'River One', supervisorNome: 'Thiago Pereira', ativos: [{ tag: 'SP-9', tipo: 'Cassete', marca: 'LG', modelo: 'ARNU28GBGA2', capacidade: '28000', local: 'Loja', unidade: 'Térreo' }] }] });
require('../lib/avisos').listar = async () => ({ itens: [{ titulo: 'Fan coil ARNU28GBGA2 sem dreno', texto: 'Trocada a bomba de dreno', local: 'Bloco A', encerrado: true }] });
test.after(() => { auth.podeProjetoImpl = podeOrig; });

test('modelo citado: acha projeto, contrato e ação anterior, com o problema registrado', async () => {
  const r = await ref.buscar('Já tivemos problema com o ARNU28GBGA2?', adm);
  const proj = r.itens.find(i => i.projeto === 'MELICIDADE'), contrato = r.itens.find(i => i.contrato === 'River One'), acoes = r.itens.find(i => i.tipo === 'ações / providências');
  assert.equal(proj.equipamentos_encontrados, 2); assert.equal(proj.com_pendencia_ou_problema, 1); assert.match(proj.problemas_registrados[0].anotacao, /dreno entupido/);
  assert.equal(contrato.exemplos[0].tag, 'SP-9'); assert.match(acoes.itens[0].texto, /bomba de dreno/);
  assert.equal(r.itens[0].projeto, 'MELICIDADE');          // quem tem problema vem primeiro
});
test('respeita o acesso: projeto que a pessoa não pode abrir não aparece', async () => {
  const r = await ref.buscar('onde temos Carrier 30XA chiller?', adm);
  assert.ok(!r || !r.itens.some(i => i.projeto === 'WTNU'));
});
test('pergunta vaga ou de cliente não gera referência', async () => {
  assert.equal(await ref.buscar('oi, tudo bem?', adm), null);
  assert.equal(await ref.buscar('ARNU28GBGA2', { usuario: 'c', nivel: 'cliente' }), null);
});
