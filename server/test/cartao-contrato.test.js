// Cartão padrão de contrato: Team e PMOC com o mesmo desenho. Dados 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-cartao-')); process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const { cartaoContrato } = require('../../web/cartao-contrato.js');
const auth = require('../lib/auth'), pmoc = require('../lib/pmoc'), perfisLib = require('../lib/perfis');

// a "forma" do cartão: a sequência de blocos (tag + classe), sem o conteúdo
const forma = h => [...h.matchAll(/<(button|span|b)([^>]*?)>/g)].map(m => m[1] + (/class="([^"]*)"/.exec(m[2]) || [, ''])[1]).join('>');
const team = { id: 'c1', nome: 'Contrato Alfa', cliente: 'Cliente Alfa', local: 'Rua Fictícia, 10', supervisorNome: 'Supervisor Um', supervisoresNomes: ['Supervisor Um'], tecnicos: [{ nome: 'T1' }, { nome: 'T2' }], fotoV: 0, pcs: [{ numero: '900111/25' }] };
const pm = { id: 'cl-1', nome: 'Contrato Pmoc', cliente: 'Cliente Pmoc', local: 'Av. Fictícia, 20', supervisorNome: 'Supervisor Um', supervisoresNomes: ['Supervisor Um'], tecnicos: [{ nome: 'T1' }], fotoV: 0, ativos: [{}, {}, {}], unidades: ['A', 'B'], pcs: [] };

test('contrato do Team e do PMOC usam o mesmo cartão (foto, nome, cliente, endereço, supervisor, equipe, PC)', () => {
  const a = cartaoContrato(team, 'team'), b = cartaoContrato(pm, 'pmoc');
  assert.ok(a.includes('data-ct="c1"') && b.includes('data-pm="cl-1"'), 'o clique continua abrindo o detalhe de cada origem');
  assert.strictEqual(forma(a), forma(b).replace('>spanm ct-sec', ''), 'mesma sequência de blocos; o PMOC só acrescenta a linha secundária no fim');
  for (const h of [a, b]) for (const parte of ['class="ct-foto"', 'Supervisor: Supervisor Um', '👷', 'Fictícia']) assert.ok(h.includes(parte), parte);
});
test('sem foto usa o mesmo placeholder; com foto o espaço é preenchido depois pela foto', () => {
  assert.ok(cartaoContrato(team, 'team').includes('data-v="0">🖼️</span>') && cartaoContrato(pm, 'pmoc').includes('data-v="0">🖼️</span>'));
  assert.ok(cartaoContrato({ ...team, fotoV: 7 }, 'team').includes('data-v="7"></span>'));
});
test('sem cliente mostra "Cliente não informado"; sem equipe mostra "sem equipe alocada" (nada inventado)', () => {
  for (const o of [['team', team], ['pmoc', pm]]) { const h = cartaoContrato({ ...o[1], cliente: '', tecnicos: [] }, o[0]); assert.ok(h.includes('Cliente não informado') && h.includes('sem equipe alocada') && !h.includes('0 técnicos')); }
  assert.ok(cartaoContrato(pm, 'pmoc').includes('👷 1 técnico</span>'));
});
test('ativos e unidades/áreas aparecem só no PMOC, como linha secundária dentro do mesmo cartão', () => {
  const b = cartaoContrato(pm, 'pmoc'); assert.ok(/ct-sec">3 ativos · 2 unidades\/áreas<\/span><\/button>$/.test(b));
  assert.ok(!cartaoContrato(team, 'team').includes('ct-sec')); assert.strictEqual((b.match(/<button/g) || []).length, 1);
  assert.ok(cartaoContrato({ ...pm, ativos: [{}], unidades: ['A'] }, 'pmoc').includes('1 ativo · 1 unidade/área'));
});
test('PC(s) vinculada(s) aparecem discretas; contrato sem PC deixa a linha vazia (mesma altura)', () => {
  assert.ok(cartaoContrato(team, 'team').includes('ct-pc" title="PC(s) ligada(s) ao contrato">PC 900111/25</span>'));
  assert.ok(cartaoContrato({ ...team, pcs: [{ numero: '1/25' }, { numero: '2/25' }] }, 'team').includes('PC 1/25 · 2/25'));
  assert.ok(cartaoContrato(pm, 'pmoc').includes('ct-pc" title="PC(s) ligada(s) ao contrato"></span>'));
});
test('texto vindo do cadastro é escapado', () => { const h = cartaoContrato({ ...team, nome: '<img src=x onerror=1>', cliente: '"><script>' }, 'team'); assert.ok(!h.includes('<img') && !h.includes('<script>')); });

test('servidor: o contrato de origem PMOC entrega cliente, supervisores e equipe alocada para o mesmo cartão (só leitura)', async () => {
  auth.salvarUsuarios([['sA', 'Supervisor Alfa'], ['t1', 'Tecnico Um'], ['adm', 'Administrador']].map(([usuario, nome]) => ({ usuario, nome, senha: 'x', papel: usuario === 'adm' ? 'admin' : 'tecnico', ativo: true, modulos: [] })));
  const loja = perfisLib.criarLoja('pmoc-clientes', () => ({ clientes: [], seq: 0 }));
  await loja.alterar(d => { d.clientes = [{ id: 'cl-9', nome: 'Contrato Pmoc Fic', cliente: 'Cliente Fic', local: 'Rua Y', ativos: [{ id: 'a1', tag: 'X', unidade: 'U1' }], unidades: ['U2'], gestao: { supervisor: 'sA', pessoas: [{ nome: 'Tecnico Um', usuario: 't1', papel: 'colaborador' }, { nome: 'Sem Login', papel: 'apoio' }] } }]; });
  const antes = JSON.stringify(await loja.lerFresco());
  const h = (await pmoc.contratosHub({ usuario: 'adm', nivel: 'admin', papel: 'admin' })).contratos.find(c => c.id === 'cl-9');
  assert.deepStrictEqual([h.cliente, h.supervisoresNomes, h.tecnicos.length, h.unidades.length, h.ativos.length], ['Cliente Fic', ['Supervisor Alfa'], 2, 2, 1]);
  const html = cartaoContrato(h, 'pmoc'); assert.ok(html.includes('Cliente Fic') && html.includes('2 técnicos') && html.includes('1 ativo · 2 unidades/áreas'));
  assert.strictEqual(JSON.stringify(await loja.lerFresco()), antes, 'nenhum dado foi alterado');
});
test('tela: os dois tipos de contrato usam o mesmo desenho e o arquivo tem versão no index', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'app.js'), 'utf8'), idx = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'index.html'), 'utf8'), v = /'(\d+)'/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'versao.js'), 'utf8'))[1];
  assert.ok(app.includes("window.cartaoContrato(c, 'team')") && app.includes("window.cartaoContrato(c, 'pmoc')"));
  assert.ok(idx.indexOf('cartao-contrato.js?v=' + v) > 0 && idx.indexOf('cartao-contrato.js') < idx.indexOf('app.js?v='));
});
