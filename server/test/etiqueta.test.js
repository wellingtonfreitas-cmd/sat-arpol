// Foto da etiqueta: leitura (simulada), cruzamento com contratos PMOC, permissões, confirmação sem sobrescrever e cadastro
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-etq-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const pmoc = require('../lib/pmoc');
const et = require('../lib/etiqueta');

const sup = { usuario: 'sup', nivel: 'supervisor', papel: 'tecnico', modulos: ['*'] };
const tecSem = { usuario: 'tec', nivel: 'tecnico', papel: 'tecnico', modulos: ['cyberbot'] };
const IMG = { tipo: 'image/jpeg', dados: 'AAAA' };
const leitura = (campos, extra = {}) => ({ legivel: true, confianca: 'alta', varios: false, faltou: '', codigos: [], campos: { marca: 'LG', modelo: 'ARNU28GBGA2', serie: '', capacidade: '', refrigerante: '', carga: '', tensao_frequencia: '', corrente_potencia: '', fabricacao: '', eletrica: '', ...campos }, ...extra });
const usar = l => { et.ganchos.ler = async () => l; };

test('preparo: contratos com ativos', async () => {
  await pmoc.salvarCliente(sup, { nome: 'Cliente A', ativos: [{ tag: 'FC-01', tipo: 'Cassete', marca: 'LG', modelo: 'ARNU28GBGA2', serie: '', local: 'Sala 1', unidade: 'Geral' }, { tag: 'FC-02', tipo: 'Cassete', marca: 'LG', modelo: 'ARNU28GBGA2', serie: 'SN-777', unidade: 'Geral' }] });
  await pmoc.salvarCliente(sup, { nome: 'Cliente B', ativos: [{ tag: 'B-9', tipo: 'Cassete', marca: 'LG', modelo: 'ARNU28GBGA2', unidade: '2º andar' }] });
});

test('modelo repetido em vários ativos: lista candidatos e não assume qual', async () => {
  usar(leitura({}));
  const r = await et.processar(sup, { imagem: IMG });
  assert.equal(r.status, 'varios'); assert.equal(r.confirmar, true); assert.equal(r.candidatos.length, 3);
  assert.ok(r.candidatos.every(c => c.encontradoPor === 'modelo'));
});

test('série igual identifica um único ativo; completar campos vazios exige confirmação e não sobrescreve conflito', async () => {
  usar(leitura({ serie: 'SN-777', capacidade: '28000 BTU/h', refrigerante: 'R410A', marca: 'Samsung' }));
  const r = await et.processar(sup, { imagem: IMG });
  assert.equal(r.status, 'identificado'); const c = r.candidatos[0];
  assert.equal(c.tag, 'FC-02'); assert.deepEqual(c.completar.sort(), ['capacidade', 'refrigerante']); assert.deepEqual(c.conflitos, ['marca']);
  const antes = (await pmoc.listarClientes()).find(x => x.id === c.clienteId).ativos.find(a => a.id === c.ativoId);
  assert.equal(antes.capacidade, '');
  const res = await et.confirmar(sup, { registroId: r.registroId, clienteId: c.clienteId, ativoId: c.ativoId, campos: { ...r.lido, capacidade: '28000 BTU/h' }, sobrescrever: [] });
  assert.deepEqual(res.conflitos.map(x => x.campo), ['marca']);
  const dep = (await pmoc.listarClientes()).find(x => x.id === c.clienteId).ativos.find(a => a.id === c.ativoId);
  assert.equal(dep.marca, 'LG'); assert.equal(dep.capacidade, '28000 BTU/h'); assert.equal(dep.refrigerante, 'R410A');
  assert.equal(dep.origemEtiqueta[0].por, 'sup'); assert.equal(dep.origemEtiqueta[0].registro, r.registroId);
  const res2 = await et.confirmar(sup, { registroId: r.registroId, clienteId: c.clienteId, ativoId: c.ativoId, campos: r.lido, sobrescrever: ['marca'] });
  assert.equal(res2.aplicados[0].campo, 'marca');
});

test('foto ilegível pede nova foto; equipamento não cadastrado oferece cadastro e grava só após confirmar', async () => {
  usar({ legivel: false, confianca: 'baixa', varios: false, faltou: 'reflexo', codigos: [], campos: {} });
  const ruim = await et.processar(sup, { imagem: IMG });
  assert.equal(ruim.status, 'ilegivel'); assert.match(ruim.dica, /de perto/);
  usar(leitura({ modelo: 'XYZ-999', marca: 'Fabricante', serie: 'NOVA-123' }));
  const r = await et.processar(sup, { imagem: IMG });
  assert.equal(r.status, 'nao_encontrado'); assert.equal(r.podeEditar, true);
  const cb = (await pmoc.listarClientes()).find(c => c.nome === 'Cliente B');
  const a = await et.cadastrar(sup, { registroId: r.registroId, clienteId: cb.id, unidade: '2º andar', tag: 'B-NOVO', campos: { ...r.lido, modelo: 'XYZ-999B' } });
  assert.equal(a.serie, 'NOVA-123'); assert.equal(a.origemEtiqueta[0].registro, r.registroId);
  await assert.rejects(() => et.cadastrar(sup, { registroId: r.registroId, clienteId: cb.id, tag: 'b-novo', campos: r.lido }), /Já existe/);
});

test('usuário sem acesso aos contratos não vê cliente nem local; sem permissão de edição não grava', async () => {
  usar(leitura({ serie: 'SN-777' }));
  const r = await et.processar(tecSem, { imagem: IMG });
  assert.equal(r.status, 'nao_encontrado'); assert.equal(r.semAcesso, true); assert.deepEqual(r.candidatos, []); assert.equal(r.podeEditar, false);
  await assert.rejects(() => et.confirmar(tecSem, { registroId: r.registroId, clienteId: 'cl-1', ativoId: 'x', campos: {} }), /permissão/);
});

test('métricas contam recebidas, ilegíveis, identificadas e correções', async () => {
  const m = await et.metricas();
  assert.ok(m.recebidas >= 5 && m.ilegiveis >= 1 && m.identificadas >= 1 && m.confirmadas >= 1 && m.cadastros >= 1 && m.correcoes >= 1);
});

test('interpretar: campo ilegível vira vazio e JSON inválido vira ilegível', () => {
  const ok = et.interpretar('```json\n{"legivel":true,"confianca":"alta","campos":{"marca":"LG","modelo":"ARNU28GBGA2","serie":"não lido na foto","tensao_frequencia":"220V 60Hz"},"codigos":[]}\n```');
  assert.equal(ok.legivel, true); assert.equal(ok.campos.serie, ''); assert.equal(ok.campos.eletrica, '220V 60Hz');
  assert.equal(et.interpretar('lixo').legivel, false);
});
