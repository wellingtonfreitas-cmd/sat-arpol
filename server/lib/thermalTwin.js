// CTA Thermal Twin (Etapa 1): previsão térmica por andar/área a partir do histórico do próprio CTA + clima gratuito (Open-Meteo).
// Princípios: nada de dado inventado (sem histórico = cinza, com o que falta), toda previsão traz motivo e confiança,
// contratos/hierarquia/ativos são os do CTA (nada cadastrado em dobro). Aqui ficam só chamados de desconforto, config, previsões e alertas.
const crypto = require('crypto');
const perfis = require('./perfis');
const team = require('./team');
const pmoc = require('./pmoc');
const auth = require('./auth');
const avisos = require('./avisos');
const projetos = require('./projetos');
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
const PADRAO = { cidade: 'São Paulo', lat: -23.5505, lon: -46.6333, ocupacao: '08:00', fim: '18:00', antecedenciaH: 1, limiteCalorC: 34, diasUteis: [1, 2, 3, 4, 5], silencioDe: '20:00', silencioAte: '06:00', alertaMinimo: 'alto', limiteFrioC: 12, quedaFrioC: 8, gatilhos: { calor: true, onda: true, frio: true, andar: true, perda: true, normal: true } };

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
  const sistema = { usuario: 'cta-sistema', nivel: 'admin', papel: 'admin' }, supPm = new Map();
  try { for (const c of (await pmoc.contratosHub(sistema)).contratos) supPm.set(c.id, c.supervisores && c.supervisores.length ? c.supervisores : [c.supervisor].filter(Boolean)); } catch {}
  const clientes = (await pmoc.listarClientes()).filter(c => !c.inativo), nomesPm = new Set(clientes.map(c => semAc(c.nome)));
  const doPmoc = clientes.map(c => ({ id: 'p:' + c.id, nome: c.nome, origem: 'PMOC', supervisores: supPm.get(c.id) || [], contato: c.contato || '', email: c.email || '', ativos: (c.ativos || []).map(a => ({ tag: a.tag, tipo: a.tipo, local: a.local, unidade: a.unidade })), textosAndar: [...(c.unidades || []), ...(c.ativos || []).flatMap(a => [a.unidade, a.local])].filter(Boolean) }));
  const doTeam = ((await perfis.team.ler()).contratos || []).filter(c => !c.absorvidoPor && !nomesPm.has(semAc(c.nome))).map(c => ({ id: 't:' + c.id, nome: c.nome, origem: 'Team', supervisores: team.donosDe(c), contato: c.contatoCliente || c.cliente || '', email: c.emailCliente || '', ativos: [], textosAndar: [] }));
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
const gatilhosDe = (novo, antes) => Object.fromEntries(Object.keys(PADRAO.gatilhos).map(g => [g, novo && typeof novo === 'object' && g in novo ? !!novo[g] : (antes && g in antes ? !!antes[g] : true)]));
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
  const nova = { cidade, lat, lon, ocupacao, fim, antecedenciaH: ant !== null ? ant : antes.antecedenciaH, limiteCalorC: lim !== null ? lim : antes.limiteCalorC, diasUteis: dias.length ? dias : antes.diasUteis, silencioDe: hhmm(dados.silencioDe) || antes.silencioDe, silencioAte: hhmm(dados.silencioAte) || antes.silencioAte, alertaMinimo: 'alto', limiteFrioC: num(dados.limiteFrioC) !== null ? num(dados.limiteFrioC) : antes.limiteFrioC, quedaFrioC: num(dados.quedaFrioC) !== null ? num(dados.quedaFrioC) : antes.quedaFrioC, gatilhos: gatilhosDe(dados.gatilhos, antes.gatilhos), confirmado: true, atualizadoPor: u.usuario, atualizadoEm: new Date().toISOString() };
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
  const eq = txt(dados.equipamento, 100); let equipamento = '';
  if (eq) { const at = (c.ativos || []).find(x => k(x.tag) === k(eq)); if (!at) throw erro('Este equipamento não está no cadastro do contrato.'); equipamento = at.tag; }
  const tempExt = tipo === 'calor' || tipo === 'frio' ? await temperaturaEm(cfg.lat, cfg.lon, quando, opc) : null;
  let item;
  await chamLoja.alterar(d => { d.seq++; item = { id: 'tc-' + d.seq, contrato: c.id, andarTexto, andar: an ? an.chave : null, andarNome: an ? an.nome : '', equipamento, tipo, quando, obs: txt(dados.obs, 500), tempExt, criadoPor: u.usuario, criadoEm: new Date().toISOString() }; d.itens.push(item); });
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
    if (h) { h.nivel = j.nivel; h.tempMax = j.tempMax; h.atualizadoEm = r.geradoEm; } else { const n = { id, contrato: r.contrato, andar: a.chave, andarNome: a.nome, dia: j.dia, nivel: j.nivel, tempMax: j.tempMax, confianca: a.confianca, geradoEm: r.geradoEm, versao: VERSAO_CALCULO }; d.historico.push(n); idx.set(id, n); }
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
async function calcularTodos({ fetchFn, agora = agoraLocal(), enviar } = {}) {
  await completarTemperaturas({ fetchFn }); await confrontar({ agora });
  const itens = (await chamLoja.ler()).itens, porContrato = new Map(); for (const c of itens) { const l = porContrato.get(c.contrato) || []; l.push(c); porContrato.set(c.contrato, l); }
  const cfgs = (await cfgLoja.ler()).contratos, feitos = [];
  for (const c of await todosContratos()) {
    if (!porContrato.has(c.id) && !(cfgs[c.id] && cfgs[c.id].confirmado)) continue;
    try { feitos.push([c, await montarContrato(c, { fetchFn, agora, chamados: porContrato.get(c.id) || [] })]); } catch (e) { console.warn('[thermal] contrato', c.id, e.message); }
  }
  if (feitos.length) { await prevLoja.alterar(d => { for (const [, r] of feitos) aplicarPrevisao(d, r); }); await alertLoja.alterar(d => { for (const [c, r] of feitos) aplicarAlertas(d, c, r, agora); }); }
  await avisarProativos({ agora, enviar }).catch(e => console.warn('[thermal] avisos:', e.message));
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
  return { contrato: { id: c.id, nome: c.nome, origem: c.origem, ativos: (c.ativos || []).map(a => ({ tag: a.tag, tipo: a.tipo })) }, previsao: r, alertas, chamados, editor: ehEditor(u), tipos: TIPOS };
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


// ---------- Etapa 2: confronto previsão × realidade ----------
// Chamado ausente não prova que o andar estava bem (nem todo calor vira chamado). Por isso "alto/médio sem chamado" é NÃO CONFIRMADA, não erro.
// O confronto espera 2 dias para dar tempo de registrar chamados atrasados.
async function confrontar({ agora = agoraLocal() } = {}) {
  const limite = somaDias(diaDe(agora), -2), cham = (await chamLoja.ler()).itens; let n = 0;
  const pend = (await prevLoja.ler()).historico.some(h => !h.resultado && h.dia <= limite); if (!pend) return 0;
  await prevLoja.alterar(d => {
    for (const h of d.historico) {
      if (h.resultado || h.dia > limite) continue;
      if (!['alto', 'médio', 'baixo'].includes(h.nivel)) { h.resultado = 'sem-previsao'; h.confrontadoEm = new Date().toISOString(); continue; }   // cinza/sem-clima não é previsão baixa
      const calor = cham.filter(c => c.contrato === h.contrato && c.andar === h.andar && c.tipo === 'calor' && diaDe(c.quando) === h.dia), prevista = h.nivel === 'alto' || h.nivel === 'médio';
      h.resultado = prevista ? (calor.length ? 'confirmada' : 'nao-confirmada') : (calor.length ? 'errou' : 'sem-ocorrencia');
      h.chamados = calor.map(c => c.id).slice(0, 5); h.confrontadoEm = new Date().toISOString(); n++;
    }
  });
  return n;
}
async function acerto(u, { contrato } = {}) {
  const vis = await contratosVisiveis(u), nomes = new Map(vis.map(c => [c.id, c.nome])), cham = new Map((await chamLoja.ler()).itens.map(c => [c.id, c]));
  const itens = (await prevLoja.ler()).historico.filter(h => h.resultado && h.resultado !== 'sem-previsao' && nomes.has(h.contrato) && (!contrato || h.contrato === contrato));
  const somar = lista => { const o = { avisos: 0, confirmadas: 0, naoConfirmadas: 0, perdidas: 0, semOcorrencia: 0 }; for (const h of lista) { if (h.resultado === 'confirmada') { o.avisos++; o.confirmadas++; } else if (h.resultado === 'nao-confirmada') { o.avisos++; o.naoConfirmadas++; } else if (h.resultado === 'errou') o.perdidas++; else o.semOcorrencia++; } o.taxaConfirmacao = o.avisos ? Math.round(100 * o.confirmadas / o.avisos) : null; o.amostraPequena = o.avisos < 10; return o; };
  const agrupar = chave => [...itens.reduce((m, h) => { const g = m.get(chave(h)) || []; g.push(h); m.set(chave(h), g); return m; }, new Map())];
  return {
    geral: somar(itens),
    porContrato: agrupar(h => h.contrato).map(([id, l]) => ({ contrato: id, nome: nomes.get(id), ...somar(l) })).sort((a, b) => b.avisos - a.avisos),
    porAndar: agrupar(h => h.contrato + '|' + h.andar).map(([, l]) => ({ contrato: l[0].contrato, nome: nomes.get(l[0].contrato), andar: l[0].andarNome || l[0].andar, ...somar(l) })).sort((a, b) => b.avisos - a.avisos).slice(0, 40),
    exemplos: itens.filter(h => h.resultado !== 'sem-ocorrencia').sort((a, b) => b.dia.localeCompare(a.dia)).slice(0, 12).map(h => ({ dia: h.dia, contrato: nomes.get(h.contrato), andar: h.andarNome || h.andar, previsto: h.nivel, tempMax: h.tempMax, confianca: h.confianca, resultado: h.resultado, chamados: (h.chamados || []).map(id => cham.get(id)).filter(Boolean).map(c => ({ id: c.id, quando: c.quando, obs: c.obs })) })),
    explicacao: 'Um aviso alto/médio é "confirmado" quando houve chamado de calor no andar naquele dia. Sem chamado, fica "não confirmado" (pode ser calor que ninguém registrou), não "erro". "Perdida" = previsão baixa e houve chamado de calor.'
  };
}

// ---------- Etapa 2: tendência por equipamento (Camada 2, a partir dos chamados; sem medição numérica no CTA ainda) ----------
function tendenciaEquipamento(chamados, agora = agoraLocal()) {
  const hoje = diaDe(agora), n = chamados.length, dias = c => diffDias(hoje, c.quando);
  const rec = chamados.filter(c => dias(c) <= 30).length, ant = chamados.filter(c => dias(c) > 30 && dias(c) <= 120).length, base = +(ant / 3).toFixed(1);
  const datas = chamados.map(c => diaDe(c.quando)).sort(), inter = datas.slice(1).map((d, i) => diffDias(d, datas[i])), medio = inter.length ? Math.round(inter.reduce((a, b) => a + b, 0) / inter.length) : null;
  if (n < MIN_CALOR) return { estado: 'sem-tendencia', total: n, texto: `Sem tendência calculável ainda: ${n} chamado(s) para este equipamento (mínimo ${MIN_CALOR}).`, faltam: MIN_CALOR - n };
  const estado = rec >= 2 && rec > base * 1.5 ? 'piorando' : (ant >= 3 && rec < base * 0.5 ? 'melhorando' : 'estavel');
  const rot = { piorando: 'Piorando', melhorando: 'Melhorando', estavel: 'Estável' }[estado];
  return { estado, total: n, ultimos30: rec, mediaMensalAnterior: base, intervaloMedioDias: medio, texto: `${rot}: ${rec} chamado(s) nos últimos 30 dias contra média de ${base} por mês nos 3 meses anteriores${medio !== null ? `; intervalo médio entre chamados de ${medio} dia(s)` : ''}.` };
}
async function fichaEquipamento(u, contratoId, tag) {
  const c = await contratoDe(u, contratoId), at = (c.ativos || []).find(x => k(x.tag) === k(tag)); if (!at) throw erro('Equipamento não encontrado neste contrato.', 404);
  const cham = (await chamLoja.ler()).itens.filter(x => x.contrato === c.id && k(x.equipamento) === k(at.tag)).sort((a, b) => b.quando.localeCompare(a.quando));
  const an = normalizarAndar(at.local) || normalizarAndar(at.unidade), r = (await prevLoja.ler()).vigentes[c.id], andar = an && r ? r.andares.find(x => x.chave === an.chave) : null;
  return { disponivel: true, contrato: { id: c.id, nome: c.nome }, tag: at.tag, tendencia: tendenciaEquipamento(cham), ultimos: cham.slice(0, 5).map(x => ({ quando: x.quando, tipo: TIPOS[x.tipo], obs: x.obs })), andar: andar ? { nome: andar.nome, nivel: andar.nivel, confianca: andar.confianca, motivo: andar.motivo } : null, andarNaoIdentificado: !an };
}
async function podeUsar(u) { return !!u && u.nivel !== 'cliente' && auth.podeAbrir(u, 'thermal') && await projetos.podeAbrirOculto(u, 'thermal'); }

// ---------- Etapa 2: CyberBot (respostas só das previsões gravadas; nada de número inventado) ----------
const TERMO_PREDIO = /(\d+\s*(o|º|°)?\s*(andar|pav)|andar|pavimento|terreo|cobertura|predio|edificio|contrato|ar condicionado|climatiz|fancolete|chiller|thermal|termico|desconforto|onda de calor)/;
const GENERICAS = new Set('edificio predio torre bloco empresarial centro condominio contrato como esta estar vai qual risco calor amanha hoje tem para sobre'.split(' '));
const ROMANO = /^(ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/;
const semAndar = t => semAc(t).replace(/\d+\s*(o|º|°)?\s*(andar|pav\w*)/g, ' ');                 // "6º andar" não é número de torre
// palavras que identificam o contrato: nomes (4+ letras), números e algarismos romanos (Atrium II ≠ Atrium III)
const sig = t => [...new Set(semAc(t).split(/[^a-z0-9]+/).filter(w => (w.length >= 4 && !GENERICAS.has(w)) || /^\d+$/.test(w) || ROMANO.test(w)))];
// o contrato é "citado" quando as palavras que o identificam aparecem na pergunta (ex.: "Marta Lindoia" para "Marta Lindoia - Torre Norte");
// ordem: nome completo primeiro, depois pela força do casamento
function contratosCitados(t, vis) {
  const q = new Set(sig(semAndar(t))), tc = semAc(t);
  return vis.map(c => { const nome = sig(c.nome), hits = nome.filter(w => q.has(w)).length, completo = tc.includes(semAc(c.nome));
    const extras = nome.filter(w => (/^\d+$/.test(w) || ROMANO.test(w)) && !q.has(w)).length;                           // número/romano do contrato que a pergunta não citou
    return { c, completo, hits, extras, forca: nome.length ? hits / nome.length : 0, ok: completo || (nome.length && hits >= Math.min(2, nome.length) && !extras) }; })
    .filter(x => x.ok).sort((x, y) => (y.completo - x.completo) || (y.forca - x.forca) || (y.hits - x.hits)).map(x => x.c);
}
const COMO_REGISTRAR = 'No CTA Thermal Twin, abra o contrato › aba Chamados › "+ Registrar chamado" (tipo calor, andar e horário). Com 3 chamados de calor no andar, o mapa sai do cinza.';
async function paraBot(u, pergunta) {
  if (!(await podeUsar(u))) return null;
  const vis = await contratosVisiveis(u), prev = (await prevLoja.ler()).vigentes, t = semAc(pergunta), hoje = diaDe(agoraLocal()), amanha = somaDias(hoje, 1);
  const citados = contratosCitados(t, vis);
  if (!citados.length && !TERMO_PREDIO.test(t)) return null;
  const m = /(\d+)\s*(?:o|º|°)?\s*(?:andar|pav|pavimento)|\b(terreo|cobertura|mezanino|subsolo)\b/.exec(t), an = m ? normalizarAndar(m[0]) : null, itens = [];
  const fmt = (c, r, a) => {
    const cinza = a.nivel === 'cinza' || a.nivel === 'sem-clima', jan = a.janelas.find(j => j.dia === amanha);
    return { contrato: c.nome, andar: a.nome, risco: ROTULO_RISCO[a.nivel] || a.nivel, confianca: cinza ? undefined : a.confianca, motivo: a.motivo,
      ...(a.nivel === 'cinza' ? { ainda_sem_dado: true, chamados_de_calor_que_faltam: a.faltam, como_registrar: COMO_REGISTRAR } : {}),
      amanha: cinza ? 'sem dado suficiente para prever' : !jan ? 'sem previsão calculada para amanhã (fim de semana, fora do horário de funcionamento ou previsão desatualizada)' : jan.nivel === 'baixo' ? 'risco baixo' : `${jan.nivel}, ${jan.de}–${jan.ate}, pico ${jan.pico}${jan.tempMax == null ? '' : ` (${jan.tempMax} °C)`}`,
      proximos_dias: a.janelas.filter(j => j.nivel !== 'baixo').slice(0, 3).map(j => `${j.dia}: ${j.nivel}, ${j.de}–${j.ate}, pico ${j.pico}${j.tempMax == null ? '' : ` (${j.tempMax} °C)`}`), previsao_gerada_em: r.geradoEm };
  };
  if (citados.length) {
    for (const c of citados.slice(0, 3)) {
      const r = prev[c.id];
      if (!r) { itens.push({ contrato: c.nome, risco: 'sem dado ainda', ainda_sem_dado: true, aviso: 'O Thermal Twin ainda não calculou este contrato (sem chamados de calor registrados).', como_registrar: COMO_REGISTRAR }); continue; }
      const lista = r.andares.filter(a => !an || a.chave === an.chave);
      if (!lista.length) itens.push({ contrato: c.nome, risco: 'sem dado ainda', ainda_sem_dado: true, aviso: an ? `Não há dado do ${an.nome} neste contrato.` : 'Ainda não há andares conhecidos neste contrato.', como_registrar: COMO_REGISTRAR });
      const ord = [...lista].sort((x, y) => (RISCO[y.nivel] || 0) - (RISCO[x.nivel] || 0));
      for (const a of ord.slice(0, 12)) itens.push(fmt(c, r, a));
    }
  } else {
    const calc = vis.filter(c => prev[c.id]);
    const rank = calc.map(c => { const r = prev[c.id], max = r.andares.reduce((mm, a) => Math.max(mm, RISCO[a.nivel] || 0), 0); return { max, c, r, top: r.andares.find(a => (RISCO[a.nivel] || 0) === max) }; }).filter(x => x.max >= 2).sort((a, b) => b.max - a.max).slice(0, 8);
    for (const x of rank) itens.push(fmt(x.c, x.r, x.top));
    const semNada = !calc.some(c => prev[c.id].andares.some(a => a.nivel !== 'cinza' && a.nivel !== 'sem-clima'));   // há contrato calculado, mas todo andar está cinza/sem-clima
    if (!itens.length) itens.push({ risco: semNada ? 'sem dado ainda' : 'nenhum contrato com risco médio ou alto', ainda_sem_dado: semNada, contratos_com_previsao_calculada: calc.length, contratos_sem_previsao_ainda: vis.length - calc.length,
      aviso: semNada ? 'Ainda não há dado suficiente para prever: os andares calculados estão sem histórico de chamados de calor (cinza) ou sem previsão do tempo. Não é "tudo bem", é "sem dado ainda".' : 'Nenhum contrato da sua equipe tem risco médio ou alto nas próximas 72 h; alguns andares ainda estão sem dado suficiente (cinza), então "sem risco" não significa "tudo bem" onde não há histórico.', como_registrar: COMO_REGISTRAR });
  }
  return { fonte: 'CTA Thermal Twin · previsões gravadas', itens, como_abrir: 'CTA HUB › módulo CTA Thermal Twin (mapa térmico e linha do tempo)',
    regra: 'PERGUNTA TÉRMICA: responda o risco SOMENTE a partir destes itens. Nunca mande consultar a previsão do tempo, nunca invente temperatura ou risco. Se estiver sem dado ainda, diga isso, quantos chamados de calor faltam e como registrar.' };
}
const ROTULO_RISCO = { alto: 'alto', médio: 'médio', baixo: 'baixo', cinza: 'sem dado ainda', 'sem-clima': 'sem previsão do tempo' };

// ---------- Etapa 2: alerta proativo (avisos internos do CTA; só risco ALTO; silêncio configurável; um aviso por fato) ----------
const emSilencio = (h, de, ate) => (de > ate ? (h >= de || h < ate) : (h >= de && h < ate));
async function avisarProativos({ agora = agoraLocal(), enviar = avisos.notificar, usuarioDe = auth.usuarioPorLogin, gente: gentePre } = {}) {
  const contratos = new Map((await todosContratos()).map(c => [c.id, c])), gente = gentePre || (await auth.listarPublico()).filter(x => x.ativo), cfgs = (await cfgLoja.ler()).contratos, marcar = [];
  let n = 0;
  for (const a of (await alertLoja.ler()).itens) {
    if (a.status !== 'aberto' || a.nivel !== 'alto' || a.avisadoEm || a.dia < diaDe(agora)) continue;
    const c = contratos.get(a.contrato); if (!c) continue;
    const cfg = { ...PADRAO, ...(cfgs[a.contrato] || {}) };
    if (emSilencio(horaDe(agora), cfg.silencioDe, cfg.silencioAte)) continue;               // fica aberto e avisa fora do horário de silêncio
    const co = team.coordenadorDe(gente, (c.supervisores || [])[0]), para = [];
    for (const l of [...new Set([...(c.supervisores || []), co && co.usuario].filter(Boolean))]) { const pu = await usuarioDe(l); if (pu && await podeUsar(pu)) para.push(pu.usuario); }
    if (!para.length) continue;
    const ok = await enviar('thermal', { titulo: `Risco térmico ALTO: ${c.nome} · ${a.andarNome}`, texto: `${a.dia.split('-').reverse().join('/')} ${a.janela}, pico ${a.pico}${a.tempMax == null ? '' : ` (${a.tempMax} °C)`}. ${a.motivo} Confiança ${a.confianca}.`, para, de: { usuario: 'cta-thermal', nome: 'CTA Thermal Twin' } });
    if (Number(ok) > 0) { marcar.push(a.id); n++; }   // notificar() devolve quantas pessoas receberam (0 = ninguém)
  }
  if (marcar.length) await alertLoja.alterar(d => { for (const x of d.itens) if (marcar.includes(x.id)) x.avisadoEm = new Date().toISOString(); });
  return n;
}

module.exports = { interno: { get cfgLoja() { return cfgLoja; }, get prevLoja() { return prevLoja; }, get chamLoja() { return chamLoja; }, configDe, todosContratos, contratosVisiveis, contratoDe, ehEditor, erro, txt, diaDe, horaDe, somaDias, diaSemana, agoraLocal, semAc }, confrontar, acerto, tendenciaEquipamento, fichaEquipamento, paraBot, avisarProativos, podeUsar, emSilencio, TIPOS, MIN_CALOR, PADRAO, normalizarAndar, calcularAndar, obterClima, temperaturaEm, configDe, salvarConfig, registrarChamado, corrigirAndar, completarTemperaturas, calcularContrato, calcularTodos, painel, detalhe, acaoAlerta, listarAlertas, testarClima, agoraLocal, contratosVisiveis, _fonte: f => { fonteContratos = f; } };
