// CTA Thermal Twin (Etapa 1): previsão térmica por andar/área a partir do histórico do próprio CTA + clima gratuito (Open-Meteo).
// Princípios: nada de dado inventado (sem histórico = cinza, com o que falta), toda previsão traz motivo e confiança,
// contratos/hierarquia/ativos são os do CTA (nada cadastrado em dobro). Aqui ficam só chamados de desconforto, config, previsões e alertas.
const crypto = require('crypto');
const perfis = require('./perfis');
const team = require('./team');
const pmoc = require('./pmoc');
const { canonPav } = require('./implantacao');

const cfgLoja = perfis.criarLoja('tt-config', () => ({ contratos: {} }));
const chamLoja = perfis.criarLoja('tt-chamados', () => ({ itens: [], seq: 0 }));
const prevLoja = perfis.criarLoja('tt-previsoes', () => ({ vigentes: {}, historico: [], geradoEm: null }));
const alertLoja = perfis.criarLoja('tt-alertas', () => ({ itens: [] }));
const climaLoja = perfis.criarLoja('tt-clima', () => ({ locais: {}, dias: {} }));

const TIPOS = { calor: 'Calor', frio: 'Frio', parado: 'Equipamento parado', outro: 'Outro' };
const EDITORES = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'];
const MIN_CALOR = 3;                       // chamados de calor com temperatura externa para sair do cinza
const TTL_CLIMA_MS = 3 * 3600 * 1000;
const VERSAO_CALCULO = 1;
const PADRAO = { cidade: 'São Paulo', lat: -23.5505, lon: -46.6333, ocupacao: '08:00', fim: '18:00', antecedenciaH: 1, limiteCalorC: 34, diasUteis: [1, 2, 3, 4, 5] };

const erro = (m, status = 400) => Object.assign(new Error(m), { status });
const txt = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const k = s => String(s || '').toLowerCase();
const semAc = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const num = v => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v))) ? null : Number(v);
const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : null;

// ---------- horário (sempre horário de Brasília, igual ao pedido ao Open-Meteo) ----------
function agoraLocal(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const diaDe = iso => String(iso).slice(0, 10);
const horaDe = iso => String(iso).slice(11, 16);
const diaSemana = dia => new Date(dia + 'T12:00:00Z').getUTCDay();
const somaDias = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const diffDias = (a, b) => Math.round((Date.parse(diaDe(a) + 'T12:00:00Z') - Date.parse(diaDe(b) + 'T12:00:00Z')) / 86400000);
const dataValida = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v)) && !isNaN(Date.parse(String(v) + ':00Z'));

// ---------- andar/área: só aceita o que dá para identificar com segurança ----------
const NOME_ANDAR = { ter: 'Térreo', mez: 'Mezanino', cob: 'Cobertura', atc: 'Ático' };
function normalizarAndar(texto) {
  const original = txt(texto, 80); if (!original) return null;
  const c = canonPav(original); if (!c) return null;
  const m = /^(?:([a-z0-9]+):)?(p\d+|ter|mez|cob|atc|ss\d+)$/.exec(c); if (!m) return null;
  const [, bloco, cod] = m;
  const base = /^p\d+$/.test(cod) ? `${cod.slice(1)}º andar` : /^ss\d+$/.test(cod) ? `${cod.slice(2)}º subsolo` : NOME_ANDAR[cod];
  return { chave: c, nome: bloco ? `${base} (${bloco.toUpperCase()})` : base, ordem: ordemAndar(cod) };
}
function ordemAndar(cod) {
  if (/^p\d+$/.test(cod)) return 100 + Number(cod.slice(1));
  if (/^ss\d+$/.test(cod)) return 50 - Number(cod.slice(2));
  return { ter: 100, mez: 101, atc: 998, cob: 999 }[cod] ?? 500;
}

// ---------- clima (Open-Meteo): cache no servidor, degrada sem rede ----------
async function buscarJson(fetchFn, url, ms = 12000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetchFn(url, { signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}
const chaveLocal = (lat, lon) => `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
const horasDeResposta = j => ((j.hourly && j.hourly.time) || []).map((t, i) => ({ t: String(t).slice(0, 16), temp: num(j.hourly.temperature_2m[i]), umid: num((j.hourly.relative_humidity_2m || [])[i]), chuva: num((j.hourly.precipitation_probability || [])[i]) })).filter(h => h.temp !== null);

// devolve { ok, horas, desatualizado, motivo }: se a rede falhar usa o cache antigo e avisa; sem cache, ok=false
async function obterClima(lat, lon, { fetchFn = globalThis.fetch, agora = Date.now() } = {}) {
  if (num(lat) === null || num(lon) === null) return { ok: false, horas: [], motivo: 'Cidade sem coordenadas: informe latitude e longitude na configuração do contrato.' };
  const chave = chaveLocal(lat, lon), cache = (await climaLoja.ler()).locais[chave];
  if (cache && agora - cache.em < TTL_CLIMA_MS) return { ok: true, horas: cache.horas, desatualizado: false, atualizadoEm: cache.em };
  try {
    const j = await buscarJson(fetchFn, `https://api.open-meteo.com/v1/forecast?latitude=${Number(lat)}&longitude=${Number(lon)}&hourly=temperature_2m,relative_humidity_2m,precipitation_probability&past_days=7&forecast_days=4&timezone=America%2FSao_Paulo`);
    const horas = horasDeResposta(j); if (!horas.length) throw new Error('resposta sem horas');
    await climaLoja.alterar(d => { d.locais[chave] = { em: Date.now(), horas }; });
    return { ok: true, horas, desatualizado: false, atualizadoEm: Date.now() };
  } catch (e) {
    if (cache) return { ok: true, horas: cache.horas, desatualizado: true, atualizadoEm: cache.em, motivo: 'Sem acesso à previsão do tempo agora; usando a última consulta.' };
    return { ok: false, horas: [], motivo: 'Sem acesso à previsão do tempo (' + e.message + '). A previsão usa só o histórico e fica sem temperatura.' };
  }
}
// temperatura externa de um instante passado (para gravar no chamado): cache recente ou arquivo histórico do Open-Meteo
async function temperaturaEm(lat, lon, quando, opc = {}) {
  if (num(lat) === null || num(lon) === null) return null;
  const fetchFn = opc.fetchFn || globalThis.fetch, hora = String(quando).slice(0, 13) + ':00';
  const c = await obterClima(lat, lon, opc);
  const h = c.horas.find(x => x.t === hora); if (h) return h.temp;
  const dia = diaDe(quando), chave = chaveLocal(lat, lon) + '|' + dia;
  let linhas = (await climaLoja.ler()).dias[chave];
  if (!linhas) {
    try {
      const j = await buscarJson(fetchFn, `https://archive-api.open-meteo.com/v1/archive?latitude=${Number(lat)}&longitude=${Number(lon)}&start_date=${dia}&end_date=${dia}&hourly=temperature_2m&timezone=America%2FSao_Paulo`);
      linhas = horasDeResposta(j).map(x => ({ t: x.t, temp: x.temp })); if (!linhas.length) return null;
      await climaLoja.alterar(d => { const ch = Object.keys(d.dias); if (ch.length > 400) for (const x of ch.slice(0, ch.length - 300)) delete d.dias[x]; d.dias[chave] = linhas; });
    } catch { return null; }
  }
  const x = linhas.find(y => y.t === hora); return x ? x.temp : null;
}

// ---------- motor (Camada 1): estatística determinística, tudo rastreável até os chamados ----------
const quantil = (arr, q) => { const s = [...arr].sort((a, b) => a - b); return s[Math.max(0, Math.min(s.length - 1, Math.floor(q * (s.length - 1))))]; };
const maturidade = n => (n === 0 ? 'sem dado' : n < MIN_CALOR ? 'histórico curto' : n < 6 ? 'histórico razoável' : 'histórico bom');

function calcularAndar({ chamados, horas, cfg, agora }) {
  const total = chamados.length;
  const calor = chamados.filter(c => c.tipo === 'calor' && c.tempExt !== null && c.tempExt !== undefined);
  const base = { registros: total, calorComTemperatura: calor.length, maturidade: maturidade(calor.length), faltam: Math.max(0, MIN_CALOR - calor.length), nivel: 'cinza', janelas: [], confianca: 'baixa', motivo: '', fatores: [] };
  if (calor.length < MIN_CALOR) {
    base.motivo = total
      ? `Sem previsão ainda: há ${total} registro(s), mas só ${calor.length} chamado(s) de calor com temperatura externa. Faltam ${base.faltam} chamado(s) de calor para o CTA aprender o padrão deste andar.`
      : `Sem dado ainda neste andar. Registre pelo menos ${MIN_CALOR} chamados de calor para o CTA aprender o padrão.`;
    return base;
  }
  if (!horas.length) { base.nivel = 'sem-clima'; base.motivo = 'O padrão do andar existe, mas não há previsão do tempo disponível agora; sem temperatura prevista não dá para calcular o risco.'; return base; }
  const temps = calor.map(c => c.tempExt), limiar = quantil(temps, 0.25), recente = calor.map(c => c.quando).sort().pop();
  const recencia = diffDias(agora, recente) <= 180;
  base.confianca = calor.length >= 6 && recencia ? 'alta' : calor.length >= 4 ? 'média' : 'baixa';
  base.limiar = limiar; base.fatores = [`${calor.length} chamados de calor com temperatura externa registrada (de ${Math.min(...temps)} °C a ${Math.max(...temps)} °C)`, `limiar de risco do andar: ${limiar} °C`, `último chamado de calor em ${diaDe(recente)}`];
  const [hi, mi] = (cfg.ocupacao || PADRAO.ocupacao).split(':').map(Number), [hf, mf] = (cfg.fim || PADRAO.fim).split(':').map(Number);
  const ini = hi * 60 + mi, fim = hf * 60 + mf, ate = somaDias(diaDe(agora), 3);
  const ordemNivel = { baixo: 0, médio: 1, alto: 2 }, porDia = new Map();
  for (const h of horas) {
    if (h.t < agora.slice(0, 13) + ':00' || diaDe(h.t) > ate) continue;
    const min = Number(horaDe(h.t).slice(0, 2)) * 60 + Number(horaDe(h.t).slice(3));
    if (!(cfg.diasUteis || PADRAO.diasUteis).includes(diaSemana(diaDe(h.t)))) continue;
    if (min < ini - (cfg.antecedenciaH || 1) * 60 || min > fim) continue;
    const nivel = h.temp >= limiar ? 'alto' : h.temp >= limiar - 2 ? 'médio' : 'baixo';
    const a = porDia.get(diaDe(h.t)) || []; a.push({ ...h, nivel }); porDia.set(diaDe(h.t), a);
  }
  for (const [dia, hs] of [...porDia].sort()) {
    const max = hs.reduce((m, h) => Math.max(m, ordemNivel[h.nivel]), 0), nivel = ['baixo', 'médio', 'alto'][max], criticas = hs.filter(h => ordemNivel[h.nivel] === max), pico = criticas.reduce((m, h) => (h.temp > m.temp ? h : m));
    base.janelas.push({ dia, nivel, de: horaDe(criticas[0].t), ate: horaDe(criticas[criticas.length - 1].t), pico: horaDe(pico.t), tempMax: pico.temp, horas: hs.map(h => ({ h: horaDe(h.t), temp: h.temp, nivel: h.nivel })) });
  }
  if (!base.janelas.length) { base.nivel = 'baixo'; base.motivo = 'Nenhuma hora de funcionamento nas próximas 72 horas (dia útil, dentro do horário configurado).'; return base; }
  const pior = base.janelas.reduce((m, j) => (ordemNivel[j.nivel] > ordemNivel[m.nivel] ? j : m)); base.nivel = pior.nivel;
  const quando = pior.dia === diaDe(agora) ? 'hoje' : pior.dia === somaDias(diaDe(agora), 1) ? 'amanhã' : `em ${pior.dia.split('-').reverse().join('/')}`;
  base.motivo = pior.nivel === 'baixo'
    ? `Temperatura prevista até ${pior.tempMax} °C, abaixo do limiar de ${limiar} °C em que este andar costuma ter chamados de calor.`
    : `${quando[0].toUpperCase() + quando.slice(1)}, por volta das ${pior.pico}, a previsão é de ${pior.tempMax} °C lá fora. Este andar já teve ${calor.filter(c => c.tempExt <= pior.tempMax).length} chamado(s) de calor com ${limiar} °C ou mais (o último em ${diaDe(recente)}).`;
  return base;
}

// ---------- contratos (os do CTA: PMOC e Team, sem cadastro paralelo) ----------
let fonteContratos = null;                                  // só os testes trocam
async function todosContratos() {
  if (fonteContratos) return fonteContratos();
  const clientes = (await pmoc.listarClientes()).filter(c => !c.inativo), nomesPm = new Set(clientes.map(c => semAc(c.nome)));
  const doPmoc = clientes.map(c => ({ id: 'p:' + c.id, nome: c.nome, origem: 'PMOC', textosAndar: [...(c.unidades || []), ...(c.ativos || []).flatMap(a => [a.unidade, a.local])].filter(Boolean) }));
  const doTeam = ((await perfis.team.ler()).contratos || []).filter(c => !nomesPm.has(semAc(c.nome))).map(c => ({ id: 't:' + c.id, nome: c.nome, origem: 'Team', textosAndar: [] }));
  return [...doPmoc, ...doTeam];
}
// quem vê o quê: o mesmo critério da aba Contratos do CTA HUB (hierarquia), aplicado no servidor
async function contratosVisiveis(u) {
  const todos = await todosContratos();
  if (fonteContratos) return todos.filter(c => u.nivel === 'admin' || (c.donos || []).map(k).includes(k(u.usuario)));
  if (u.nivel === 'admin') return todos;
  const ids = new Set();
  try { for (const c of (await team.contratosHub(u)).contratos) ids.add('t:' + c.id); } catch {}
  try { for (const c of (await pmoc.contratosHub(u)).contratos) ids.add('p:' + c.id); } catch {}
  const nomes = new Set(); // contrato do Team com o mesmo nome de um do PMOC vale como o do PMOC
  for (const c of todos) if (ids.has(c.id)) nomes.add(semAc(c.nome));
  return todos.filter(c => ids.has(c.id) || nomes.has(semAc(c.nome)));
}
const ehEditor = u => u.nivel === 'admin' || u.papel === 'admin' || EDITORES.includes(u.nivel);
async function contratoDe(u, id) {
  const c = (await contratosVisiveis(u)).find(x => x.id === String(id || ''));
  if (!c) throw erro('Contrato não encontrado ou fora da sua equipe.', 404);
  return c;
}

// ---------- configuração por contrato (valores iniciais são só sugestão: confirmado=false) ----------
async function configDe(id) {
  const g = (await cfgLoja.ler()).contratos[id];
  return g ? { ...PADRAO, ...g, aConfirmar: false } : { ...PADRAO, confirmado: false, aConfirmar: true };
}
async function geocodificar(cidade, fetchFn = globalThis.fetch) {
  try {
    const j = await buscarJson(fetchFn, `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cidade)}&count=1&language=pt&countryCode=BR`);
    const r = j.results && j.results[0]; return r ? { lat: r.latitude, lon: r.longitude } : null;
  } catch { return null; }
}
async function salvarConfig(u, dados, { fetchFn } = {}) {
  if (!ehEditor(u)) throw erro('Somente supervisão, coordenação, gerência ou administrador configuram o contrato.', 403);
  const c = await contratoDe(u, dados.contrato), antes = await configDe(c.id);
  const cidade = txt(dados.cidade, 80) || antes.cidade, ocupacao = hhmm(dados.ocupacao) || antes.ocupacao, fim = hhmm(dados.fim) || antes.fim;
  const ant = num(dados.antecedenciaH), lim = num(dados.limiteCalorC);
  if (ant !== null && (ant < 0 || ant > 6)) throw erro('A antecedência deve ficar entre 0 e 6 horas.');
  if (lim !== null && (lim < 20 || lim > 50)) throw erro('O limite de calor deve ficar entre 20 °C e 50 °C.');
  if (ocupacao >= fim) throw erro('O horário de ocupação deve ser antes do fim.');
  let lat = num(dados.lat), lon = num(dados.lon);
  if (lat === null || lon === null) {
    if (semAc(cidade) !== semAc(antes.cidade) || antes.lat === null) { const g = await geocodificar(cidade, fetchFn); lat = g ? g.lat : null; lon = g ? g.lon : null; }
    else { lat = antes.lat; lon = antes.lon; }
  }
  const dias = Array.isArray(dados.diasUteis) ? dados.diasUteis.map(Number).filter(n => n >= 0 && n <= 6) : antes.diasUteis;
  const nova = { cidade, lat, lon, ocupacao, fim, antecedenciaH: ant !== null ? ant : antes.antecedenciaH, limiteCalorC: lim !== null ? lim : antes.limiteCalorC, diasUteis: dias.length ? dias : antes.diasUteis, confirmado: true, atualizadoPor: u.usuario, atualizadoEm: new Date().toISOString() };
  await cfgLoja.alterar(d => { d.contratos[c.id] = nova; });
  return { config: { ...nova, aConfirmar: false }, aviso: lat === null ? 'Não encontrei as coordenadas da cidade: informe latitude e longitude para ter a previsão do tempo.' : '' };
}

// ---------- chamados de desconforto térmico ----------
async function registrarChamado(u, dados, opc = {}) {
  if (u.nivel === 'cliente') throw erro('Cliente não registra chamado por aqui.', 403);
  const c = await contratoDe(u, dados.contrato), tipo = String(dados.tipo || '');
  if (!TIPOS[tipo]) throw erro('Escolha o tipo: calor, frio, equipamento parado ou outro.');
  const quando = String(dados.quando || '').slice(0, 16), agora = agoraLocal();
  if (!dataValida(quando)) throw erro('Informe a data e a hora do chamado.');
  if (quando > agora) throw erro('A data e a hora do chamado não podem estar no futuro.');
  const andarTexto = txt(dados.andar, 80); if (!andarTexto) throw erro('Informe o andar ou a área.');
  const an = normalizarAndar(andarTexto), cfg = await configDe(c.id);
  const tempExt = tipo === 'calor' || tipo === 'frio' ? await temperaturaEm(cfg.lat, cfg.lon, quando, opc) : null;
  let item;
  await chamLoja.alterar(d => { d.seq++; item = { id: 'tc-' + d.seq, contrato: c.id, andarTexto, andar: an ? an.chave : null, andarNome: an ? an.nome : '', tipo, quando, obs: txt(dados.obs, 500), tempExt, criadoPor: u.usuario, criadoEm: new Date().toISOString() }; d.itens.push(item); });
  return { chamado: item, aviso: an ? '' : 'Não consegui identificar o andar com segurança; o registro ficou em "andar não identificado" para correção.', semTemperatura: (tipo === 'calor' || tipo === 'frio') && tempExt === null };
}
async function corrigirAndar(u, dados) {
  if (!ehEditor(u)) throw erro('Somente supervisão, coordenação, gerência ou administrador corrigem o andar.', 403);
  const an = normalizarAndar(dados.andar); if (!an) throw erro('Não consegui identificar esse andar. Escreva, por exemplo, "6º andar", "Térreo" ou "1º subsolo".');
  const alvo = (await chamLoja.ler()).itens.find(x => x.id === String(dados.id));
  if (!alvo || !(await contratosVisiveis(u)).some(c => c.id === alvo.contrato)) throw erro('Chamado não encontrado ou de outra equipe.', 404);
  let achado = false;
  await chamLoja.alterar(d => { const i = d.itens.find(x => x.id === String(dados.id)); if (i) { achado = true; i.andar = an.chave; i.andarNome = an.nome; i.andarTexto = txt(dados.andar, 80); i.corrigidoPor = u.usuario; } });
  if (!achado) throw erro('Chamado não encontrado.', 404);
  return { ok: true };
}
async function completarTemperaturas(opc = {}) {            // roda na rotina: chamados que ficaram sem temperatura por falta de rede
  const itens = (await chamLoja.ler()).itens.filter(c => (c.tipo === 'calor' || c.tipo === 'frio') && c.tempExt === null); let n = 0;
  for (const c of itens.slice(0, 40)) { const cfg = await configDe(c.contrato), t = await temperaturaEm(cfg.lat, cfg.lon, c.quando, opc); if (t !== null) { await chamLoja.alterar(d => { const x = d.itens.find(y => y.id === c.id); if (x) x.tempExt = t; }); n++; } }
  return n;
}

// ---------- previsão de um contrato, gravada com versão do cálculo; alertas sem duplicar ----------
function andaresDoContrato(contrato, chamados) {
  const m = new Map();
  for (const t of contrato.textosAndar || []) { const a = normalizarAndar(t); if (a) m.set(a.chave, { chave: a.chave, nome: a.nome, ordem: a.ordem, origem: 'cadastro' }); }
  for (const c of chamados) if (c.andar && !m.has(c.andar)) { const a = normalizarAndar(c.andarTexto) || { nome: c.andarNome, ordem: 500 }; m.set(c.andar, { chave: c.andar, nome: c.andarNome || a.nome, ordem: a.ordem, origem: 'chamados' }); }
  return [...m.values()].sort((a, b) => b.ordem - a.ordem);
}
const RISCO = { cinza: 0, 'sem-clima': 0, baixo: 1, médio: 2, alto: 3 };
async function montarContrato(contrato, { fetchFn, agora, chamados }) {
  const cfg = await configDe(contrato.id), clima = await obterClima(cfg.lat, cfg.lon, { fetchFn });
  const andares = andaresDoContrato(contrato, chamados).map(a => ({ ...a, ...calcularAndar({ chamados: chamados.filter(c => c.andar === a.chave), horas: clima.horas, cfg, agora }) }));
  const naoIdentificados = chamados.filter(c => !c.andar).map(c => ({ id: c.id, andarTexto: c.andarTexto, tipo: c.tipo, quando: c.quando }));
  return { contrato: contrato.id, geradoEm: new Date().toISOString(), versao: VERSAO_CALCULO, clima: { ok: clima.ok, desatualizado: !!clima.desatualizado, motivo: clima.motivo || '', atualizadoEm: clima.atualizadoEm || null }, config: cfg, andares, naoIdentificados };
}
function aplicarPrevisao(d, r) {
  d.vigentes[r.contrato] = r; d.geradoEm = r.geradoEm;
  const idx = new Map(d.historico.map(x => [x.id, x]));
  for (const a of r.andares) for (const j of a.janelas) {
    const id = `${r.contrato}|${a.chave}|${j.dia}`, h = idx.get(id);
    if (h) { h.nivel = j.nivel; h.tempMax = j.tempMax; h.atualizadoEm = r.geradoEm; } else { const n = { id, contrato: r.contrato, andar: a.chave, dia: j.dia, nivel: j.nivel, tempMax: j.tempMax, confianca: a.confianca, geradoEm: r.geradoEm, versao: VERSAO_CALCULO }; d.historico.push(n); idx.set(id, n); }
  }
  if (d.historico.length > 3000) d.historico = d.historico.slice(-2500);
}
function aplicarAlertas(d, contrato, r, agora) {
  for (const x of d.itens) if (x.contrato === contrato.id && x.status === 'aberto' && x.dia < diaDe(agora)) x.status = 'vencido';
  for (const a of r.andares) for (const j of a.janelas) {
    if (!(j.nivel === 'alto' || (j.nivel === 'médio' && a.confianca !== 'baixa'))) continue;
    const id = `${contrato.id}|${a.chave}|${j.dia}`, existente = d.itens.find(x => x.id === id);
    const dados = { nivel: j.nivel, janela: `${j.de}–${j.ate}`, pico: j.pico, tempMax: j.tempMax, confianca: a.confianca, motivo: a.motivo, acao: 'Programar uma ronda e conferir a climatização antes do horário de pico; se preciso, registrar uma medição de temperatura no andar.' };
    if (existente) { if (existente.status === 'aberto') Object.assign(existente, dados, { atualizadoEm: new Date().toISOString() }); }   // mesmo fato = mesmo alerta; ignorado continua ignorado
    else d.itens.push({ id, contrato: contrato.id, contratoNome: contrato.nome, andar: a.chave, andarNome: a.nome, dia: j.dia, status: 'aberto', criadoEm: new Date().toISOString(), ...dados });
  }
  if (d.itens.length > 2000) d.itens = d.itens.slice(-1500);
}
async function calcularContrato(contrato, { fetchFn, agora = agoraLocal() } = {}) {
  const chamados = (await chamLoja.ler()).itens.filter(c => c.contrato === contrato.id);
  const r = await montarContrato(contrato, { fetchFn, agora, chamados });
  await prevLoja.alterar(d => aplicarPrevisao(d, r)); await alertLoja.alterar(d => aplicarAlertas(d, contrato, r, agora));
  return r;
}
// Rotina: só contratos que já têm chamado ou configuração confirmada (os demais são calculados quando alguém os abre).
// Faz UMA gravação de previsões e UMA de alertas no fim, não uma por contrato (no banco cada gravação é uma ida à rede).
async function calcularTodos({ fetchFn, agora = agoraLocal() } = {}) {
  await completarTemperaturas({ fetchFn });
  const itens = (await chamLoja.ler()).itens, porContrato = new Map(); for (const c of itens) { const l = porContrato.get(c.contrato) || []; l.push(c); porContrato.set(c.contrato, l); }
  const cfgs = (await cfgLoja.ler()).contratos, feitos = [];
  for (const c of await todosContratos()) {
    if (!porContrato.has(c.id) && !(cfgs[c.id] && cfgs[c.id].confirmado)) continue;
    try { feitos.push([c, await montarContrato(c, { fetchFn, agora, chamados: porContrato.get(c.id) || [] })]); } catch (e) { console.warn('[thermal] contrato', c.id, e.message); }
  }
  if (feitos.length) { await prevLoja.alterar(d => { for (const [, r] of feitos) aplicarPrevisao(d, r); }); await alertLoja.alterar(d => { for (const [c, r] of feitos) aplicarAlertas(d, c, r, agora); }); }
  return feitos.length;
}

// ---------- leitura para as telas ----------
const resumo = r => { const lista = r ? r.andares : []; const max = lista.reduce((m, a) => Math.max(m, RISCO[a.nivel] || 0), 0); return { nivelMax: ['cinza', 'baixo', 'médio', 'alto'][max], semDado: lista.filter(a => a.nivel === 'cinza').length, andares: lista.length, naoIdentificados: r ? r.naoIdentificados.length : 0 }; };
async function painel(u) {
  const vis = await contratosVisiveis(u), prev = (await prevLoja.ler()).vigentes, alertas = (await alertLoja.ler()).itens.filter(a => a.status === 'aberto');
  const lista = vis.map(c => { const r = prev[c.id], motivo = r ? (r.andares.filter(a => a.nivel === 'alto' || a.nivel === 'médio')[0] || {}).motivo || '' : ''; return { id: c.id, nome: c.nome, origem: c.origem, calculado: !!r, geradoEm: r ? r.geradoEm : null, ...resumo(r), motivo, alertasAbertos: alertas.filter(a => a.contrato === c.id).length, aConfirmar: !(r && r.config && r.config.confirmado) }; });
  lista.sort((a, b) => (RISCO[b.nivelMax] || 0) - (RISCO[a.nivelMax] || 0) || b.alertasAbertos - a.alertasAbertos || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { eu: { usuario: u.usuario, nivel: u.nivel, editor: ehEditor(u) }, tipos: TIPOS, contratos: lista };
}
async function detalhe(u, id, opc = {}) {
  const c = await contratoDe(u, id); let r = (await prevLoja.ler()).vigentes[c.id];
  if (!r || Date.now() - Date.parse(r.geradoEm) > 3600000) r = await calcularContrato(c, opc);
  const alertas = (await alertLoja.ler()).itens.filter(a => a.contrato === c.id && a.status !== 'vencido').sort((a, b) => a.dia.localeCompare(b.dia));
  const chamados = (await chamLoja.ler()).itens.filter(x => x.contrato === c.id).sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, 60);
  return { contrato: { id: c.id, nome: c.nome, origem: c.origem }, previsao: r, alertas, chamados, editor: ehEditor(u), tipos: TIPOS };
}
async function acaoAlerta(u, dados) {
  if (!ehEditor(u)) throw erro('Somente supervisão, coordenação, gerência ou administrador ignoram ou reabrem alertas.', 403);
  let achado = null;
  const vis = new Set((await contratosVisiveis(u)).map(c => c.id));
  await alertLoja.alterar(d => { const a = d.itens.find(x => x.id === String(dados.id)); if (!a || !vis.has(a.contrato)) return; achado = a;
    if (dados.acao === 'ignorar') { const m = txt(dados.motivo, 300); if (!m) throw erro('Diga o motivo para ignorar o alerta.'); Object.assign(a, { status: 'ignorado', motivoIgnorar: m, ignoradoPor: u.usuario, ignoradoEm: new Date().toISOString() }); }
    else if (dados.acao === 'reabrir') Object.assign(a, { status: 'aberto', motivoIgnorar: '' });
    else throw erro('Ação inválida.'); });
  if (!achado) throw erro('Alerta não encontrado.', 404);
  return { ok: true };
}
async function listarAlertas(u) {
  const vis = new Set((await contratosVisiveis(u)).map(c => c.id));
  return { alertas: (await alertLoja.ler()).itens.filter(a => vis.has(a.contrato) && a.status !== 'vencido').sort((a, b) => a.dia.localeCompare(b.dia) || (b.nivel === 'alto') - (a.nivel === 'alto')) };
}
async function testarClima(u, opc = {}) {
  if (u.nivel !== 'admin' && u.papel !== 'admin') throw erro('Somente o administrador testa a conexão com o clima.', 403);
  const r = await obterClima(PADRAO.lat, PADRAO.lon, { ...opc, agora: Date.now() + TTL_CLIMA_MS + 1 });   // ignora o cache para testar a rede de verdade
  return { ok: r.ok && !r.desatualizado, horas: r.horas.length, motivo: r.motivo || '' };
}

module.exports = { TIPOS, MIN_CALOR, PADRAO, normalizarAndar, calcularAndar, obterClima, temperaturaEm, configDe, salvarConfig, registrarChamado, corrigirAndar, completarTemperaturas, calcularContrato, calcularTodos, painel, detalhe, acaoAlerta, listarAlertas, testarClima, agoraLocal, contratosVisiveis, _fonte: f => { fonteContratos = f; } };
