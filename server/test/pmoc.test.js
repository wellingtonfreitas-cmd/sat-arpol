// CTA PMOC: cadastro, rascunho do mês, finalização, PDF, envio, duplicidade, revisão e permissões
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-pmoc-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY; delete process.env.RESEND_API_KEY; delete process.env.EMAIL_REMETENTE;
const pmoc = require('../lib/pmoc');
const ari = require('../lib/arinspec');

const coord = { usuario: 'coord', nivel: 'coordenador', papel: 'tecnico' };
const sup = { usuario: 'sup', nivel: 'supervisor', papel: 'tecnico' };
const tec = { usuario: 'tec', nivel: 'tecnico', papel: 'tecnico' };
const REF = '2026-12';
const base = { nome: 'Cliente Teste', local: 'Sede', endereco: 'Rua A, 1', contato: 'Maria', email: 'cliente@exemplo.com', diaEnvio: 5,
  rt: { nome: 'Eng. Teste', registro: 'CREA-XX 000', art: '' },
  ativos: [{ tag: 'FC-01', tipo: 'Fan coil', marca: 'X', modelo: 'Y', capacidade: '10 TR', local: 'Sala 1' }, { tag: 'SP-02', tipo: 'Split', local: 'Sala 2' }],
  procedimentos: [{ tipo: 'Fan coil', frequencia: 'M', itens: ['Limpar filtros', 'Verificar dreno'] }, { tipo: 'Split', frequencia: 'T', itens: 'Limpar\nTestar' }],
  qar: [{ parametro: 'CO2', unidade: 'ppm', referencia: 'a confirmar' }] };

test('cliente: técnico não cadastra; supervisor cadastra; e-mail e dia inválidos recusados', async () => {
  await assert.rejects(() => pmoc.salvarCliente(tec, base), /permissão/);
  await assert.rejects(() => pmoc.salvarCliente(sup, { ...base, email: 'x' }), /E-mail/);
  await assert.rejects(() => pmoc.salvarCliente(sup, { ...base, diaEnvio: 40 }), /1 a 28/);
  const c = await pmoc.salvarCliente(sup, base);
  assert.equal(c.ativos.length, 2); assert.equal(c.procedimentos[1].itens.length, 2);
});

test('rascunho do mês: sem valores inventados, avisos sem bloquear, duplicado recusado', async () => {
  const [c] = await pmoc.listarClientes();
  await assert.rejects(() => pmoc.criarRascunho(tec, c.id, REF), /permissão/);
  const d = await pmoc.criarRascunho(sup, c.id, REF);
  assert.equal(d.status, 'rascunho'); assert.equal(d.conteudo.servicos, ''); assert.equal(d.conteudo.medicoes, '');
  assert.deepEqual(d.previstos.map(p => p.tipo), ['Fan coil', 'Split']); // dezembro: mensal e trimestral
  assert.ok(d.avisos.some(a => /ART/.test(a)));
  await assert.rejects(() => pmoc.criarRascunho(sup, c.id, REF), /Já existe/);
  const nov = await pmoc.criarRascunho(sup, c.id, '2026-11');
  assert.deepEqual(nov.previstos.map(p => p.tipo), ['Fan coil']);
});

test('traz ocorrências do período ligadas aos equipamentos do cliente', async () => {
  const c = await pmoc.salvarCliente(sup, { ...base, nome: 'Cliente Ocorrências' });
  await ari.criar(sup, { titulo: 'Dreno entupido', ativo: 'FC-01' });
  await ari.criar(sup, { titulo: 'Outro cliente', ativo: 'ZZ-99' });
  const hoje = new Date().toISOString().slice(0, 7);
  const d = await pmoc.criarRascunho(sup, c.id, hoje);
  assert.deepEqual(d.ocorrencias.map(o => o.titulo), ['Dreno entupido']);
});

test('finalizar exige dados; depois não edita; PDF é gerado', async () => {
  const [c] = await pmoc.listarClientes();
  const semRt = await pmoc.salvarCliente(sup, { ...base, nome: 'Sem RT', rt: { nome: '' } });
  const r = await pmoc.criarRascunho(sup, semRt.id, REF);
  await assert.rejects(() => pmoc.mudarStatus(sup, r.id, 'finalizar'), /responsável técnico/);
  const d = (await pmoc.listar(sup, { ref: REF })).linhas.find(l => l.clienteId === c.id);
  await pmoc.salvar(sup, d.docId, { conteudo: { servicos: 'Troca de filtros' } });
  await pmoc.mudarStatus(sup, d.docId, 'revisao');
  const f = await pmoc.mudarStatus(sup, d.docId, 'finalizar');
  assert.equal(f.status, 'finalizado');
  await assert.rejects(() => pmoc.salvar(sup, d.docId, { conteudo: { servicos: 'x' } }), /nova revisão/);
  const pdf = await pmoc.gerarPdf(d.docId);
  assert.equal(pdf.buffer.slice(0, 5).toString(), '%PDF-'); assert.ok(pdf.buffer.length > 2000); assert.match(pdf.nome, /rev1\.pdf$/);
});

test('envio: sem chave não envia e-mail, registra manual; duplicidade pede confirmação; revisão preserva histórico', async () => {
  const [c] = await pmoc.listarClientes();
  const id = (await pmoc.listar(sup, { ref: REF })).linhas.find(l => l.clienteId === c.id).docId;
  await assert.rejects(() => pmoc.enviar(sup, id, {}), /permissão/);
  await assert.rejects(() => pmoc.enviar(coord, id, {}), /não está ativo/);
  const e = await pmoc.enviar(coord, id, { manual: true });
  assert.equal(e.status, 'enviado'); assert.equal(e.envios[0].modo, 'manual'); assert.equal(e.envios[0].por, 'coord');
  await assert.rejects(() => pmoc.enviar(coord, id, { manual: true }), /já foi enviado/);
  assert.equal((await pmoc.enviar(coord, id, { manual: true, reenviar: true })).envios.length, 2);
  const nova = await pmoc.mudarStatus(sup, id, 'revisar');
  assert.equal(nova.rev, 2); assert.equal(nova.status, 'rascunho'); assert.equal(nova.envios.length, 0);
  const antiga = await pmoc.obter(id);
  assert.equal(antiga.status, 'enviado'); assert.equal(antiga.envios.length, 2); assert.equal(antiga.ultima, false);
  await assert.rejects(() => pmoc.mudarStatus(sup, id, 'revisar'), /mais nova/);
  assert.equal((await pmoc.listar(sup, { ref: REF })).linhas.find(l => l.clienteId === c.id).rev, 2);
});

test('controle mensal: indicadores, atraso e lote', async () => {
  const c2 = await pmoc.salvarCliente(sup, { ...base, nome: 'Cliente Dois' });
  const c3 = await pmoc.salvarCliente(sup, { ...base, nome: 'Cliente Três' });
  const r = await pmoc.gerarLote(sup, '2026-10', [c2.id, c3.id, 'cl-999']);
  assert.equal(r.alterados, 2); assert.equal(r.falhas.length, 1);
  const r2 = await pmoc.gerarLote(sup, '2026-10', [c2.id]); assert.equal(r2.alterados, 0);
  const hoje = new Date(Date.UTC(2026, 11, 20));
  const l = await pmoc.listar(sup, { ref: '2026-10' }, hoje);
  assert.ok(l.indicadores.atrasados >= 2);
  const ls = await pmoc.listar(sup, { ref: '2026-12', cliente: c2.id }, new Date(Date.UTC(2026, 11, 4)));
  assert.equal(ls.linhas[0].status, 'sem_documento'); assert.equal(ls.linhas[0].alerta, 'vencendo');
  await assert.rejects(() => pmoc.marcarEnviadoLote(sup, [c2.id]), /permissão/);
  const m = await pmoc.marcarEnviadoLote(coord, r.ids.length ? (await pmoc.listar(sup, { ref: '2026-10' })).linhas.map(x => x.docId).filter(Boolean) : []);
  assert.equal(m.alterados, 0); assert.ok(m.falhas.every(f => /Finalize/.test(f.motivo)));
});
