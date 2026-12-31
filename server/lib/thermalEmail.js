// CTA Thermal Twin, Etapa 2.5: e-mails de alerta térmico para os clientes, SEMPRE aprovados pelo supervisor.
// - O CTA só cria RASCUNHOS. Nada sai para o cliente sem o clique de aprovação de quem pode (servidor confere).
// - Um episódio, um e-mail (chave persistente: descartar nunca gera de novo).
// - Variável sem dado fica como [texto] no rascunho e BLOQUEIA o envio até o supervisor preencher.
// - Sem remetente configurado (RESEND_API_KEY + EMAIL_REMETENTE) funciona no modo "copiar texto": nada é enviado pelo CTA.
// - Trava: 200 e-mails por dia no total e 30 por supervisor (o administrador ajusta).
// - Contato e e-mail do cliente vêm do cadastro do contrato (PMOC ou Team); nada é cadastrado em dobro aqui.
// - Sem IA paga: texto vem dos modelos (editáveis pelo administrador) e os números, da previsão já calculada.
const perfis = require('./perfis');
const auth = require('./auth');
const avisos = require('./avisos');
const mens = require('./mensageiro');
const tt = require('./thermalTwin');
const MODELOS_BASE = require('./thermalModelos.json');

const loja = perfis.criarLoja('tt-emails', () => ({ itens: [], seq: 0, limites: { dia: 200, porSupervisor: 30 }, usos: {}, modelos: {}, ultimaGeracao: '', horaGeracao: '16:00' }));
const I = () => tt.interno;
const erro = (m, status = 400) => Object.assign(new Error(m), { status });
const txt = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const k = s => String(s || '').toLowerCase();
const VARIAVEIS = ['nome do cliente', 'prédio', 'data', 'temperatura prevista', 'horário sugerido', 'horário de ocupação', 'andar/área', 'janela de risco', 'equipamento', 'supervisor', 'telefone', 'e-mail do supervisor'];
const RE_VAR = new RegExp('\\[(' + VARIAVEIS.map(v => v.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|') + ')\\]', 'g');
const MAX_ITENS = 1500, DIAS_GUARDA = 150;

// ---------- modelos (base + edição do administrador) ----------
async function modelos() {
  const ed = (await loja.ler()).modelos || {};
  return Object.fromEntries(Object.entries(MODELOS_BASE).map(([id, m]) => [id, { id, ...m, ...(ed[id] ? { assunto: ed[id].assunto, corpo: ed[id].corpo, editado: true } : {}) }]));
}
async function salvarModelo(u, d) {
  if (u.nivel !== 'admin') throw erro('Somente o administrador edita os modelos de e-mail.', 403);
  const id = String(d.id || ''); if (!MODELOS_BASE[id]) throw erro('Modelo inexistente.', 404);
  if (d.restaurar) await loja.alterar(x => { delete x.modelos[id]; });
  else {
    const assunto = txt(d.assunto, 200), corpo = String(d.corpo || '').replace(/\r/g, '').trim().slice(0, 6000);
    if (assunto.length < 5 || corpo.length < 40) throw erro('Informe o assunto e o texto do modelo.');
    await loja.alterar(x => { x.modelos[id] = { assunto, corpo, por: u.usuario, em: new Date().toISOString() }; });
  }
  return { modelos: Object.values(await modelos()) };
}
async function salvarLimites(u, d) {
  if (u.nivel !== 'admin') throw erro('Somente o administrador altera os limites de envio.', 403);
  const dia = Math.round(Number(d.dia)), sup = Math.round(Number(d.porSupervisor));
  if (!(dia >= 1 && dia <= 2000) || !(sup >= 1 && sup <= 500)) throw erro('Informe limites entre 1 e 2000 (total) e 1 e 500 (por supervisor).');
  await loja.alterar(x => { x.limites = { dia, porSupervisor: sup }; });
  return { limites: { dia, porSupervisor: sup } };
}

// ---------- texto ----------
const fmtHora = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`; };
const menosHoras = (hhmm, h) => { const [a, b] = hhmm.split(':').map(Number), t = Math.max(0, a * 60 + b - Math.round(h * 60)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const dm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const quando = dia => dm(dia);                       // sempre data explícita (dd/mm): o rascunho pode ser aprovado no dia seguinte
const graus = t => (t === null || t === undefined || !Number.isFinite(Number(t)) ? '' : Math.round(Number(t)) + ' °C');
const preencher = (texto, vars) => String(texto).replace(RE_VAR, (m, n) => (vars[n] ? vars[n] : m));
const pendenciasDe = it => [...new Set([...(it.assunto + '\n' + it.corpo).matchAll(RE_VAR)].map(m => m[1]))];
function bloqueios(it, hoje = I().diaDe(I().agoraLocal())) {
  const p = pendenciasDe(it).map(n => `[${n}]`), ep = it.episodio || {};
  if (['calor', 'frio', 'andar'].includes(ep.tipo) && ep.inicio && ep.inicio <= hoje && !(ep.tipo === 'calor' && it.modelo === 2 && ep.fim >= hoje)) p.push(`episódio já começou em ${dm(ep.inicio)}: descarte este rascunho`);
  if (it.modelo === 2 && ep.fim && ep.fim < hoje) p.push('período da onda de calor já passou');
  try { if (!mens.normalizarEmail(it.destinatario)) p.push('e-mail do cliente'); } catch { p.push('e-mail do cliente (inválido)'); }
  return p;
}

// ---------- geração ----------
function diasDoClima(horas, cfg) {
  const m = new Map();
  for (const h of horas) { const d = h.t.slice(0, 10), x = m.get(d) || { dia: d, todas: [], ocup: [] }; x.todas.push(h.temp); const hh = h.t.slice(11, 16); if (hh >= cfg.ocupacao && hh <= cfg.fim) x.ocup.push(h.temp); m.set(d, x); }
  return [...m.values()].map(x => ({ dia: x.dia, max: Math.max(...(x.ocup.length ? x.ocup : x.todas)), min: Math.min(...x.todas) })).sort((a, b) => a.dia.localeCompare(b.dia));
}
function corridas(dias, pred) {                                       // dias úteis seguidos que atendem ao critério = um episódio
  const out = []; let atual = null;
  for (const d of dias) { if (pred(d)) { if (atual && d.dia !== I().somaDias(atual.fim, 1)) atual = null;   // sexta + segunda não são dias seguidos: dois episódios
    if (!atual) { atual = { inicio: d.dia, fim: d.dia, dias: [] }; out.push(atual); } atual.fim = d.dia; atual.dias.push(d); } else atual = null; }
  return out;
}
const chaveEp = (...p) => p.join('|');

async function gerarContrato(c, { agora, gente, existentes, itensAnteriores, chamados, fetchFn }) {
  const hoje = I().diaDe(agora), amanha = I().somaDias(hoje, 1), novos = [];
  const cfg = await I().configDe(c.id); if (!cfg.confirmado) return novos;                      // configuração só sugerida: não gera e-mail ao cliente
  const g = cfg.gatilhos || {}, sup = gente.get(k((c.supervisores || [])[0])) || null;
  const baseVars = { 'nome do cliente': txt(c.contato, 120), prédio: c.nome, 'horário de ocupação': fmtHora(cfg.ocupacao), 'horário sugerido': fmtHora(menosHoras(cfg.ocupacao, cfg.antecedenciaH)),
    supervisor: sup ? (sup.nome || sup.usuario) : '', telefone: sup && sup.celular ? mens.formatarCelular(sup.celular) : '', 'e-mail do supervisor': sup ? sup.email : '' };
  const md = await modelos();
  const criar = (modelo, chave, vars, ep) => {
    if (existentes.has(chave)) return; existentes.add(chave);
    const m = md[modelo], v = { ...baseVars, ...vars };
    novos.push({ chave, modelo: Number(modelo), contrato: c.id, contratoNome: c.nome, supervisor: sup ? sup.usuario : '', destinatario: c.email || '',
      assunto: preencher(m.assunto, v), corpo: preencher(m.corpo, v), episodio: ep, status: 'rascunho', criadoEm: new Date().toISOString() });
  };
  const util = d => cfg.diasUteis.includes(I().diaSemana(d));
  if (cfg.lat !== null && cfg.lat !== undefined && (g.calor || g.onda || g.frio || g.normal)) {
    const clima = await tt.obterClima(cfg.lat, cfg.lon, fetchFn ? { fetchFn } : {}), todos = clima.ok ? diasDoClima(clima.horas, cfg) : [];
    const janela = todos.filter(d => d.dia >= I().somaDias(hoje, -3) && d.dia <= I().somaDias(hoje, 3)), uteis = janela.filter(d => util(d.dia));
    if (g.calor || g.onda) for (const r of corridas(uteis, d => d.max >= cfg.limiteCalorC)) {
      if (r.inicio < amanha) continue;                                                         // episódio já em curso e sem e-mail: tarde demais, não manda e-mail tardio
      const max = Math.max(...r.dias.map(d => d.max)), ep = { tipo: 'calor', inicio: r.inicio, fim: r.fim };
      if (r.dias.length >= 3) { if (g.onda) criar(2, chaveEp(c.id, 'onda', r.inicio), { data: `de ${dm(r.inicio)} a ${dm(r.fim)}`, 'temperatura prevista': graus(max) }, ep); }
      else if (g.calor) criar(1, chaveEp(c.id, 'calor', r.inicio), { data: quando(r.inicio, hoje), 'temperatura prevista': graus(max) }, ep);
    }
    // frio: queda brusca só conta se o dia também fica fresco (esfriar depois do calor não é frente fria)
    if (g.frio) for (const r of corridas(uteis, d => { const ant = todos.find(x => x.dia === I().somaDias(d.dia, -1)); return d.min < cfg.limiteFrioC || (ant && ant.max - d.max >= cfg.quedaFrioC && d.min < cfg.limiteFrioC + 6); })) {
      if (r.inicio < amanha) continue;
      criar(3, chaveEp(c.id, 'frio', r.inicio), { data: r.fim === r.inicio ? quando(r.inicio, hoje) : `de ${dm(r.inicio)} a ${dm(r.fim)}`, 'temperatura prevista': graus(Math.min(...r.dias.map(d => d.min))) }, { tipo: 'frio', inicio: r.inicio, fim: r.fim });
    }
    if (g.normal) {                                                                              // fecha episódio de calor cujo e-mail já foi enviado
      const prox = uteis.find(d => d.dia >= amanha), hojeD = uteis.find(d => d.dia === hoje);
      if (prox && prox.max < cfg.limiteCalorC && !(hojeD && hojeD.max >= cfg.limiteCalorC)) {
        for (const it of itensAnteriores.filter(x => x.contrato === c.id && [1, 2].includes(x.modelo) && ['enviado', 'copiado'].includes(x.status) && x.episodio && x.episodio.inicio <= hoje))
          criar(6, chaveEp(c.id, 'normal', it.episodio.inicio), { data: quando(prox.dia, hoje), 'temperatura prevista': graus(prox.max) }, { tipo: 'normal', inicio: it.episodio.inicio, fim: prox.dia });
      }
    }
  }
  if (g.andar) {                                                                                 // risco por andar (confiança baixa nunca vira e-mail ao cliente)
    const r = (await I().prevLoja.ler()).vigentes[c.id]; let n = 0;
    for (const a of (r ? r.andares : []).filter(x => x.confianca !== 'baixa' && x.nivel !== 'cinza' && x.nivel !== 'sem-clima')) {
      const dias = a.janelas.filter(j => (j.nivel === 'alto' || j.nivel === 'médio') && util(j.dia)).sort((x, y) => x.dia.localeCompare(y.dia)).map(j => ({ dia: j.dia, j }));
      const run = corridas(dias, () => true)[0]; if (!run || run.inicio < amanha || n >= 3) continue;
      const j = run.dias[0].j; n++;
      criar(4, chaveEp(c.id, 'andar', a.chave, run.inicio), { 'andar/área': a.nome, data: quando(run.inicio, hoje), 'janela de risco': `entre ${fmtHora(j.de)} e ${fmtHora(j.ate)}`, 'temperatura prevista': graus(j.tempMax) }, { tipo: 'andar', inicio: run.inicio, fim: run.fim });
    }
  }
  if (g.perda) {                                                                                 // perda de rendimento: tendência piorando; o supervisor define a data da verificação
    for (const at of c.ativos || []) {
      const lista = chamados.filter(x => x.contrato === c.id && k(x.equipamento) === k(at.tag)); if (!lista.length) continue;
      if (tt.tendenciaEquipamento(lista, agora).estado !== 'piorando') continue;
      const an = tt.normalizarAndar(at.local) || tt.normalizarAndar(at.unidade);
      criar(5, chaveEp(c.id, 'perda', at.tag, hoje.slice(0, 7)), { equipamento: at.tipo ? `${at.tag} (${at.tipo})` : at.tag, 'andar/área': an ? an.nome : '' }, { tipo: 'perda', inicio: hoje, fim: hoje });
    }
  }
  return novos;
}

// Rotina diária: depois do horário configurado, uma vez por dia. `forcar` ignora hora e dia (botão manual).
async function gerarTodos({ agora = I().agoraLocal(), forcar = false, soContratos = null, enviar = avisos.notificar, usuariosPre, fetchFn } = {}) {
  const st = await loja.ler(), hoje = I().diaDe(agora);
  if (!forcar && (st.ultimaGeracao === hoje || I().horaDe(agora) < (st.horaGeracao || '16:00'))) return { geradas: 0, pulou: true };
  const gente = new Map((usuariosPre || await auth.listarPublico()).filter(x => x.ativo !== false).map(x => [k(x.usuario), x]));
  const chamados = (await I().chamLoja.ler()).itens, existentes = new Set(st.itens.map(x => x.chave)), novos = [];
  const todos = (await I().todosContratos()).filter(c => !soContratos || soContratos.includes(c.id));
  for (const c of todos) { try { novos.push(...await gerarContrato(c, { agora, gente, existentes, itensAnteriores: st.itens, chamados, fetchFn })); } catch (e) { console.warn('[thermal-email] contrato', c.id, e.message); } }
  await loja.alterar(d => {
    for (const n of novos) { d.seq++; d.itens.push({ id: 'em' + d.seq, ...n }); }
    const corte = new Date(Date.now() - DIAS_GUARDA * 86400000).toISOString();
    d.itens = d.itens.filter(x => x.status === 'rascunho' || x.criadoEm > corte).slice(-MAX_ITENS);
    if (!forcar) d.ultimaGeracao = hoje;
  });
  const porSup = new Map(); for (const n of novos) if (n.supervisor) porSup.set(n.supervisor, (porSup.get(n.supervisor) || 0) + 1);
  for (const [sup, n] of porSup) await enviar('thermal', { titulo: `E-mails térmicos aguardando sua aprovação (${n})`, texto: 'O CTA Thermal Twin preparou rascunhos para os seus contratos. Revise, edite e aprove em CTA HUB › CTA Thermal Twin › E-mails. Nada é enviado ao cliente sem a sua aprovação.', para: [sup], de: { usuario: 'cta-thermal', nome: 'CTA Thermal Twin' } }).catch(() => {});
  return { geradas: novos.length };
}

// ---------- telas e ações (permissão conferida aqui, no servidor) ----------
async function doUsuario(u, id) {
  if (!I().ehEditor(u)) throw erro('Somente supervisão, coordenação, gerência ou administrador aprovam e-mails.', 403);
  const it = (await loja.ler()).itens.find(x => x.id === String(id || '')); if (!it) throw erro('Rascunho não encontrado.', 404);
  await I().contratoDe(u, it.contrato);                                                           // fora da sua equipe = 404
  return it;
}
const publicoIt = it => ({ id: it.id, modelo: it.modelo, contrato: it.contrato, contratoNome: it.contratoNome, supervisor: it.supervisor, destinatario: it.destinatario, assunto: it.assunto, corpo: it.corpo, status: it.status, erro: it.erro || '', episodio: it.episodio, criadoEm: it.criadoEm,
  decididoEm: it.decididoEm || null, decididoPor: it.decididoPor || '', envio: it.envio || null, editado: !!it.editado, pendencias: it.status === 'rascunho' ? bloqueios(it) : [] });
const hojeBr = () => I().diaDe(I().agoraLocal());

async function listar(u, { contrato } = {}) {
  if (!I().ehEditor(u)) throw erro('Somente supervisão, coordenação, gerência ou administrador veem os e-mails ao cliente.', 403);
  const vis = new Set((await I().contratosVisiveis(u)).map(c => c.id)), st = await loja.ler(), uso = (st.usos || {})[hojeBr()] || { total: 0, sup: {} };
  const itens = st.itens.filter(x => vis.has(x.contrato) && (!contrato || x.contrato === contrato)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  return { editor: I().ehEditor(u), modoEnvio: mens.emailConfigurado() ? 'automatico' : 'copiar', limites: st.limites, usoHoje: { total: uso.total, restante: Math.max(0, st.limites.dia - uso.total) }, horaGeracao: st.horaGeracao,
    rascunhos: itens.filter(x => x.status === 'rascunho').map(publicoIt), historico: itens.filter(x => x.status !== 'rascunho').slice(0, 150).map(publicoIt),
    modelos: u.nivel === 'admin' ? Object.values(await modelos()) : undefined, variaveis: VARIAVEIS };
}
async function editar(u, d) {
  const it = await doUsuario(u, d.id); if (it.status !== 'rascunho') throw erro('Este e-mail já foi decidido e não pode mais ser editado.');
  const assunto = txt(d.assunto, 200), corpo = String(d.corpo || '').replace(/\r/g, '').trim().slice(0, 6000); let dest = it.destinatario || '';
  if (assunto.length < 3 || corpo.length < 20) throw erro('Assunto e texto não podem ficar vazios.');
  if (d.destinatario !== undefined) { try { dest = mens.normalizarEmail(d.destinatario) || ''; } catch (e) { throw erro(e.message); } }
  await loja.alterar(x => { const y = x.itens.find(z => z.id === it.id); if (y.status !== 'rascunho') throw erro('Este e-mail já foi decidido.'); Object.assign(y, { assunto, corpo, destinatario: dest, editado: true, editadoPor: u.usuario, erro: '' }); });
  return publicoIt((await loja.ler()).itens.find(x => x.id === it.id));
}
async function descartar(u, d) {
  const it = await doUsuario(u, d.id);
  await loja.alterar(x => { const y = x.itens.find(z => z.id === it.id); if (y.status !== 'rascunho') throw erro('Este e-mail já foi decidido.'); Object.assign(y, { status: 'descartado', decididoEm: new Date().toISOString(), decididoPor: u.usuario, motivo: txt(d.motivo, 200) }); });
  return { ok: true };
}
// Aprovar e enviar. Modo automático: conta na trava, envia e registra. Modo copiar: devolve o texto, registra "copiado" e NÃO conta como envio do CTA.
async function enviar(u, d, { enviarFn = mens.enviarEmailCliente, modoAuto = mens.emailConfigurado(), fetchFn } = {}) {
  const it = await doUsuario(u, d.id), falta = bloqueios(it);
  if (it.status !== 'rascunho') throw erro('Este e-mail já foi decidido.');
  if (falta.length) throw erro('Falta preencher antes de enviar: ' + falta.join(', ') + '.');
  const dia = hojeBr(); let decisao = null;
  await loja.alterar(x => {
    const y = x.itens.find(z => z.id === it.id); if (y.status !== 'rascunho') throw erro('Este e-mail já foi decidido.');
    if (!modoAuto) { Object.assign(y, { status: 'copiado', decididoEm: new Date().toISOString(), decididoPor: u.usuario, envio: { modo: 'copiar' }, erro: '' }); decisao = 'copiar'; return; }
    const uso = x.usos[dia] = x.usos[dia] || { total: 0, sup: {} }, s = k(y.supervisor) || '-';
    if (uso.total >= x.limites.dia) throw erro(`Limite de ${x.limites.dia} e-mails por dia atingido. O administrador pode ajustar.`, 429);
    if ((uso.sup[s] || 0) >= x.limites.porSupervisor) throw erro(`Limite de ${x.limites.porSupervisor} e-mails por dia deste supervisor atingido. O administrador pode ajustar.`, 429);
    uso.total++; uso.sup[s] = (uso.sup[s] || 0) + 1; y.status = 'enviando'; decisao = 'auto';
    for (const dd of Object.keys(x.usos)) if (dd < I().somaDias(dia, -14)) delete x.usos[dd];
  });
  if (decisao === 'copiar') { const f = (await loja.ler()).itens.find(x => x.id === it.id); return { modo: 'copiar', item: publicoIt(f), mailto: `mailto:${f.destinatario}?subject=${encodeURIComponent(f.assunto)}&body=${encodeURIComponent(f.corpo)}` }; }
  try {
    const sup = it.supervisor ? await auth.usuarioPorLogin(it.supervisor) : null;
    const r = await enviarFn({ para: it.destinatario, assunto: it.assunto, texto: it.corpo, responderPara: sup && sup.email ? sup.email : '', fetchFn });
    if (!r || r.modo !== 'enviado') throw new Error('O envio não foi confirmado.');
    await loja.alterar(x => { Object.assign(x.itens.find(z => z.id === it.id), { status: 'enviado', decididoEm: new Date().toISOString(), decididoPor: u.usuario, envio: { modo: 'enviado', para: it.destinatario }, erro: '' }); });
    return { modo: 'enviado', item: publicoIt((await loja.ler()).itens.find(x => x.id === it.id)) };
  } catch (e) {
    await loja.alterar(x => { const y = x.itens.find(z => z.id === it.id); y.status = 'rascunho'; y.erro = String(e.message).slice(0, 200); const uso = x.usos[dia], s = k(y.supervisor) || '-'; if (uso) { uso.total = Math.max(0, uso.total - 1); uso.sup[s] = Math.max(0, (uso.sup[s] || 0) - 1); } });
    throw erro('Não enviei: ' + e.message + ' O rascunho continua guardado.', 502);
  }
}
// Lote: cada e-mail tem o seu texto e o seu destinatário; só vai o que o supervisor marcou na tela de conferência.
async function lote(u, d, opc = {}) {
  const ids = [...new Set(Array.isArray(d.ids) ? d.ids.map(String) : [])].slice(0, 50), resultados = [];
  if (!ids.length) throw erro('Marque ao menos um e-mail na conferência.');
  for (const id of ids) { try { const r = await enviar(u, { id }, opc); resultados.push({ id, ok: true, modo: r.modo }); } catch (e) { resultados.push({ id, ok: false, erro: e.message }); } }
  return { resultados, enviados: resultados.filter(r => r.ok).length };
}
async function gerarManual(u, opc = {}) {
  if (!I().ehEditor(u)) throw erro('Somente supervisão, coordenação, gerência ou administrador geram rascunhos.', 403);
  const ids = (await I().contratosVisiveis(u)).map(c => c.id);
  return gerarTodos({ ...opc, forcar: true, soContratos: ids });
}

module.exports = { _corridas: corridas, gerarTodos, gerarManual, listar, editar, descartar, enviar, lote, salvarModelo, salvarLimites, modelos, VARIAVEIS, loja };
