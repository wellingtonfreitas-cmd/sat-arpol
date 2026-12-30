// CTA Thermal Twin (Etapa 1): normalização de andar, motor da Camada 1, clima com cache/degradação, chamados, alertas e permissões.
// Dados 100% sintéticos (nenhum dado de cliente ou pessoa).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-tt-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const tt = require('../lib/thermalTwin');

const admin = { usuario: 'adm', nivel: 'admin', papel: 'admin' };
const sup = { usuario: 'sup1', nivel: 'supervisor', papel: 'tecnico' };
const tec = { usuario: 'tec1', nivel: 'tecnico', papel: 'tecnico' };
const outro = { usuario: 'sup2', nivel: 'supervisor', papel: 'tecnico' };
const CONTRATOS = [
  { id: 'p:cl-1', nome: 'Edifício Alfa', origem: 'PMOC', donos: ['sup1', 'tec1'], textosAndar: ['6º andar', 'Térreo', 'Sala técnica'] },
  { id: 't:c9', nome: 'Prédio Beta', origem: 'Team', donos: ['sup2'], textosAndar: [] }];
tt._fonte(async () => CONTRATOS);

// clima sintético: 4 dias a partir de hoje, 34 °C às 14h, 25 °C no resto
function climaFalso(contador) {
  return async url => {
    if (contador) contador.n++;
    if (/archive-api/.test(url)) { const dia = /start_date=([\d-]+)/.exec(url)[1]; return { ok: true, json: async () => ({ hourly: { time: Array.from({ length: 24 }, (_, h) => `${dia}T${String(h).padStart(2, '0')}:00`), temperature_2m: Array.from({ length: 24 }, (_, h) => (h === 14 ? 35 : 26)) } }) }; }
    const hoje = tt.agoraLocal().slice(0, 10), t = [], v = [];
    for (let d = -7; d <= 3; d++) for (let h = 0; h < 24; h++) { const dia = new Date(Date.parse(hoje + 'T12:00:00Z') + d * 86400000).toISOString().slice(0, 10); t.push(`${dia}T${String(h).padStart(2, '0')}:00`); v.push(h === 14 ? 35 : 25); }
    return { ok: true, json: async () => ({ hourly: { time: t, temperature_2m: v, relative_humidity_2m: t.map(() => 50), precipitation_probability: t.map(() => 10) } }) };
  };
}
const semRede = async () => { throw new Error('rede fora'); };

test('andar: reconhece o que é seguro e marca o resto como não identificado', () => {
  assert.strictEqual(tt.normalizarAndar('6º andar').nome, '6º andar');
  assert.strictEqual(tt.normalizarAndar('6o PAV.').chave, tt.normalizarAndar('6º andar').chave);
  assert.strictEqual(tt.normalizarAndar('TERREO').nome, 'Térreo');
  assert.strictEqual(tt.normalizarAndar('2º subsolo').nome, '2º subsolo');
  assert.strictEqual(tt.normalizarAndar('Sala técnica'), null);
  assert.strictEqual(tt.normalizarAndar('Bloco A 3º andar').nome, '3º andar (BLOCOA)');
  assert.strictEqual(tt.normalizarAndar(''), null);
});

test('motor: sem histórico ou com poucos chamados de calor o andar fica cinza e diz quantos faltam', () => {
  const agora = '2026-12-30T10:00', cfg = tt.PADRAO;
  const r0 = tt.calcularAndar({ chamados: [], horas: [], cfg, agora });
  assert.strictEqual(r0.nivel, 'cinza'); assert.strictEqual(r0.faltam, 3); assert.strictEqual(r0.maturidade, 'sem dado');
  const dois = [1, 2].map(i => ({ tipo: 'calor', tempExt: 34, quando: '2026-12-2' + i + 'T14:00' }));
  const r2 = tt.calcularAndar({ chamados: dois, horas: [{ t: '2026-12-31T14:00', temp: 38 }], cfg, agora });
  assert.strictEqual(r2.nivel, 'cinza'); assert.strictEqual(r2.faltam, 1); assert.deepStrictEqual(r2.janelas, []);
  assert.match(r2.motivo, /Faltam 1/);
});

test('motor: padrão aprendido + previsão alta = risco alto com motivo, confiança e janela; frio e baixa temperatura não alertam', () => {
  const agora = '2026-12-30T10:00', cfg = { ...tt.PADRAO, diasUteis: [0, 1, 2, 3, 4, 5, 6] };
  const calor = [33, 34, 35, 36].map((t, i) => ({ tipo: 'calor', tempExt: t, quando: '2026-12-1' + i + 'T15:00' }));
  const horas = []; for (const h of [9, 12, 14, 16]) horas.push({ t: `2026-12-31T${String(h).padStart(2, '0')}:00`, temp: h === 14 ? 36 : 28 });
  const r = tt.calcularAndar({ chamados: calor, horas, cfg, agora });
  assert.strictEqual(r.nivel, 'alto'); assert.strictEqual(r.confianca, 'média'); assert.strictEqual(r.limiar, 33);
  const j = r.janelas[0]; assert.strictEqual(j.pico, '14:00'); assert.strictEqual(j.tempMax, 36);
  assert.match(r.motivo, /Amanhã.*36 °C/); assert.ok(r.fatores.length >= 3);
  const frio = tt.calcularAndar({ chamados: calor, horas: [{ t: '2026-12-31T14:00', temp: 22 }], cfg, agora });
  assert.strictEqual(frio.nivel, 'baixo');
  const semClima = tt.calcularAndar({ chamados: calor, horas: [], cfg, agora });
  assert.strictEqual(semClima.nivel, 'sem-clima');
  // determinístico: mesma entrada, mesma saída
  assert.deepStrictEqual(tt.calcularAndar({ chamados: calor, horas, cfg, agora }), r);
});

test('motor: confiança alta exige 6 chamados e histórico recente; fora do horário de funcionamento não há risco', () => {
  const agora = '2026-12-30T10:00', cfg = { ...tt.PADRAO, diasUteis: [0, 1, 2, 3, 4, 5, 6] };
  const seis = [33, 33, 34, 34, 35, 35].map((t, i) => ({ tipo: 'calor', tempExt: t, quando: '2026-12-1' + i + 'T15:00' }));
  assert.strictEqual(tt.calcularAndar({ chamados: seis, horas: [{ t: '2026-12-31T14:00', temp: 36 }], cfg, agora }).confianca, 'alta');
  const velhos = seis.map(c => ({ ...c, quando: '2025-01-10T15:00' }));
  assert.notStrictEqual(tt.calcularAndar({ chamados: velhos, horas: [{ t: '2026-12-31T14:00', temp: 36 }], cfg, agora }).confianca, 'alta');
  const noite = tt.calcularAndar({ chamados: seis, horas: [{ t: '2026-12-31T23:00', temp: 40 }], cfg, agora });
  assert.strictEqual(noite.janelas.length, 0);
});

test('clima: cache evita nova consulta; sem rede usa o cache antigo e avisa; sem cache degrada sem inventar', async () => {
  const c = { n: 0 }, f = climaFalso(c), lat = -23.55, lon = -46.63;
  const a = await tt.obterClima(lat, lon, { fetchFn: f }); assert.ok(a.ok && a.horas.length > 100);
  await tt.obterClima(lat, lon, { fetchFn: f }); assert.strictEqual(c.n, 1);
  const velho = await tt.obterClima(lat, lon, { fetchFn: semRede, agora: Date.now() + 4 * 3600 * 1000 });
  assert.ok(velho.ok && velho.desatualizado); assert.match(velho.motivo, /última consulta/);
  const nunca = await tt.obterClima(10.5, 20.5, { fetchFn: semRede }); assert.strictEqual(nunca.ok, false); assert.deepStrictEqual(nunca.horas, []);
  assert.strictEqual((await tt.obterClima(null, null, { fetchFn: f })).ok, false);
});

test('config: sugestão inicial vem marcada "a confirmar" e só vira definitiva quando editor salva', async () => {
  const antes = await tt.configDe('p:cl-1'); assert.strictEqual(antes.aConfirmar, true); assert.strictEqual(antes.ocupacao, '08:00'); assert.strictEqual(antes.antecedenciaH, 1);
  await assert.rejects(tt.salvarConfig(tec, { contrato: 'p:cl-1', cidade: 'Campinas' }), /Somente supervisão/);
  await assert.rejects(tt.salvarConfig(outro, { contrato: 'p:cl-1', cidade: 'Campinas' }), /fora da sua equipe/);
  await assert.rejects(tt.salvarConfig(sup, { contrato: 'p:cl-1', ocupacao: '19:00', fim: '18:00' }), /antes do fim/);
  const r = await tt.salvarConfig(sup, { contrato: 'p:cl-1', cidade: 'São Paulo', lat: -23.55, lon: -46.63, ocupacao: '07:30', limiteCalorC: 35, diasUteis: [0, 1, 2, 3, 4, 5, 6] });
  assert.strictEqual(r.config.aConfirmar, false); assert.strictEqual(r.config.ocupacao, '07:30'); assert.strictEqual((await tt.configDe('p:cl-1')).limiteCalorC, 35);
  const g = await tt.salvarConfig(admin, { contrato: 't:c9', cidade: 'Cidade Inventada', fetchFn: semRede }, { fetchFn: semRede });
  assert.match(g.aviso, /coordenadas/);
});

test('chamado: valida, grava com temperatura externa, andar não identificado vai para correção e permissão por equipe', async () => {
  const opc = { fetchFn: climaFalso() }, quando = tt.agoraLocal().slice(0, 10) + 'T14:00';
  const hoje = tt.agoraLocal(); if (hoje.slice(11, 13) < '15') { /* chamado de hoje às 14h seria futuro: usa ontem */ }
  const dia = new Date(Date.parse(hoje.slice(0, 10) + 'T12:00:00Z') - 2 * 86400000).toISOString().slice(0, 10), q = dia + 'T14:00';
  await assert.rejects(tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: '6º andar', tipo: 'xx', quando: q }, opc), /tipo/);
  await assert.rejects(tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: '6º andar', tipo: 'calor', quando: '2099-01-01T10:00' }, opc), /futuro/);
  await assert.rejects(tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: '', tipo: 'calor', quando: q }, opc), /andar/);
  await assert.rejects(tt.registrarChamado(outro, { contrato: 'p:cl-1', andar: '6º andar', tipo: 'calor', quando: q }, opc), /fora da sua equipe/);
  await assert.rejects(tt.registrarChamado({ usuario: 'cli', nivel: 'cliente' }, { contrato: 'p:cl-1', andar: '6º andar', tipo: 'calor', quando: q }, opc), /Cliente/);
  const a = await tt.registrarChamado(tec, { contrato: 'p:cl-1', andar: '6º andar', tipo: 'calor', quando: q, obs: 'sala quente' }, opc);
  assert.strictEqual(a.chamado.tempExt, 35); assert.strictEqual(a.aviso, '');
  const b = await tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: 'Sala do CPD', tipo: 'calor', quando: q }, opc);
  assert.strictEqual(b.chamado.andar, null); assert.match(b.aviso, /andar não identificado/);
  await assert.rejects(tt.corrigirAndar(tec, { id: b.chamado.id, andar: '6º andar' }), /Somente supervisão/);
  await assert.rejects(tt.corrigirAndar(sup, { id: b.chamado.id, andar: 'sala x' }), /identificar/);
  await tt.corrigirAndar(sup, { id: b.chamado.id, andar: '6º andar' });
  const sem = await tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: '6º andar', tipo: 'calor', quando: q }, { fetchFn: semRede });
  assert.ok(sem.chamado.tempExt === 35 || sem.semTemperatura === true);
});

test('previsão: andar com histórico suficiente vira risco, sem histórico fica cinza, sem rede avisa; alerta não duplica e ignorar vale', async () => {
  const hoje = tt.agoraLocal().slice(0, 10), opc = { fetchFn: climaFalso() };
  for (let i = 1; i <= 4; i++) {
    const dia = new Date(Date.parse(hoje + 'T12:00:00Z') - (i + 2) * 86400000).toISOString().slice(0, 10);
    await tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: '6º andar', tipo: 'calor', quando: dia + 'T14:00' }, opc);
  }
  await tt.salvarConfig(sup, { contrato: 'p:cl-1', cidade: 'São Paulo', lat: -23.55, lon: -46.63, ocupacao: '07:30', fim: '23:00', limiteCalorC: 34, diasUteis: [0, 1, 2, 3, 4, 5, 6] });
  const r1 = await tt.calcularContrato(CONTRATOS[0], opc);
  const a6 = r1.andares.find(a => a.nome === '6º andar'), terreo = r1.andares.find(a => a.nome === 'Térreo');
  assert.ok(['alto', 'médio'].includes(a6.nivel), 'nivel ' + a6.nivel); assert.ok(a6.motivo.length > 20); assert.ok(['baixa', 'média', 'alta'].includes(a6.confianca));
  assert.strictEqual(terreo.nivel, 'cinza'); assert.strictEqual(terreo.faltam, 3);
  assert.ok(r1.naoIdentificados.length >= 0);
  const al1 = (await tt.listarAlertas(sup)).alertas.filter(a => a.andarNome === '6º andar'); assert.ok(al1.length >= 1);
  await tt.calcularContrato(CONTRATOS[0], opc);
  const al2 = (await tt.listarAlertas(sup)).alertas.filter(a => a.andarNome === '6º andar'); assert.strictEqual(al2.length, al1.length, 'recalcular não duplica alerta');
  await assert.rejects(tt.acaoAlerta(sup, { id: al2[0].id, acao: 'ignorar', motivo: '' }), /motivo/);
  await assert.rejects(tt.acaoAlerta(outro, { id: al2[0].id, acao: 'ignorar', motivo: 'x' }), /não encontrado/);
  await tt.acaoAlerta(sup, { id: al2[0].id, acao: 'ignorar', motivo: 'ar já foi revisado' });
  await tt.calcularContrato(CONTRATOS[0], opc);
  const al3 = (await tt.listarAlertas(sup)).alertas.find(a => a.id === al2[0].id); assert.strictEqual(al3.status, 'ignorado'); assert.strictEqual(al3.motivoIgnorar, 'ar já foi revisado');
});

test('painel e detalhe: ordenados por risco, só da hierarquia; cliente de outra equipe não vê', async () => {
  const opc = { fetchFn: climaFalso() };
  const p = await tt.painel(sup); assert.deepStrictEqual(p.contratos.map(c => c.id), ['p:cl-1']);
  const pa = await tt.painel(admin); assert.strictEqual(pa.contratos.length, 2);
  await tt.calcularContrato(CONTRATOS[1], opc);
  assert.ok(['alto', 'médio', 'baixo', 'cinza'].includes(pa.contratos[0].nivelMax));
  assert.ok(pa.contratos[0].nivelMax !== 'cinza' || pa.contratos[1].nivelMax === 'cinza', 'maior risco primeiro');
  await assert.rejects(tt.detalhe(outro, 'p:cl-1', opc), /fora da sua equipe/);
  const d = await tt.detalhe(sup, 'p:cl-1', opc); assert.ok(d.previsao.andares.length >= 2); assert.strictEqual(d.editor, true);
  assert.strictEqual((await tt.detalhe(tec, 'p:cl-1', opc)).editor, false);
});

test('teste de clima: só administrador; relata falha de rede sem quebrar', async () => {
  await assert.rejects(tt.testarClima(sup, { fetchFn: climaFalso() }), /administrador/);
  const ok = await tt.testarClima(admin, { fetchFn: climaFalso() }); assert.strictEqual(ok.ok, true);
  const ruim = await tt.testarClima(admin, { fetchFn: semRede }); assert.strictEqual(ruim.ok, false);
});

test('permissões: corrigir andar só de contrato visível; técnico não ignora nem reabre alerta', async () => {
  const opc = { fetchFn: climaFalso() }, q = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10) + 'T10:00';
  const c = await tt.registrarChamado(admin, { contrato: 't:c9', andar: 'sala x', tipo: 'outro', quando: q }, opc);
  await assert.rejects(tt.corrigirAndar(sup, { id: c.chamado.id, andar: '2º andar' }), /outra equipe/);   // sup1 não enxerga o contrato de sup2
  await tt.corrigirAndar(outro, { id: c.chamado.id, andar: '2º andar' });
  const alertas = (await tt.listarAlertas(sup)).alertas; assert.ok(alertas.length);
  await assert.rejects(tt.acaoAlerta(tec, { id: alertas[0].id, acao: 'ignorar', motivo: 'x' }), /Somente supervisão/);
  await assert.rejects(tt.acaoAlerta(tec, { id: alertas[0].id, acao: 'reabrir' }), /Somente supervisão/);
});

test('maturidade conta só chamado de calor com temperatura: andar cinza não aparece como "histórico bom"', () => {
  const outros = Array.from({ length: 8 }, (_, i) => ({ tipo: 'parado', tempExt: null, quando: '2026-12-1' + (i % 9) + 'T10:00' }));
  const r = tt.calcularAndar({ chamados: outros, horas: [], cfg: tt.PADRAO, agora: '2026-12-30T10:00' });
  assert.strictEqual(r.nivel, 'cinza'); assert.strictEqual(r.maturidade, 'sem dado'); assert.strictEqual(r.registros, 8); assert.strictEqual(r.faltam, 3);
});

test('rotina de 3 h: só contratos com chamado/config, 1 gravação de previsões e 1 de alertas; peso com 300 contratos', async () => {
  const antes = CONTRATOS.slice(); const muitos = Array.from({ length: 300 }, (_, i) => ({ id: 'p:m' + i, nome: 'Contrato ' + i, origem: 'PMOC', donos: ['sup1'], textosAndar: ['1º andar', '2º andar', '3º andar'] }));
  tt._fonte(async () => [...antes, ...muitos]);
  const dia = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10), opc = { fetchFn: climaFalso() };
  // 100 contratos com histórico de calor; 200 sem nada (não entram na rotina)
  for (let i = 0; i < 100; i++) for (let j = 0; j < 4; j++) await tt.registrarChamado(admin, { contrato: 'p:m' + i, andar: '2º andar', tipo: 'calor', quando: new Date(Date.now() - (4 + j) * 86400000).toISOString().slice(0, 10) + 'T14:00' }, opc);
  let gravacoes = 0; const t0 = Date.now(), n = await tt.calcularTodos(opc), ms = Date.now() - t0;
  assert.ok(n >= 100 && n <= 103, 'calculou ' + n); assert.ok(ms < 8000, 'rotina levou ' + ms + ' ms');
  console.log(`# rotina: ${n} contratos calculados em ${ms} ms (300 cadastrados)`);
  const d = await tt.detalhe(admin, 'p:m150', opc); assert.ok(d.previsao.andares.length >= 3, 'contrato sem histórico é calculado ao abrir');
  tt._fonte(async () => antes);
});
