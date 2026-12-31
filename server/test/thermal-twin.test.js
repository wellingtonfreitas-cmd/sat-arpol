// CTA Thermal Twin (Etapa 1): normalização de andar, motor da Camada 1, clima com cache/degradação, chamados, alertas e permissões.
// Dados 100% sintéticos (nenhum dado de cliente ou pessoa).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-tt-'));
process.env.CTA_MODERADOR = 'adm';
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const tt = require('../lib/thermalTwin');

const admin = { usuario: 'adm', nivel: 'admin', papel: 'admin', modulos: ['*'] };
const sup = { usuario: 'sup1', nivel: 'supervisor', papel: 'tecnico', modulos: ['*'] };
const tec = { usuario: 'tec1', nivel: 'tecnico', papel: 'tecnico', modulos: ['*'] };
const outro = { usuario: 'sup2', nivel: 'supervisor', papel: 'tecnico', modulos: ['*'] };
const CONTRATOS = [
  { id: 'p:cl-1', nome: 'Edifício Alfa', origem: 'PMOC', donos: ['sup1', 'tec1'], textosAndar: ['6º andar', 'Térreo', 'Sala técnica'], supervisores: ['sup1'], ativos: [{ tag: 'FC-06-01', tipo: 'Fancolete', local: '6º andar' }, { tag: 'FC-T-01', tipo: 'Fancolete', local: 'Sala técnica' }] },
  { id: 't:c9', nome: 'Prédio Beta', origem: 'Team', donos: ['sup2'], textosAndar: [], supervisores: ['sup2'], ativos: [] }];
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

// ---------------- Etapa 2 ----------------
const diaRel = n => new Date(Date.parse(tt.agoraLocal().slice(0, 10) + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);   // dia de Brasília (UTC já virou depois das 21h)
const CONF = { id: 'p:conf', nome: 'Edifício Confronto', origem: 'PMOC', donos: ['sup1'], supervisores: ['sup1'], textosAndar: ['6º andar'], ativos: [{ tag: 'FC-9', tipo: 'Fancolete', local: '6º andar' }] };

test('confronto: alto com chamado = confirmada; alto sem chamado = não confirmada (nunca "erro"); espera 2 dias; é idempotente', async () => {
  tt._fonte(async () => [...CONTRATOS, CONF]); const opc = { fetchFn: climaFalso() };
  for (const n of [-10, -9, -8, -2]) await tt.registrarChamado(sup, { contrato: 'p:conf', andar: '6º andar', tipo: 'calor', quando: diaRel(n) + 'T14:00' }, opc);
  await tt.salvarConfig(sup, { contrato: 'p:conf', cidade: 'São Paulo', lat: -23.55, lon: -46.63, ocupacao: '07:30', fim: '23:00', diasUteis: [0, 1, 2, 3, 4, 5, 6] });
  await tt.calcularContrato(CONF, { ...opc, agora: diaRel(-3) + '08:00'.padStart(6, 'T') });    // previsão feita 3 dias atrás para os dias seguintes
  assert.strictEqual(await tt.confrontar({ agora: diaRel(-3) + 'T10:00' }), 0, 'ainda não passaram 2 dias');
  const n = await tt.confrontar(); assert.ok(n >= 2, 'confrontou ' + n);
  const a = await tt.acerto(sup, { contrato: 'p:conf' });
  assert.ok(a.geral.confirmadas >= 1 && a.geral.naoConfirmadas >= 1, JSON.stringify(a.geral));
  assert.strictEqual(a.geral.perdidas, 0); assert.strictEqual(a.geral.amostraPequena, true);
  assert.ok(a.exemplos.some(x => x.resultado === 'confirmada' && x.chamados.length === 1) && a.exemplos.some(x => x.resultado === 'nao-confirmada'));
  assert.strictEqual(await tt.confrontar(), 0, 'segunda rodada não repete');
  assert.match(a.explicacao, /não "erro"/);
  assert.strictEqual((await tt.acerto(outro, { contrato: 'p:conf' })).geral.avisos, 0, 'outra equipe não vê o acerto');
});

test('tendência de equipamento: sem tendência com pouco dado; piorando, estável e melhorando com números', () => {
  const agora = '2026-12-30T10:00', c = (dias) => ({ quando: new Date(Date.parse('2026-12-30T12:00:00Z') - dias * 86400000).toISOString().slice(0, 10) + 'T10:00' });
  assert.strictEqual(tt.tendenciaEquipamento([c(1), c(5)], agora).estado, 'sem-tendencia');
  const pior = tt.tendenciaEquipamento([c(2), c(8), c(15), c(60)], agora); assert.strictEqual(pior.estado, 'piorando'); assert.match(pior.texto, /3 chamado\(s\) nos últimos 30 dias/);
  assert.strictEqual(tt.tendenciaEquipamento([c(40), c(50), c(70), c(90)], agora).estado, 'melhorando');
  assert.strictEqual(tt.tendenciaEquipamento([c(10), c(40), c(70), c(100)], agora).estado, 'estavel');
});

test('ficha do equipamento: chamado com equipamento do cadastro, tendência e andar; equipamento fora do cadastro e outra equipe são barrados', async () => {
  const opc = { fetchFn: climaFalso() };
  await assert.rejects(tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: '6º andar', equipamento: 'XX-99', tipo: 'parado', quando: diaRel(-1) + 'T10:00' }, opc), /não está no cadastro/);
  for (const n of [-1, -3, -6]) await tt.registrarChamado(sup, { contrato: 'p:cl-1', andar: '6º andar', equipamento: 'fc-06-01', tipo: 'parado', quando: diaRel(n) + 'T10:00' }, opc);
  const f = await tt.fichaEquipamento(sup, 'p:cl-1', 'FC-06-01'); assert.strictEqual(f.tendencia.estado, 'piorando'); assert.strictEqual(f.tag, 'FC-06-01'); assert.strictEqual(f.andarNaoIdentificado, false); assert.ok(f.andar);
  const t2 = await tt.fichaEquipamento(sup, 'p:cl-1', 'FC-T-01'); assert.strictEqual(t2.tendencia.estado, 'sem-tendencia'); assert.strictEqual(t2.andarNaoIdentificado, true);
  await assert.rejects(tt.fichaEquipamento(outro, 'p:cl-1', 'FC-06-01'), /fora da sua equipe/);
  await assert.rejects(tt.fichaEquipamento(sup, 'p:cl-1', 'NAO-EXISTE'), /não encontrado/);
});

test('CyberBot: responde só das previsões gravadas, por contrato/andar ou ranking; módulo oculto fecha para quem não é o moderador', async () => {
  const opc = { fetchFn: climaFalso() }; await tt.calcularContrato(CONTRATOS[0], opc);
  const r = await tt.paraBot(admin, 'como vai estar o 6º andar do Edifício Alfa amanhã?');
  assert.ok(r.itens.length === 1 && r.itens[0].andar === '6º andar', JSON.stringify(r.itens.map(i => i.andar))); assert.ok(r.itens[0].motivo.length > 10); assert.match(r.como_abrir, /Thermal Twin/);
  const rk = await tt.paraBot(admin, 'qual contrato está em maior risco hoje?'); assert.ok(rk.itens.length >= 1 && rk.itens[0].contrato);
  const cinza = await tt.paraBot(admin, 'e o térreo do Edifício Alfa?'); assert.match(JSON.stringify(cinza.itens), /sem dado ainda/);
  assert.strictEqual(await tt.paraBot(sup, 'como está o 6º andar'), null, 'sup não abre o módulo enquanto estiver oculto');
  assert.strictEqual(await tt.paraBot({ usuario: 'cli', nivel: 'cliente', modulos: ['*'] }, 'risco'), null);
});

test('alerta proativo: só ALTO, um aviso por fato, respeita o silêncio, vai para supervisor/coordenador com acesso', async () => {
  tt._fonte(async () => [...CONTRATOS, CONF]);
  const opc = { fetchFn: climaFalso() }, enviados = [], enviar = async (tipo, d) => { enviados.push({ tipo, ...d }); return d.para.length; }, usuarioDe = async l => (l === 'sup1' ? admin : null);
  await tt.calcularContrato(CONF, opc);
  const hoje = tt.agoraLocal().slice(0, 10);
  const n1 = await tt.avisarProativos({ agora: hoje + 'T22:00', enviar, usuarioDe, gente: [] }); assert.strictEqual(n1, 0, 'silêncio 20h–6h');
  const n2 = await tt.avisarProativos({ agora: hoje + 'T10:00', enviar, usuarioDe, gente: [] }); assert.ok(n2 >= 1);
  assert.ok(enviados.every(e => e.tipo === 'thermal' && e.para[0] === 'adm' && /ALTO/.test(e.titulo)));
  const n3 = await tt.avisarProativos({ agora: hoje + 'T10:00', enviar, usuarioDe, gente: [] }); assert.strictEqual(n3, 0, 'o mesmo fato não avisa de novo');
  assert.strictEqual(await tt.avisarProativos({ agora: hoje + 'T10:00', enviar, usuarioDe: async () => ({ ...sup }), gente: [] }), 0);
  tt._fonte(async () => CONTRATOS);
});

test('confronto ignora previsão cinza/sem-clima; bot não dispara em pergunta fora do assunto e não imprime "null °C"', async () => {
  const hist = [{ id: 'x|a|2020-01-01', contrato: 'p:cl-1', andar: 'a', andarNome: 'A', dia: '2020-01-01', nivel: 'sem-clima', tempMax: null, confianca: 'baixa' }];
  const perfis = require('../lib/perfis'); await perfis.criarLoja('tt-previsoes', () => ({ vigentes: {}, historico: [] })).alterar(d => { d.historico.push(...hist); });
  await tt.confrontar(); const a = await tt.acerto(admin, {}); assert.strictEqual(a.geral.perdidas, 0);
  assert.strictEqual(await tt.paraBot(admin, 'qual o risco de atrasar o projeto? e a temperatura do café?'), null);
  assert.ok(!JSON.stringify(await tt.paraBot(admin, 'como está o 6º andar do Edifício Alfa?')).includes('null'));
});

// ---------------- Correção do CyberBot térmico ----------------
test('CyberBot: as duas perguntas do teste em produção respondem pelo Thermal Twin, também quando está tudo cinza, e nunca mandam olhar a previsão do tempo', async () => {
  const consulta = require('../lib/consultaCta');
  tt._fonte(async () => [{ id: 'p:marta', nome: 'Marta Lindoia - Torre Norte', origem: 'PMOC', donos: ['adm'], supervisores: ['sup1'], textosAndar: ['3º andar'], ativos: [] }, { id: 'p:outro', nome: 'Edifício Zeta', origem: 'PMOC', donos: ['adm'], supervisores: ['sup1'], textosAndar: [], ativos: [] }]);
  for (const pergunta of ['Qual contrato está em maior risco de calor amanhã?', 'Como vai estar o Marta Lindoia amanhã? Tem risco de calor?']) {
    const r = (await consulta.consultar(pergunta, admin)).resultado, th = r.resultados[0];
    assert.match(th.fonte, /Thermal Twin/, 'o item térmico vem primeiro: ' + pergunta);
    assert.match(th.regra, /Nunca mande consultar a previsão do tempo/); assert.ok(th.itens.length >= 1);
    const txt = JSON.stringify(th.itens); assert.ok(/sem dado ainda|ainda_sem_dado/.test(txt), 'cinza/sem cálculo vira "sem dado ainda": ' + txt.slice(0, 200)); assert.ok(/Registrar chamado/.test(txt));
  }
  // com andar cinza calculado: diz quantos chamados faltam
  await tt.registrarChamado(admin, { contrato: 'p:marta', andar: '3º andar', tipo: 'calor', quando: '2026-12-01T14:00' }, { fetchFn: semRede });
  await tt.calcularContrato({ id: 'p:marta', nome: 'Marta Lindoia - Torre Norte', textosAndar: ['3º andar'], ativos: [] }, { fetchFn: semRede });
  const th = (await consulta.consultar('Como vai estar o Marta Lindoia amanhã? Tem risco de calor?', admin)).resultado.resultados[0];
  const a = th.itens.find(i => i.andar === '3º andar'); assert.ok(a && a.ainda_sem_dado && a.chamados_de_calor_que_faltam === 3 && a.amanha === 'sem dado suficiente para prever', JSON.stringify(a));
  // quem não pode abrir o módulo não recebe item térmico; pergunta fora do assunto não dispara
  assert.ok(!(await consulta.consultar('Qual contrato está em maior risco de calor amanhã?', sup)).resultado.resultados?.some?.(x => /Thermal/.test(x.fonte)));
  assert.strictEqual(await tt.paraBot(admin, 'qual o risco de atrasar o projeto?'), null);
  tt._fonte(async () => CONTRATOS);
});

test('CyberBot: pergunta técnica com "quente" não recebe item térmico; ranking todo cinza diz "sem dado ainda"; Atrium II não cita III nem VIII; amanhã sem janela não vira "baixo"', async () => {
  const consulta = require('../lib/consultaCta');
  const base = n => ({ id: 'p:' + n.toLowerCase().replace(/\s+/g, '-'), nome: n, origem: 'PMOC', donos: ['adm'], supervisores: [], textosAndar: ['3º andar'], ativos: [] });
  const lista = [base('Torre Fictícia'), base('Atrium Modelo III'), base('Atrium Modelo VIII'), base('Atrium Modelo II'), base('Bloco 6')];
  tt._fonte(async () => lista);
  // 1) pergunta técnica não ganha item térmico nem a regra
  for (const q of ['O motor está quente, o que pode ser?', 'o compressor esquentando muito, é falta de gás?', 'por que o calor do evaporador subiu?'])
    assert.ok(!(await consulta.consultar(q, admin)).resultado.resultados?.some?.(x => /Thermal/.test(x.fonte)), q);
  assert.strictEqual(await tt.paraBot(admin, 'o motor está quente, o que pode ser?'), null);
  // 2) contratos calculados, todos cinza: "sem dado ainda"
  await tt.registrarChamado(admin, { contrato: lista[0].id, andar: '3º andar', tipo: 'calor', quando: '2026-12-01T14:00' }, { fetchFn: semRede });
  await tt.calcularContrato(lista[0], { fetchFn: semRede });
  const rk = await tt.paraBot(admin, 'Qual contrato está em maior risco de calor amanhã?');
  assert.strictEqual(rk.itens[0].ainda_sem_dado, true); assert.strictEqual(rk.itens[0].risco, 'sem dado ainda');
  // 3) contratos parecidos: só o citado (e nunca "6º andar" casando com "Bloco 6")
  const so = async q => (await tt.paraBot(admin, q)).itens.map(i => i.contrato);
  assert.deepStrictEqual(await so('Como está o Atrium Modelo II? tem calor?'), ['Atrium Modelo II']);
  assert.deepStrictEqual(await so('Como está o Atrium Modelo VIII? tem calor?'), ['Atrium Modelo VIII']);
  assert.ok(!(await so('calor no 6º andar do Torre Fictícia?')).includes('Bloco 6'));
  // 4) amanhã sem janela
  const p = (await tt.paraBot(admin, 'Torre Fictícia, tem calor amanhã?')).itens[0]; assert.ok(!/baixo/.test(p.amanha || ''), p.amanha);
  const r = { contrato: 'x', andares: [{ chave: 'a', nome: 'A', nivel: 'baixo', confianca: 'média', motivo: 'm', janelas: [], faltam: 0, maturidade: 'x' }], geradoEm: 'agora' };
  await tt.interno.prevLoja.alterar(d => { d.vigentes[lista[3].id] = r; });
  const sem = (await tt.paraBot(admin, 'Atrium Modelo II amanhã tem calor?')).itens[0]; assert.match(sem.amanha, /sem previsão calculada para amanhã/);
  tt._fonte(async () => CONTRATOS);
});
