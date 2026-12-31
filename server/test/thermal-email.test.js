// CTA Thermal Twin, Etapa 2.5: rascunhos de e-mail ao cliente, aprovação, trava, modo copiar e permissões. Dados 100% sintéticos.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-tte-'));
process.env.CTA_MODERADOR = 'adm';
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY; delete process.env.RESEND_API_KEY; delete process.env.EMAIL_REMETENTE;
const tt = require('../lib/thermalTwin');
const em = require('../lib/thermalEmail');
const mens = require('../lib/mensageiro');

const admin = { usuario: 'adm', nivel: 'admin', papel: 'admin', modulos: ['*'] };
const sup = { usuario: 'sup1', nivel: 'supervisor', papel: 'tecnico', modulos: ['*'] };
const tec = { usuario: 'tec1', nivel: 'tecnico', papel: 'tecnico', modulos: ['*'] };
const outro = { usuario: 'sup2', nivel: 'supervisor', papel: 'tecnico', modulos: ['*'] };
const GENTE = [{ usuario: 'sup1', nome: 'Supervisora Teste', celular: '5511900000000', email: 'sup1@exemplo.invalid', ativo: true }, { usuario: 'sup2', nome: 'Outro Supervisor', celular: '', email: '', ativo: true }];
const C = (id, extra = {}) => ({ id, nome: 'Edifício ' + id, origem: 'PMOC', donos: ['sup1'], supervisores: ['sup1'], contato: 'Cliente Teste', email: 'cliente@exemplo.invalid', textosAndar: ['6º andar'], ativos: [{ tag: 'FC-1', tipo: 'Fancolete', local: '6º andar' }], ...extra });
let CONTRATOS = [];
tt._fonte(async () => CONTRATOS);
const hoje = tt.agoraLocal().slice(0, 10), rel = n => new Date(Date.parse(hoje + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// clima: 36 °C às 14h nos dias "quentes" (deslocamentos em relação a hoje) e 25 °C no resto
const clima = quentes => async () => {
  const t = [], v = [];
  for (let d = -7; d <= 3; d++) for (let h = 0; h < 24; h++) { t.push(`${rel(d)}T${String(h).padStart(2, '0')}:00`); v.push(h === 14 && quentes.includes(d) ? 36 : 25); }
  return { ok: true, json: async () => ({ hourly: { time: t, temperature_2m: v, relative_humidity_2m: t.map(() => 50), precipitation_probability: t.map(() => 10) } }) };
};
let lat = -10;
async function preparar(c, quentes, cfg = {}) {
  CONTRATOS = [c]; lat -= 1;
  await tt.salvarConfig(admin, { contrato: c.id, cidade: 'Cidade Teste', lat, lon: -40, ocupacao: '08:00', fim: '18:00', antecedenciaH: 1, limiteCalorC: 34, diasUteis: [0, 1, 2, 3, 4, 5, 6], ...cfg });
  return { fetchFn: clima(quentes), usuariosPre: GENTE, enviar: async () => 1 };
}
const gerar = (o, extra = {}) => em.gerarTodos({ forcar: true, ...o, ...extra });
const rascunhos = async (u, c) => (await em.listar(u, { contrato: c })).rascunhos;

test('onda de calor (3 dias): um único rascunho do modelo 2, preenchido pelo cadastro, sem repetir', async () => {
  const o = await preparar(C('p:a1'), [1, 2, 3]);
  const r1 = await gerar(o); assert.strictEqual(r1.geradas, 1);
  const [r] = await rascunhos(admin, 'p:a1'); assert.strictEqual(r.modelo, 2);
  assert.match(r.corpo, /Cliente Teste/); assert.match(r.corpo, /36 °C/); assert.match(r.corpo, /muito quentes de \d\d\/\d\d a \d\d\/\d\d/); assert.match(r.corpo, /às 7h em todos/); assert.match(r.corpo, /\(8h\)/); assert.match(r.corpo, /Supervisora Teste/); assert.match(r.corpo, /\(11\) 90000-0000/);
  assert.deepStrictEqual(r.pendencias, []); assert.strictEqual(r.destinatario, 'cliente@exemplo.invalid');
  assert.strictEqual((await gerar(o)).geradas, 0, 'mesmo episódio não gera de novo');
});

test('um dia quente = modelo 1; configuração só sugerida não gera e-mail ao cliente', async () => {
  const o = await preparar(C('p:a2'), [2]); assert.strictEqual((await gerar(o)).geradas, 1);
  assert.strictEqual((await rascunhos(admin, 'p:a2'))[0].modelo, 1);
  CONTRATOS = [C('p:a3')]; assert.strictEqual((await gerar(o)).geradas, 0, 'sem configuração confirmada');
});

test('descartar nunca gera de novo; variável sem dado bloqueia o envio até preencher', async () => {
  const o = await preparar(C('p:a4', { contato: '', email: '' }), [1]); await gerar(o);
  const [r] = await rascunhos(sup, 'p:a4'); assert.ok(r.pendencias.includes('[nome do cliente]') && r.pendencias.includes('e-mail do cliente'));
  await assert.rejects(em.enviar(sup, { id: r.id }, { modoAuto: false }), /Falta preencher/);
  const ed = await em.editar(sup, { id: r.id, destinatario: 'novo@exemplo.invalid', assunto: r.assunto, corpo: r.corpo.replace('[nome do cliente]', 'Fulano') });
  assert.deepStrictEqual(ed.pendencias, []);
  await em.descartar(sup, { id: r.id }); await gerar(o);
  assert.strictEqual((await rascunhos(sup, 'p:a4')).length, 0, 'descartado não volta'); assert.strictEqual((await em.listar(sup, { contrato: 'p:a4' })).historico[0].status, 'descartado');
  await assert.rejects(em.enviar(sup, { id: r.id }, { modoAuto: false }), /já foi decidido/);
});

test('modo copiar: aprova, registra "copiado" no histórico e não conta na trava nem chama envio', async () => {
  const o = await preparar(C('p:a5'), [1]); await gerar(o); const [r] = await rascunhos(sup, 'p:a5'); let chamou = 0;
  const x = await em.enviar(sup, { id: r.id }, { modoAuto: false, enviarFn: async () => { chamou++; return { modo: 'enviado' }; } });
  assert.strictEqual(x.modo, 'copiar'); assert.strictEqual(chamou, 0); assert.match(x.mailto, /^mailto:cliente@exemplo\.invalid/);
  const l = await em.listar(sup, { contrato: 'p:a5' }); assert.strictEqual(l.historico[0].status, 'copiado'); assert.strictEqual(l.historico[0].decididoPor, 'sup1'); assert.strictEqual(l.modoEnvio, 'copiar');
});

test('permissões no servidor: técnico e supervisor de outra equipe não veem nem aprovam; só admin edita modelos e limites', async () => {
  const o = await preparar(C('p:a6'), [1]); await gerar(o); const [r] = await rascunhos(sup, 'p:a6');
  assert.strictEqual((await rascunhos(outro, 'p:a6')).length, 0);
  await assert.rejects(em.enviar(tec, { id: r.id }, { modoAuto: false }), /Somente supervisão/);
  await assert.rejects(em.enviar(outro, { id: r.id }, { modoAuto: false }), /fora da sua equipe/);
  await assert.rejects(em.descartar(outro, { id: r.id }), /fora da sua equipe/);
  await assert.rejects(em.salvarLimites(sup, { dia: 5, porSupervisor: 2 }), /administrador/); await assert.rejects(em.salvarModelo(sup, { id: '1', assunto: 'xxxxxx', corpo: 'x'.repeat(50) }), /administrador/);
  assert.strictEqual((await em.listar(sup)).modelos, undefined);
});

test('envio automático: confirma retorno, usa Reply-To do supervisor, aplica a trava por supervisor e total, e devolve o rascunho se falhar', async () => {
  const o = await preparar(C('p:a7'), [1]); await gerar(o); const [r] = await rascunhos(sup, 'p:a7'); const vistos = [];
  await assert.rejects(em.enviar(sup, { id: r.id }, { modoAuto: true, enviarFn: async () => { throw new Error('remetente recusado'); } }), /Não enviei: remetente recusado/);
  let l = await em.listar(sup, { contrato: 'p:a7' }); assert.strictEqual(l.rascunhos.length, 1); assert.strictEqual(l.usoHoje.total, 0, 'falha não consome a trava'); assert.match(l.rascunhos[0].erro, /remetente/);
  assert.strictEqual((await em.listar(admin)).limites.dia, 200);
  await em.salvarLimites(admin, { dia: 200, porSupervisor: 1 });
  const x = await em.enviar(sup, { id: r.id }, { modoAuto: true, enviarFn: async a => { vistos.push(a); return { modo: 'enviado' }; } });
  assert.strictEqual(x.modo, 'enviado'); assert.strictEqual(vistos[0].para, 'cliente@exemplo.invalid');
  // segundo e-mail do mesmo supervisor no mesmo dia: bloqueado pela trava de 1
  const o2 = await preparar(C('p:a8'), [1]); await gerar(o2); const [r2] = await rascunhos(sup, 'p:a8');
  await assert.rejects(em.enviar(sup, { id: r2.id }, { modoAuto: true, enviarFn: async () => ({ modo: 'enviado' }) }), /Limite de 1 e-mails por dia deste supervisor/);
  await em.salvarLimites(admin, { dia: 1, porSupervisor: 30 });
  await assert.rejects(em.enviar(sup, { id: r2.id }, { modoAuto: true, enviarFn: async () => ({ modo: 'enviado' }) }), /Limite de 1 e-mails por dia atingido/);
  await em.salvarLimites(admin, { dia: 200, porSupervisor: 30 });
  assert.strictEqual((await em.listar(sup)).usoHoje.total, 1);
});

test('lote: cada e-mail com o seu texto; o que tem pendência fica de fora e os outros seguem', async () => {
  const o = await preparar(C('p:b1'), [1]); await gerar(o);
  const o2 = await preparar(C('p:b2', { email: '' }), [1]); await gerar(o2); CONTRATOS = [C('p:b1'), C('p:b2', { email: '' })];
  const todos = (await em.listar(sup)).rascunhos.filter(r => ['p:b1', 'p:b2'].includes(r.contrato));
  const r = await em.lote(sup, { ids: todos.map(x => x.id) }, { modoAuto: false });
  assert.strictEqual(r.enviados, 1); assert.ok(r.resultados.some(x => !x.ok && /Falta preencher/.test(x.erro)));
  await assert.rejects(em.lote(sup, { ids: [] }), /Marque ao menos um/);
});

test('retorno à normalidade (modelo 6): só depois de o e-mail do episódio ter sido aprovado, e uma única vez', async () => {
  const o = await preparar(C('p:c1'), [1]); await gerar(o); const [r] = await rascunhos(sup, 'p:c1');
  await em.enviar(sup, { id: r.id }, { modoAuto: false });
  const depois = { agora: rel(2) + 'T16:00' };   // dois dias depois: o episódio (amanhã) já começou e a previsão voltou ao normal
  assert.strictEqual((await gerar(o, depois)).geradas, 1); const frio = o; const n = (await rascunhos(sup, 'p:c1'))[0]; assert.strictEqual(n.modelo, 6); assert.match(n.corpo, /dentro do normal/);
  assert.strictEqual((await gerar(frio, depois)).geradas, 0);
});

test('perda de rendimento: tendência piorando vira rascunho do modelo 5 com a data para o supervisor completar', async () => {
  const o = await preparar(C('p:d1'), []);
  for (const n of [-1, -3, -6]) await tt.registrarChamado(admin, { contrato: 'p:d1', andar: '6º andar', equipamento: 'FC-1', tipo: 'parado', quando: rel(n) + 'T10:00' }, { fetchFn: clima([]) });
  assert.strictEqual((await gerar(o)).geradas, 1); const [r] = await rascunhos(sup, 'p:d1');
  assert.strictEqual(r.modelo, 5); assert.match(r.corpo, /FC-1 \(Fancolete\)/); assert.ok(r.pendencias.includes('[data]'), 'data da verificação fica a cargo do supervisor');
  await assert.rejects(em.enviar(sup, { id: r.id }, { modoAuto: false }), /\[data\]/);
});

test('modelos: administrador edita e a próxima geração usa o texto novo; restaurar volta ao original', async () => {
  await em.salvarModelo(admin, { id: '1', assunto: 'Aviso de calor para [data] no [prédio]', corpo: 'Prezado(a) [nome do cliente], previsão de [temperatura prevista] em [data]. Ligar às [horário sugerido].\n\n[supervisor]' });
  const o = await preparar(C('p:e1'), [1]); await gerar(o); const [r] = await rascunhos(sup, 'p:e1');
  assert.match(r.assunto, /^Aviso de calor para \d\d\/\d\d no/); assert.match(r.corpo, /Ligar às 7h\./);
  const x = await em.salvarModelo(admin, { id: '1', restaurar: true }); assert.ok(!x.modelos.find(m => m.id === '1').editado);
  assert.strictEqual(mens.emailConfigurado(), false);
});

test('fim de semana: sexta+segunda não são dias seguidos (dois episódios); sexta+sábado+domingo seguem juntos quando todos contam', () => {
  const d = dia => ({ dia });
  const r = em._corridas([d('2026-01-02'), d('2026-01-05'), d('2026-01-06')], () => true);
  assert.deepStrictEqual(r.map(x => [x.inicio, x.fim, x.dias.length]), [['2026-01-02', '2026-01-02', 1], ['2026-01-05', '2026-01-06', 2]]);
  assert.strictEqual(em._corridas([d('2026-01-02'), d('2026-01-03'), d('2026-01-04')], () => true).length, 1);
});

test('rascunho velho: data explícita no texto; episódio que já começou bloqueia a aprovação; contas sem permissão não listam', async () => {
  const o = await preparar(C('p:f1'), [1]); await gerar(o); const [r] = await rascunhos(sup, 'p:f1');
  assert.match(r.corpo, /\d\d\/\d\d/); assert.ok(!/amanhã/.test(r.assunto + r.corpo));
  await em.loja.alterar(d => { d.itens.find(x => x.id === r.id).episodio.inicio = hoje; });       // o dia do episódio chegou
  const [v] = await rascunhos(sup, 'p:f1'); assert.ok(v.pendencias.some(p => /já começou/.test(p)));
  await assert.rejects(em.enviar(sup, { id: r.id }, { modoAuto: false }), /já começou/);
  await assert.rejects(em.listar(tec), /Somente supervisão/);
});

test('editar sem destinatario no payload preserva o e-mail do cliente', async () => {
  const o = await preparar(C('p:f2'), [1]); await gerar(o); const [r] = await rascunhos(sup, 'p:f2');
  const x = await em.editar(sup, { id: r.id, assunto: r.assunto, corpo: r.corpo });
  assert.strictEqual(x.destinatario, 'cliente@exemplo.invalid');
});
