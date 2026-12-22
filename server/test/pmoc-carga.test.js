// Carga dos contratos de PMOC: totais esperados, idempotência, "não consta" vazio, só preenche campos vazios, planilha sem duplicar
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-carga-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const pmoc = require('../lib/pmoc');
const { CONTRATOS, carregar, conferir, lerCsv } = require('../lib/pmocCarga');
const sup = { usuario: 'sup', nivel: 'supervisor', papel: 'tecnico' };
const tec = { usuario: 'tec', nivel: 'tecnico', papel: 'tecnico' };

test('CSV: campo com aspas e quebra de linha vira uma unidade só', () => {
  const l = lerCsv('cliente,unidade,tag\nA,"1º andar,\nconjunto 13",T-1\n');
  assert.equal(l.length, 1); assert.equal(l[0].unidade, '1º andar, conjunto 13');
});

test('simulação não grava e os totais batem (1.071)', async () => {
  const linhas = carregar();
  const rel = await pmoc.cargaEmMassa('sistema', linhas, CONTRATOS, { gravar: false });
  assert.deepEqual(conferir(rel), []);
  assert.equal(Object.values(rel.contratos).reduce((s, r) => s + r.ativosNovos, 0), 1071);
  assert.equal((await pmoc.listarClientes()).length, 0);
});

test('gravar cria 7 contratos; rodar de novo não duplica; "não consta" fica vazio', async () => {
  const linhas = carregar();
  await pmoc.cargaEmMassa('sistema', linhas, CONTRATOS, { gravar: true });
  const cs = await pmoc.listarClientes();
  assert.equal(cs.length, 7); assert.equal(cs.reduce((s, c) => s + c.ativos.length, 0), 1071);
  assert.ok(cs.every(c => c.diaEnvio === 5 && c.email && !c.rt.nome && !c.inativo));
  const evo = cs.find(c => c.nome === 'Evolution');
  assert.ok(evo.ativos.every(a => a.modelo === '' && a.serie === '' && a.capacidade === ''));
  assert.deepEqual(cs.find(c => c.nome === 'Edifício Jatobá').unidades.sort(), ['Azul', 'Geral', 'PWC']);
  const r2 = await pmoc.cargaEmMassa('sistema', linhas, CONTRATOS, { gravar: true });
  assert.equal(r2.total.ativosNovos, 0); assert.equal(r2.total.ativosAtualizados, 0);
  assert.equal((await pmoc.listarClientes()).length, 7);
});

test('edição manual nunca é sobrescrita pela carga; só campos vazios são preenchidos', async () => {
  const cs = await pmoc.listarClientes(), evo = cs.find(c => c.nome === 'Evolution'), a = evo.ativos[0];
  await pmoc.atualizarAtivo(sup, evo.id, a.id, { modelo: 'Modelo Manual' });
  const linhas = carregar().map(l => l.cliente === 'Evolution' && l.tag === a.tag ? { ...l, modelo: 'Da planilha', serie: 'S-123' } : l);
  const rel = await pmoc.cargaEmMassa('sistema', linhas, CONTRATOS, { gravar: true });
  const novo = (await pmoc.listarClientes()).find(c => c.nome === 'Evolution').ativos.find(x => x.id === a.id);
  assert.equal(novo.modelo, 'Modelo Manual'); assert.equal(novo.serie, 'S-123'); assert.equal(rel.total.ativosAtualizados, 1);
});

test('planilha: permissão, tag duplicada recusada, contratos do HUB listados', async () => {
  const evo = (await pmoc.listarClientes()).find(c => c.nome === 'Evolution');
  await assert.rejects(() => pmoc.atualizarAtivo(tec, evo.id, evo.ativos[0].id, { modelo: 'x' }), /permissão/);
  await assert.rejects(() => pmoc.atualizarAtivo(sup, evo.id, evo.ativos[0].id, { tag: evo.ativos[1].tag.toUpperCase() }), /Já existe/);
  const a = await pmoc.atualizarAtivo(sup, evo.id, evo.ativos[1].id, { capacidade: '10 TR', unidade: 'Nova' });
  assert.equal(a.capacidade, '10 TR');
  const adm = { usuario: 'adm', nivel: 'admin', papel: 'admin' };
  const h = await pmoc.contratosHub(adm);
  assert.equal(h.contratos.length, 7);
  assert.ok(h.contratos.find(c => c.nome === 'Evolution').unidades.includes('Nova'));
  assert.equal((await pmoc.contratosHub(tec)).pode.editar, false);
  assert.equal((await pmoc.contratosHub(tec)).contratos.length, 0);
});

test('cada contrato aparece no supervisor certo e sem dados de PMOC/envio na visão do HUB', async () => {
  const auth = require('../lib/auth');
  const base = u => ({ senha: auth.hashSenha('teste-123456'), papel: 'tecnico', ativo: true, ...u });
  auth.salvarUsuarios([...auth.lerUsuarios(), base({ usuario: 'thiago', nome: 'Thiago Pereira', nivel: 'supervisor' }), base({ usuario: 'diego', nome: 'Diego Sampaio', nivel: 'supervisor' })]);
  const h = await pmoc.contratosHub({ usuario: 'adm', nivel: 'admin', papel: 'admin' });
  const de = u => h.contratos.filter(c => c.supervisor === u).map(c => c.nome).sort();
  assert.deepEqual(de('diego'), ['Edifício Jatobá', 'Evolution']);
  assert.deepEqual(de('thiago'), ['Capital Plaza', 'Edifício Passarelli', 'Icon Alphaville', 'River One', 'SulAmérica']);
  assert.ok(!JSON.stringify(h).match(/PMOC|diaEnvio|email/i));
  const dono = await pmoc.contratosHub({ usuario: 'diego', nivel: 'supervisor', papel: 'tecnico' });
  assert.deepEqual(dono.contratos.map(c => c.nome).sort(), ['Edifício Jatobá', 'Evolution']);
});
