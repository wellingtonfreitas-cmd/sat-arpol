// Testes com planilha SINTÉTICA (nomes e dados inventados): a planilha real não fica no repositório.
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const path = require('node:path');
process.env.SAT_DATA_DIR = fs0(); function fs0() { return require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'cta-cg-')); }
const g = require('../lib/contratosGestao');
const perfis = require('../lib/perfis');

const CAB = ',Nº,Contrato,Gerente,Aniversário,Telefone,E-mail Gerente,Referência,Região,Equipe,Função,Colaboradores do contrato,Cobertura,Horário,Supervisão,Visita Fábrica,Apoio,Coordenador';
const lin = (n, ctr, o = {}) => `,${n},${ctr},${o.ger || ''},,,${o.mail || ''},,Zona X,"${o.eq || '1,0'}",${o.fn || '1 Mecânico'},${o.col || ''},${o.cob || ''},,${o.sup},${o.vis || ''},${o.apoio || ''},${o.coord}`;
const cont = (col, cob = '', apoio = '') => `,,,,,,,,,,,${col},${cob},,,,${apoio},`;
const DIVISAO = ['', ',DIVISÃO DE TESTE', '', CAB,
  ',ALFA UM · RESIDENTE · 6 contratos',
  lin(1, 'Atlas Teste', { sup: 'Alfa Um', coord: 'Chefe Alfa', eq: '3,0', col: 'Carlos Teste Alfa', cob: 'Dora Cobre Beta' }), cont('Eva Teste Gama'), cont('Definir'),
  lin(2, 'River One', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Fabio Teste Delta Neto' }),
  lin(3, 'Edificio Passareli', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Gil Teste Epsilon' }),
  lin(4, 'Sulamérica Asset', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Iris Teste Zeta Segunda a sexta das 07 as 16h36' }),
  lin(5, 'Obra Teste', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Iran' }), lin(6, 'Obra Teste', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: '-' }),
  ',DUPLA · RESIDENTE · 1 contrato',
  lin(1, 'Unidade Dupla', { sup: 'Beto Um + Caio Dois', coord: 'Chefe Beta', eq: '15,0', col: 'Hugo Teste Eta' }),
  ',ALFA DOIS · VOLANTE · 2 contratos',
  lin(1, 'Icon Alphaville', { sup: 'Alfa Dois', coord: 'Chefe Beta', fn: 'Volante', col: 'Zeca Souza' }),
  lin(2, 'Volante Dois', { sup: 'Alfa Dois', coord: 'Chefe Beta', fn: 'Volante', col: 'Zeca Tavares Silva Sena', apoio: 'N/A' })].join('\n');
const PAINEL = ',,,,,,\n,RESUMO POR SUPERVISOR,,,,,\n,Supervisor,Tipo,Contratos residentes,Contratos volantes,Total de contratos,Equipe alocada (HC)\n' +
  ',Alfa Um,Residente,6,-,6,"8,0"\n,Beto Um + Caio Dois,Residente,2,-,2,"30,0"\n,Alfa Dois,Volante,-,2,2,"2,0"\n,TOTAL,,8,2,10,"40,0"\n' +
  ',,,,,,\n,TOTAL DE CONTRATOS,,CONTRATOS RESIDENTES,,CONTRATOS VOLANTES,\n,10,,8,,2,\n';
const FERR = 'Ferramentas Individuais (PMOC),Vida Util,Ferramentas Coletivas,Vida Util,Ferramentas Apoio,Vida Util,Ferramentas Preventiva Volante,Vida Util,Ferramentas Corretiva (PMOC + Corretiva),Ferramentas Especiais / Uso Coletivo,Insumos,fração/equip\n' +
  '3 itens,,1 itens,,1 itens,,1 itens,,1 itens,1 itens,2 itens,Considerando 200 equipamentos\nAlicate teste,2 anos,Bolsa teste,1,5 ano,Pá teste,2 anos,Chave teste,2 anos,Bomba teste,Medidor teste,Graxa teste,1 / 3 meses\n,,,,,,,,,,Pano teste,1 / 6 meses\n';
const TEMPOS = ' Tipo de equipamento,min\nQuadro Teste,10\nChiller Teste,60\n';
const ORIGEM = { divisao: DIVISAO, painel: PAINEL, ferramentas: FERR, tempos: TEMPOS };
const d = g.carregar(ORIGEM);

test('lê contratos, hierarquia e continuações de equipe', () => {
  assert.strictEqual(d.contratos.length, 9);
  const atlas = d.contratos.find(c => c.contrato === 'Atlas Teste');
  assert.strictEqual(atlas.colaboradores.length, 3); assert.strictEqual(atlas.cobertura.length, 1);
  assert.strictEqual(new Set(d.contratos.map(c => c.coordenador)).size, 2);
});
test('falta de arquivo é recusada com mensagem clara', () => {
  assert.throws(() => g.carregar({ ...ORIGEM, painel: '' }), /painel/);
});
test('contadores batem com o Painel; o contrato de dois supervisores é a divergência aceita', () => {
  const r = g.previa(d, {});
  const aceita = r.painel.filter(p => !p.confere).map(p => p.supervisor);
  assert.deepStrictEqual(aceita, ['Beto Um + Caio Dois']);
  assert.strictEqual(r.painel.find(p => p.supervisor === 'Beto Um + Caio Dois').aceito, true);
  assert.deepStrictEqual(r.contratos.homonimosNaOrigem, ['Obra Teste (Alfa Um) ×2']);
});
test('PMOC: igual vira atualizar (com troca de supervisor registrada); parecido e citação ficam pendentes', () => {
  const r = g.previa(d, { clientesPmoc: [{ id: 'cl-1', nome: 'River One', ativos: [{}, {}] }] });
  assert.ok(r.pmoc.some(x => x.contrato === 'River One' && /sem mexer em ativos/.test(x.decisao)));
  assert.ok(r.pmoc.find(x => x.contrato === 'Icon Alphaville').decisao.includes('TROCA DE SUPERVISOR'));
  const pend = r.conferencia.map(x => x.contrato);
  assert.ok(pend.includes('Edificio Passareli') && pend.includes('Sulamérica Asset'));
  assert.ok(r.contratos.pendentesConferencia >= 2);
});
test('contratos pendentes não geram usuário', () => {
  const r = g.previa(d, {});
  assert.ok(r.usuarios.adiadas.some(x => x.nome === 'Gil Teste Epsilon'));
  assert.ok(!r.usuarios.criar.some(x => x.nome === 'Gil Teste Epsilon'));
});
test('pessoas: ignora marcadores, tira horário colado, lista só primeiro nome como pendente', () => {
  const r = g.previa(d, {});
  for (const lixo of ['Definir', 'N/A', '-']) assert.ok(![...r.usuarios.criar, ...r.usuarios.incompletos].some(x => x.nome === lixo));
  assert.ok(r.usuarios.incompletos.some(x => x.nome === 'Iran'));
  assert.ok(!r.usuarios.criar.some(x => x.nome === 'Iran'));
  assert.ok(r.usuarios.adiadas.some(x => x.nome === 'Iris Teste Zeta'));
  assert.ok(r.usuarios.criar.every(x => /^\p{Lu}\p{Ll}+_\p{Lu}{1,3}$/u.test(x.login)));
});
test('os dois supervisores do contrato dividido entram como supervisores', () => {
  const r = g.previa(d, {});
  for (const n of ['Beto Um', 'Caio Dois']) assert.strictEqual(r.usuarios.criar.find(u => u.nome === n).nivel, 'supervisor');
});
test('logins: desempate com duas letras e usuário existente nunca é tocado', () => {
  const r = g.previa(d, {});
  const lg = n => r.usuarios.criar.find(u => u.nome === n).login;
  assert.strictEqual(lg('Zeca Souza'), 'Zeca_S');
  assert.strictEqual(lg('Zeca Tavares Silva Sena'), 'Zeca_TS');
  assert.strictEqual(new Set(r.usuarios.criar.map(u => u.login.toLowerCase())).size, r.usuarios.criar.length);
  const r2 = g.previa(d, { usuarios: [{ usuario: 'Zeca_S', nome: 'Zeca Outro Silva' }] });
  assert.ok(!r2.usuarios.criar.some(u => u.login === 'Zeca_S'));
  assert.strictEqual(r2.usuarios.criar.find(u => u.nome === 'Zeca Souza').login, 'Zeca_SO');
});
test('usuário parecido já existente vai para decisão; exato é vinculado', () => {
  const r = g.previa(d, { usuarios: [{ usuario: 'Beto_U', nome: 'Beto Um Silva' }, { usuario: 'Carlos_T', nome: 'Carlos Teste Alfa' }] });
  assert.ok(r.usuarios.duvidosos.some(x => x.nome === 'Beto Um'));
  assert.ok(r.usuarios.vincular.some(x => x.usuario === 'Carlos_T'));
});
test('ferramentas e tempos: itens por kit e divergências de contagem', () => {
  assert.strictEqual(d.kits.length, 7);
  assert.ok(d.kits.find(k => k.chave === 'individual-pmoc').divergencia);
  assert.strictEqual(d.tempos.length, 2);
});
test('envio pelo app: valida, guarda fora do repositório e a prévia usa o estado injetado sem gravar', async () => {
  const r = await g.guardarOrigem(perfis, ORIGEM);
  assert.strictEqual(r.contratos, 9);
  let gravou = false;
  const out = await g.previaReal({ auth: { listarPublico: async () => [{ usuario: 'Chefe_A', nome: 'Chefe Alfa' }] }, pmoc: { listarClientes: async () => [{ id: 'cl-1', nome: 'River One', ativos: [] }], salvarCliente: () => { gravou = true; } }, perfis: { ...perfis, team: { ler: async () => ({ contratos: [] }) }, criarLoja: perfis.criarLoja } });
  assert.ok(out.md.includes('1 usuários, 1 clientes do PMOC'));
  assert.ok(out.rel.usuarios.vincular.some(x => x.usuario === 'Chefe_A'));
  assert.strictEqual(gravou, false);
});
test('sem planilha enviada, a prévia pede o envio', async () => {
  const outra = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'cta-cg2-'));
  await assert.rejects(g.previaReal({ auth: { listarPublico: async () => [] }, pmoc: { listarClientes: async () => [] }, perfis: { team: { ler: async () => ({}) } }, origem: {} }), /Envie primeiro/);
  void outra;
});
