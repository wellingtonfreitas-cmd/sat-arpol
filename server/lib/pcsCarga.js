// CTA › PCs: PRÉVIA (somente leitura) e GRAVAÇÃO da carga inicial de PCs, junto com a fusão de contratos duplicados (ex.: um cliente com 3 cadastros).
// Fluxo igual ao da base única: conferir → cópia de segurança → gravar tudo (ou desfazer tudo) → conferir de novo. A reversão usa a mesma restauração da base única.
// Regras do dono: contrato da planilha que não casa com a base única = pendência de conferência (NUNCA cria contrato, NUNCA vincula no chute);
// a fusão junta equipe, alocações e vínculos sem perder nada e não apaga nenhum contrato (o absorvido fica guardado, marcado com o ID oficial).
// Nenhum dado real aqui: a planilha e a decisão de fusão chegam em tempo de execução e a prévia não fica guardada.
const crypto = require('crypto');
const au = require('./auditoriaContratos');
const bug = require('./baseUnicaGravar');
const pcs = require('./pcs');
const perfisLib = require('./perfis');

const CONFIRMA = 'GRAVAR PCS';
const K = s => String(s || '').toLowerCase();
const limpo = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const chaveNome = t => au.chave(t) || limpo(t).toLowerCase();
const uniao = (...ls) => [...new Set(ls.flat().filter(Boolean))];
const { canon, igual } = pcs;
let ocupado = false;

// ---------- leitura do texto colado da planilha (colunas separadas por tab ou ponto e vírgula) ----------
function lerPlanilha(texto) {
  const linhas = String(texto || '').split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
  if (!linhas.length) return { linhas: [], ignoradas: 0 };
  const sep = linhas.some(l => l.includes('\t')) ? '\t' : ';', cel = l => l.split(sep).map(c => limpo(c.replace(/^"|"$/g, '')));
  let iCab = linhas.findIndex(l => cel(l).some(c => /^pc$/i.test(c))), ip = 0, ic = -1, io = -1, ini = 0;
  if (iCab >= 0) { const h = cel(linhas[iCab]); ip = h.findIndex(c => /^pc$/i.test(c)); ic = h.findIndex(c => /contrato/i.test(c)); io = h.findIndex(c => /observa/i.test(c)); ini = iCab + 1; }
  const ler = linhas.slice(ini).map(cel);
  if (ic < 0) ic = (ler[0] || []).length >= 3 ? 2 : 1;
  const out = []; let ignoradas = 0;
  for (const c of ler) { const pc = pcs.numeroLimpo(c[ip]); if (!pcs.chavePC(pc)) { ignoradas++; continue; } out.push({ pc, contrato: limpo(c[ic]), observacao: io >= 0 ? limpo(c[io]) : '' }); }
  return { linhas: out, ignoradas };
}
// "nome na planilha = nome oficial" (uma por linha): só o que o dono aprovou; o resto continua pendência
function lerEquivalencias(texto) {
  const m = new Map();
  for (const l of String(texto || '').split(/\r?\n/)) { const t = limpo(l); if (!t || t.startsWith('#')) continue; const [a, b] = t.split('='); if (a && b) m.set(chaveNome(a), limpo(b)); }
  return m;
}

// ---------- fusão: o que cada cadastro tem hoje e como fica ----------
const pesoDe = c => (c.qtdAtivos || 0) * 5 + (c.unidades || 0) + (c.alocacoes || []).length + (c.documentos || 0) + (c.etiquetas || 0) + (c.chamadosTermicos || 0) + (c.alertasTermicos || 0) + (c.emailsTermicos || 0) + (c.configTermica ? 1 : 0) + (c.previsaoTermica ? 1 : 0);
const resumoCad = (c, o, nomePcs) => ({ id: c.id, nome: c.nome, onde: c.modulo, supervisores: c.supervisores, coordenador: c.coordenador || '', equipe: (c.alocacoes || []).length, ativos: c.qtdAtivos || 0, unidades: c.unidades || 0,
  documentos: c.documentos || 0, etiquetas: c.etiquetas || 0, chamados: c.chamadosTermicos || 0, alertas: c.alertasTermicos || 0, emails: c.emailsTermicos || 0, configTermica: !!c.configTermica, previsaoTermica: !!c.previsaoTermica, pcs: nomePcs });
const chaveAloc = a => (a.usuario ? 'u:' + K(a.usuario) : 'n:' + K(a.nome)) + '|' + (a.papel || '');
function planejarFusao(col, of, fusao, registro) {
  if (!fusao || (!limpo(fusao.termo) && !(fusao.ids || []).length)) return null;
  const palavras = chaveNome(fusao.termo || '').split(' ').filter(Boolean);
  const porId = new Map(col.contratos.map(c => [c.id, c])), redir = {};
  const candidatos = (fusao.ids && fusao.ids.length ? fusao.ids.map(i => of.find(o => o.id === i)).filter(Boolean)
    : of.filter(o => palavras.length && [o.nome, ...(o.apelidos || [])].some(n => { const w = new Set(chaveNome(n).split(' ')); return palavras.every(p => w.has(p)); })));
  if (candidatos.length < 2) return { termo: fusao.termo || '', candidatos: candidatos.map(o => o.id), ja: !!(fusao.ids && fusao.ids.length && candidatos.length === 1), antes: [], erro: candidatos.length ? 'Só há um contrato oficial com esse nome: nada a fundir.' : 'Nenhum contrato oficial com esse nome.' };
  const pcsDe = id => Object.values(registro.pcs || {}).filter(p => (p.contratos || []).includes(id)).map(p => p.numero);
  const antes = candidatos.map(o => resumoCad(porId.get(o.id) || { id: o.id, nome: o.nome, supervisores: o.supervisores || [], alocacoes: o.equipe || [] }, o, pcsDe(o.id)));
  const pontos = id => pesoDe(porId.get(id) || {});
  const destino = (fusao.destino && candidatos.find(o => o.id === fusao.destino)) || [...candidatos].sort((a, b) => (/^p:/.test(b.id) - /^p:/.test(a.id)) || pontos(b.id) - pontos(a.id))[0];
  const outros = candidatos.filter(o => o.id !== destino.id);
  for (const o of outros) redir[o.id] = destino.id;
  const ents = candidatos.map(o => porId.get(o.id)).filter(Boolean);
  const sups = uniao(...ents.map(c => c.supervisores)), coords = uniao(...ents.map(c => c.coordenador)), alocs = []; const vis = new Set();
  for (const c of ents) for (const a of c.alocacoes || []) if (a.papel !== 'supervisor' && !vis.has(chaveAloc(a))) { vis.add(chaveAloc(a)); alocs.push({ usuario: a.usuario || '', nome: a.nome || '', papel: a.papel || 'colaborador' }); }
  const coordEscolhido = fusao.coordenador ? limpo(fusao.coordenador) : coords.length === 1 ? coords[0] : (porId.get(destino.id) || {}).coordenador || coords[0] || '';
  const coordConflito = coords.length > 1 && !fusao.coordenador;
  const pcsFim = uniao(...candidatos.map(o => pcsDe(o.id)));
  const ativosComDados = outros.filter(o => /^p:/.test(o.id) && ((porId.get(o.id) || {}).qtdAtivos > 0 || (porId.get(o.id) || {}).unidades > 0));
  return { termo: fusao.termo || '', candidatos: candidatos.map(o => o.id), destino: destino.id, destinoProposto: !fusao.destino, outros: outros.map(o => o.id), redir, antes,
    depois: { id: destino.id, nome: destino.nome, supervisores: sups, coordenador: coordEscolhido, equipe: alocs.length, alocacoes: alocs, pcs: pcsFim, ativos: ents.reduce((t, c) => t + (c.qtdAtivos || 0), 0), unidades: ents.reduce((t, c) => t + (c.unidades || 0), 0),
      documentos: ents.reduce((t, c) => t + (c.documentos || 0), 0), etiquetas: ents.reduce((t, c) => t + (c.etiquetas || 0), 0), chamados: ents.reduce((t, c) => t + (c.chamadosTermicos || 0), 0) },
    coordConflito, coordenadores: coords, ativosComDados: ativosComDados.map(o => o.id), ocupa: candidatos.map(o => o.id) };
}
const aposFusao = (of, plano) => !plano || !plano.redir || !Object.keys(plano.redir).length ? of
  : of.filter(o => !plano.redir[o.id]).map(o => o.id !== plano.destino ? o : { ...o, apelidos: uniao(o.apelidos || [], ...plano.outros.map(i => { const x = of.find(y => y.id === i); return x ? [x.nome, ...(x.apelidos || [])] : []; }).flat()), supervisores: plano.depois.supervisores, coordenador: plano.depois.coordenador });

// ---------- classificação das linhas da planilha ----------
function classificar(linhas, of, equiv, registro, supplyPcs) {
  const idxNome = new Map();
  for (const o of of) for (const n of [o.nome, ...(o.apelidos || [])]) { const k = chaveNome(n); if (!idxNome.has(k)) idxNome.set(k, new Set()); idxNome.get(k).add(o.id); }
  const vistas = new Set(), out = [];
  const ach = nome => { const k = chaveNome(nome), alvo = equiv.get(k) ? chaveNome(equiv.get(k)) : k, ids = [...(idxNome.get(alvo) || [])];
    if (ids.length === 1) return { id: ids[0], estado: 'ok', aprovado: !!equiv.get(k) };
    if (ids.length > 1) return { estado: 'ambiguo', n: ids.length };
    const pal = new Set(k.split(' ')), parecidos = of.filter(o => { const w = chaveNome(o.nome).split(' '); return k && w.some(x => x.length > 3 && pal.has(x)); }).slice(0, 3).map(o => o.nome);
    return { estado: 'sem', parecidos }; };
  for (const l of linhas) {
    const chave = pcs.chavePC(l.pc), nomes = l.contrato.split(/\s+\+\s+/).map(limpo).filter(Boolean).slice(0, 2);
    const base = { pc: l.pc, chave, contratoPlanilha: l.contrato, observacao: l.observacao };
    const jaReg = Object.values(registro.pcs || {}).find(p => p.chave === chave), noSupply = (supplyPcs || []).find(p => pcs.chavePC(p.numero) === chave);
    if (vistas.has(chave)) { out.push({ ...base, estado: 'repetida', motivo: 'O mesmo número aparece mais de uma vez na planilha.' }); continue; }
    vistas.add(chave);
    if (!nomes.length) { out.push({ ...base, estado: 'pendencia', motivo: 'Sem contrato na planilha.', noSupply: !!noSupply }); continue; }
    const res = nomes.map(ach), ruim = res.find(r => r.estado !== 'ok');
    if (ruim) { out.push({ ...base, estado: 'pendencia', noSupply: !!noSupply, motivo: ruim.estado === 'ambiguo' ? `${ruim.n} contratos oficiais com esse nome: escolha qual (ou aprove a fusão).` : 'Não casa com nenhum contrato da base única.', parecidos: ruim.parecidos || [] }); continue; }
    const ids = [...new Set(res.map(r => r.id))];
    if (nomes.length > 1 && ids.length !== 2) { out.push({ ...base, estado: 'pendencia', motivo: 'Os dois contratos citados apontam para o mesmo contrato oficial.', noSupply: !!noSupply }); continue; }
    if (jaReg) {
      const mesmo = igual([...(jaReg.contratos || [])].sort(), [...ids].sort());
      out.push({ ...base, contratos: ids, estado: mesmo ? 'ja' : (jaReg.contratos || []).length ? 'conflito' : 'ok', motivo: mesmo ? 'Já cadastrada com este contrato.' : (jaReg.contratos || []).length ? 'Já pertence a outro contrato: não foi ligada.' : 'PC já cadastrada sem contrato: receberá o contrato.', noSupply: !!noSupply, aprovado: res.some(r => r.aprovado) });
      continue; }
    out.push({ ...base, contratos: ids, estado: ids.length === 2 ? 'dupla' : 'ok', noSupply: !!noSupply, aprovado: res.some(r => r.aprovado) });
  }
  return out;
}

// ---------- prévia ----------
async function preparar(deps, { planilha = '', equivalencias = '', fusao = null, totalEsperado = 0 } = {}) {
  perfisLib.invalidarTudo();
  const col = await au.coletar(deps), of0 = await pcs.oficiais(), registro = await pcs.loja.lerFresco();
  const est = await require('./estoque').lerBruto(), supplyPcs = Object.values(est.pcs || {});
  const lido = lerPlanilha(planilha), plano = planejarFusao(col, of0, fusao, registro), of = aposFusao(of0, plano), equiv = lerEquivalencias(equivalencias);
  const linhas = classificar(lido.linhas, of, equiv, registro, supplyPcs);
  const n = e => linhas.filter(l => l.estado === e).length;
  // contratos sem nenhuma PC (depois da carga), por supervisor
  const comPc = new Set(); for (const p of Object.values(registro.pcs || {})) for (const c of p.contratos || []) comPc.add(plano && plano.redir && plano.redir[c] || c);
  for (const l of linhas) if (['ok', 'dupla', 'ja'].includes(l.estado)) for (const c of l.contratos) comPc.add(c);
  const nomeDe = col.nomeDe, semPc = new Map();
  for (const o of of.filter(x => !comPc.has(x.id))) for (const s of ((o.supervisores || []).length ? o.supervisores : [''])) { const k = s ? nomeDe(s) : '(sem supervisor)'; if (!semPc.has(k)) semPc.set(k, []); semPc.get(k).push(o.nome); }
  const legado = supplyPcs.filter(p => { const c = pcs.chavePC(p.numero); return c && !Object.values(registro.pcs || {}).some(r => r.chave === c) && !linhas.some(l => l.chave === c && ['ok', 'dupla'].includes(l.estado)); }).map(p => p.numero);
  const checks = [];
  const ok = (nome, passou, detalhe) => checks.push({ nome, ok: !!passou, detalhe: detalhe || '' });
  ok('Todas as linhas da planilha foram lidas', lido.linhas.length > 0 && (!totalEsperado || lido.linhas.length === totalEsperado), `${lido.linhas.length} PCs lidas${totalEsperado ? ` (esperado ${totalEsperado})` : ''}${lido.ignoradas ? `; ${lido.ignoradas} linha(s) sem número de PC ignorada(s)` : ''}`);
  ok('Nenhum número de PC repetido na planilha', n('repetida') === 0, n('repetida') ? `${n('repetida')} repetida(s)` : '0');
  ok('Nenhuma PC conflita com outro contrato já cadastrado', n('conflito') === 0, n('conflito') ? linhas.filter(l => l.estado === 'conflito').map(l => l.pc).join(', ') : '0');
  if (fusao) {
    ok('Fusão: contratos encontrados', !!plano && (plano.ja || (!plano.erro && plano.candidatos.length >= 2)), plano ? (plano.ja ? 'fusão já aplicada antes' : plano.erro || `${plano.candidatos.length} contratos oficiais`) : '');
    if (plano && !plano.erro && !plano.ja) {
      ok('Fusão: nenhum cadastro PMOC absorvido tem ativos/unidades (fundir à mão)', plano.ativosComDados.length === 0, plano.ativosComDados.length ? plano.ativosComDados.join(', ') : 'nenhum');
      ok('Fusão: coordenador igual nos cadastros ou escolhido', !plano.coordConflito, plano.coordConflito ? `coordenadores diferentes (${plano.coordenadores.join(', ')}): informe qual vale` : plano.depois.coordenador || '(sem coordenador)');
      if (fusao.ids && fusao.ids.length) ok('Fusão: os contratos confirmados são exatamente os encontrados', plano.candidatos.length === fusao.ids.length, `${plano.candidatos.length} × ${fusao.ids.length}`);
    }
  }
  return { col, of0, of, registro, lido, plano, linhas, semPc: [...semPc].map(([sup, l]) => ({ supervisor: sup, contratos: l.sort() })).sort((a, b) => a.supervisor.localeCompare(b.supervisor, 'pt-BR')), legado, checks, ok: checks.every(c => c.ok),
    resumo: { lidas: lido.linhas.length, aGravar: n('ok') + n('dupla'), duplas: n('dupla'), jaCadastradas: n('ja'), pendencias: n('pendencia'), conflitos: n('conflito'), repetidas: n('repetida'), semPc: [...semPc.values()].flat().length, noSupplySemContrato: legado.length } };
}

// ---------- relatório (markdown, gerado na hora; nada fica guardado) ----------
const tab = (cab, linhas) => linhas.length ? `| ${cab.join(' | ')} |\n|${cab.map(() => '---').join('|')}|\n${linhas.map(l => `| ${l.map(c => String(c ?? '').replace(/\|/g, '/')).join(' | ')} |`).join('\n')}\n` : '_nenhum_\n';
function relatorio(p, agora = new Date()) {
  const r = p.resumo, L = e => p.linhas.filter(l => l.estado === e), nomeOf = id => (p.of.find(o => o.id === id) || p.of0.find(o => o.id === id) || {}).nome || id;
  let md = `# Prévia: PCs × contratos e fusão (somente leitura)\n\nGerada em ${agora.toLocaleString('pt-BR')}. **Nada foi gravado.**\n\n`;
  md += `## Resumo\n\n- PCs lidas na planilha: **${r.lidas}**\n- Prontas para ligar ao contrato: **${r.aGravar}** (${r.duplas} valendo para dois contratos)\n- Já cadastradas: ${r.jaCadastradas}\n- **Pendências de conferência** (contrato não casou ou é ambíguo): **${r.pendencias}**\n- Conflitos (PC já pertence a outro contrato): ${r.conflitos}\n- Repetidas na planilha: ${r.repetidas}\n- Total de contratos oficiais na base única: ${p.of0.length}${p.plano && p.plano.outros && p.plano.outros.length ? ` → **${p.of0.length - p.plano.outros.length}** depois da fusão (a conferência da base única passa a esperar o total menor automaticamente)` : ''}\n- Contratos oficiais sem nenhuma PC: ${r.semPc}\n- PCs do Supply sem contrato (ficam como pendência visível): ${r.noSupplySemContrato}\n\n`;
  md += `## Conferência\n\n${tab(['Conferência', 'Resultado', 'Detalhe'], p.checks.map(c => [c.nome, c.ok ? '✔' : '✖', c.detalhe]))}\n`;
  if (p.plano) {
    md += `## Fusão de contratos\n\n`;
    if (p.plano.ja) md += `A fusão já foi aplicada antes: só resta um contrato oficial.\n\n`;
    else if (p.plano.erro) md += `${p.plano.erro}\n\n`;
    else {
      md += `Cada cadastro encontrado hoje (nada é apagado; os absorvidos ficam guardados, marcados com o ID do contrato que permanece):\n\n${tab(['ID', 'Nome', 'Onde está', 'Supervisor(es)', 'Coordenador', 'Equipe', 'Ativos', 'Unid.', 'Docs', 'Etiq.', 'Chamados', 'Térmico', 'PCs'],
        p.plano.antes.map(a => [a.id, a.nome, a.onde, a.supervisores.join(', '), a.coordenador, a.equipe, a.ativos, a.unidades, a.documentos, a.etiquetas, a.chamados, [a.configTermica ? 'config' : '', a.previsaoTermica ? 'previsão' : '', a.alertas ? a.alertas + ' alertas' : ''].filter(Boolean).join(', ') || '–', a.pcs.join(', ') || '–']))}\n`;
      const d = p.plano.depois;
      md += `**Resultado:** permanece **${d.nome}** (${d.id})${p.plano.destinoProposto ? ' (destino proposto: o cadastro com mais dados; o administrador pode trocar)' : ''}. Supervisor(es): ${d.supervisores.join(', ') || '–'}; coordenador: ${d.coordenador || '–'}; equipe reunida: ${d.equipe} pessoas; ativos ${d.ativos}, unidades ${d.unidades}, documentos ${d.documentos}, etiquetas ${d.etiquetas}, chamados térmicos ${d.chamados}; PCs: ${d.pcs.join(', ') || '–'}.\n\n`;
      md += `Vínculos que passam a apontar para o contrato que permanece: chamados, alertas, e-mails, configuração e previsão do Thermal Twin; documentos e etiquetas do PMOC; foto (aponta para a foto do cadastro absorvido se o principal não tem); PCs e lançamentos do Supply (resolvidos pelo ID oficial).\n\n`;
    }
  }
  md += `## PCs e o contrato de cada uma (${p.linhas.length})\n\n${tab(['PC', 'Contrato na planilha', 'Contrato oficial', 'Situação'], p.linhas.map(l => [l.pc, l.contratoPlanilha || '–', (l.contratos || []).map(nomeOf).join(' + ') || '–',
    { ok: l.aprovado ? 'ligar (equivalência aprovada)' : 'ligar', dupla: 'ligar aos DOIS (decisão do dono)', ja: 'já cadastrada', pendencia: 'PENDÊNCIA: ' + l.motivo + (l.parecidos && l.parecidos.length ? ` Parecidos: ${l.parecidos.join('; ')}` : ''), conflito: 'CONFLITO: ' + l.motivo, repetida: 'REPETIDA' }[l.estado]]))}\n`;
  md += `## Contratos oficiais sem PC, por supervisor\n\n${p.semPc.length ? p.semPc.map(s => `**${s.supervisor}** (${s.contratos.length}): ${s.contratos.join('; ')}`).join('\n\n') : '_nenhum_'}\n\n`;
  if (p.legado.length) md += `## PCs do Supply sem contrato (ficam como pendência visível para o supervisor)\n\n${p.legado.join(', ')}\n\n`;
  md += `## Como será a gravação (só depois da sua aprovação)\n\n1. Cópia de segurança completa (team, pmoc, tt-*, etiquetas, fotos, base única e o cadastro de PCs), com o caminho de restauração.\n2. Fusão (se aprovada) e carga das PCs numa única gravação; se qualquer conferência falhar depois, tudo volta como estava.\n3. Histórico de cada vínculo e da fusão (quem, quando, antes e depois).\n4. Reversão: a mesma restauração de cópia da base única (CTA HUB › Contratos › ⚙ Carga de contratos).\n`;
  return md;
}

// ---------- gravação ----------
function aplicarCarga(d, p, por, agora, execucao) {
  let feitas = 0;
  for (const l of p.linhas.filter(x => ['ok', 'dupla'].includes(x.estado))) {
    const ja = Object.values(d.pcs).find(x => x.chave === l.chave), supply = p.supplyPorChave.get(l.chave);
    if (ja) { if ((ja.contratos || []).length) continue; ja.contratos = l.contratos; d.historico.push({ quando: agora, por, acao: 'carga', pc: ja.id, antes: [], depois: l.contratos, execucao }); if (supply) ja.supplyId = ja.supplyId || supply.id; feitas++; continue; }
    const id = 'pc-' + l.chave + '-' + crypto.randomBytes(2).toString('hex');
    d.pcs[id] = { id, numero: l.pc, chave: l.chave, contratos: l.contratos, descricao: '', status: 'Aberta', criadoPor: por, criadoEm: agora, origem: 'carga' };
    if (l.contratos.length === 2) d.pcs[id].duplaConfirmadaPor = por;
    if (supply) d.pcs[id].supplyId = supply.id;
    d.historico.push({ quando: agora, por, acao: 'carga', pc: id, antes: null, depois: { numero: l.pc, contratos: l.contratos }, execucao }); feitas++;
  }
  if (feitas) d.versao = (d.versao || 0) + 1;
  return feitas;
}
async function aplicarFusao(p, deps, por, agora, execucao, nomeDe) {
  const plano = p.plano, pares = Object.entries(plano.redir);
  // 1) vínculos e marcação dos absorvidos: as mesmas regras da base única (sem apagar nada)
  const prep = { m: { oficiais: [], absorvido: new Map(pares), pessoas: new Map(), pendencias: [] }, col: { nomeDe } };
  const { porLoja } = bug.montarMudancas(prep, agora, por, execucao), h = [];
  for (const chave of ['team', 'pmoc-clientes', 'tt-chamados', 'tt-alertas', 'tt-emails', 'pmoc-docs', 'etiquetas', 'tt-config', 'tt-previsoes', 'fotos-indice']) { const loja = bug.lojaDe(chave); if (!porLoja[chave] || !(await loja.existe())) continue; await loja.alterar(d => { porLoja[chave](d, h); }); }
  // 2) equipe e supervisão reunidas no cadastro que permanece
  const dep = plano.depois, tecnicos = dep.alocacoes.filter(a => a.papel === 'tecnico' && a.usuario).map(a => a.usuario), pessoas = dep.alocacoes.filter(a => !(a.papel === 'tecnico' && a.usuario)).map(a => ({ nome: a.nome || nomeDe(a.usuario), papel: a.papel === 'tecnico' ? 'colaborador' : a.papel, usuario: a.usuario || '' }));
  const chP = x => (x.usuario ? 'u:' + K(x.usuario) : 'n:' + K(x.nome)) + '|' + x.papel;
  if (plano.destino.startsWith('t:')) await bug.lojaDe('team').alterar(d => { const c = (d.contratos || []).find(x => String(x.id) === plano.destino.slice(2)); if (!c) throw new Error('Cadastro que permanece não encontrado no Team.');
    const ant = { supervisores: c.supervisores || [], coordenador: c.coordenador || '', tecnicos: c.tecnicos || [], pessoas: c.pessoas || [] };
    c.supervisores = dep.supervisores.filter(s => K(s) !== K(c.supervisor)); if (!c.supervisor && dep.supervisores[0]) { c.supervisor = dep.supervisores[0]; c.supervisores = dep.supervisores.slice(1); }
    c.coordenador = dep.coordenador; c.tecnicos = uniao(c.tecnicos || [], tecnicos); const tem = new Set((c.pessoas || []).map(chP)); c.pessoas = [...(c.pessoas || []), ...pessoas.filter(x => !tem.has(chP(x)))];
    h.push({ entidade: 'contrato', id: plano.destino, campo: 'fusão: equipe e supervisão reunidas', antes: { s: ant.supervisores.length, t: ant.tecnicos.length, p: ant.pessoas.length }, depois: { s: c.supervisores.length, t: c.tecnicos.length, p: c.pessoas.length } }); });
  else await bug.lojaDe('pmoc-clientes').alterar(d => { const c = (d.clientes || []).find(x => String(x.id) === plano.destino.slice(2)); if (!c) throw new Error('Cadastro que permanece não encontrado no PMOC.');
    c.gestao = c.gestao || {}; const g = c.gestao, sup0 = g.supervisor || dep.supervisores[0] || ''; g.supervisor = sup0; g.supervisores = dep.supervisores.filter(s => K(s) !== K(sup0)); g.coordenador = dep.coordenador;
    const novas = [...tecnicos.map(u => ({ nome: nomeDe(u), papel: 'colaborador', usuario: u })), ...pessoas], tem = new Set((g.pessoas || []).map(chP)); g.pessoas = [...(g.pessoas || []), ...novas.filter(x => !tem.has(chP(x)))];
    h.push({ entidade: 'contrato', id: plano.destino, campo: 'fusão: equipe e supervisão reunidas', antes: null, depois: { p: g.pessoas.length } }); });
  // 3) base única: o que permanece ganha os apelidos, a supervisão e a equipe; os absorvidos ficam marcados (nunca apagados)
  await bug.lojaBase().alterar(d => { d.redirecionamentos = d.redirecionamentos || {}; for (const [de, para] of pares) d.redirecionamentos[de] = para;
    d.contratos = (d.contratos || []).map(o => {
      if (plano.redir[o.id]) return { ...o, absorvidoPor: plano.destino };
      if (o.id !== plano.destino) return o;
      const abs = (d.contratos || []).filter(x => plano.redir[x.id]);
      return { ...o, apelidos: uniao(o.apelidos || [], ...abs.map(x => [x.nome, ...(x.apelidos || [])])), membros: uniao(o.membros || [], ...abs.map(x => x.membros || [])), supervisores: dep.supervisores, coordenador: dep.coordenador,
        equipe: dep.alocacoes.map(a => ({ usuario: a.usuario, nome: a.usuario ? nomeDe(a.usuario) : a.nome, papel: a.papel })).sort((x, y) => JSON.stringify(canon(x)).localeCompare(JSON.stringify(canon(y)))) }; });
    d.fusoesDeContratos = (d.fusoesDeContratos || []).concat([{ execucao, quando: agora, por, destino: plano.destino, absorvidos: plano.outros, totalAntes: p.of0.length, totalDepois: p.of0.length - plano.outros.length }]);
    d.versao = (d.versao || 0) + 1; d.historico = (d.historico || []).concat(h.map(x => ({ quando: agora, por, execucao, ...x })), [{ quando: agora, por, execucao, entidade: 'base-unica', id: plano.destino, campo: 'fusão de contratos', antes: plano.antes.map(a => a.id), depois: plano.destino }]); });
  // 4) PCs dos absorvidos passam para o contrato que permanece
  await pcs.loja.alterar(d => { for (const x of Object.values(d.pcs)) { const novo = uniao((x.contratos || []).map(c => plano.redir[c] || c)); if (!igual(novo, x.contratos || [])) { d.historico.push({ quando: agora, por, acao: 'fusao', pc: x.id, antes: x.contratos, depois: novo, execucao }); x.contratos = novo; } } d.versao = (d.versao || 0) + 1; });
}

async function executar(deps, entrada, { gravar = false, confirmacao = '', por = 'admin' } = {}) {
  if (ocupado) throw new Error('Já existe uma gravação em andamento. Aguarde.');
  ocupado = true;
  try {
    const p = await preparar(deps, entrada), md = relatorio(p), base = { ok: p.ok, checks: p.checks, resumo: p.resumo, md, plano: p.plano ? { antes: p.plano.antes, depois: { ...p.plano.depois, alocacoes: undefined }, erro: p.plano.erro } : null, gravado: false };
    if (!gravar) return base;
    if (confirmacao !== CONFIRMA) throw new Error(`Confirmação ausente: digite exatamente "${CONFIRMA}".`);
    if (!p.ok) throw new Error('A conferência não passou: nada foi gravado.');
    const fundir = !!(p.plano && p.plano.redir && Object.keys(p.plano.redir).length);
    if (fundir && !(entrada.fusao && entrada.fusao.ids && entrada.fusao.ids.length)) throw new Error('Para gravar a fusão, confirme os contratos encontrados (ids) na tela.');
    if (!fundir && !p.resumo.aGravar) return { ...base, jaAplicada: true };
    const copia = await bug.copiar(por), agora = new Date().toISOString(), execucao = crypto.createHash('sha1').update(JSON.stringify([p.linhas.map(l => [l.chave, l.contratos]), p.plano && p.plano.redir])).digest('hex').slice(0, 10);
    try {
      if (fundir) await aplicarFusao(p, deps, por, agora, execucao, p.col.nomeDe);
      const est = await require('./estoque').lerBruto(); p.supplyPorChave = new Map(Object.values(est.pcs || {}).map(x => [pcs.chavePC(x.numero), x]));
      const depoisFusao = fundir ? await preparar(deps, { ...entrada, fusao: null }) : p; if (fundir) depoisFusao.supplyPorChave = p.supplyPorChave;
      let feitas = 0; await pcs.loja.alterar(d => { feitas = aplicarCarga(d, depoisFusao, por, agora, execucao); });
      perfisLib.invalidarTudo();
      const v = await preparar(deps, { ...entrada, fusao: null });
      if (v.resumo.aGravar || v.resumo.repetidas) throw new Error(`Depois de gravar ainda sobraram ${v.resumo.aGravar} PC(s) por ligar.`);
      if (fundir) { const oficiais = await pcs.oficiais(); if (p.plano.outros.some(i => oficiais.some(o => o.id === i))) throw new Error('Um contrato absorvido ainda aparece como oficial.'); const dest = oficiais.find(o => o.id === p.plano.destino); if (!dest) throw new Error('O contrato que permanece sumiu da base única.');
        const eq = new Set((dest.equipe || []).map(e => (e.usuario ? 'u:' + K(e.usuario) : 'n:' + K(e.nome)) + '|' + e.papel)); if (p.plano.depois.alocacoes.some(a => !eq.has(chaveAloc(a)))) throw new Error('Alguém da equipe não chegou ao contrato que permanece.'); }
      return { ...base, gravado: true, copia: copia.id, execucao, ligadas: feitas, fundiu: fundir };
    } catch (e) {
      let volta = ''; try { await bug.restaurar(copia.id, por + ' (automático)'); volta = 'Tudo foi desfeito e os dados voltaram como estavam.'; } catch (e2) { volta = 'ATENÇÃO: a restauração automática falhou (' + e2.message + '). Restaure a cópia ' + copia.id + ' pelo painel.'; }
      throw new Error(`A gravação não foi concluída: ${e.message} ${volta}`);
    }
  } finally { ocupado = false; }
}

module.exports = { lerPlanilha, lerEquivalencias, classificar, planejarFusao, aposFusao, preparar, relatorio, executar, CONFIRMA };
