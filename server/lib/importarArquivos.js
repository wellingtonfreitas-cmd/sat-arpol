// "Criar a partir dos arquivos": lê conversas do WhatsApp e planilhas enviadas pelo usuário e preenche
// um projeto de implantação novo (sempre com a estrutura padrão de atividades). A IA reconhece o que é cada
// arquivo: planilhas de equipamentos viram a Lista de Ativos; conversas viram chamados, ocorrências,
// premissas e apontamentos nos ativos.
const implantacao = require('./implantacao');
const { antesDaApi } = require('./pausa');

const MODELO = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const ST = ['A Iniciar', 'Em Andamento', 'Aguardando', 'Concluído'];
const VERIF = ['Aprov.', 'Reprov.', 'Aprov. com Pendência'];

async function ia(sistema, usuario, maxTokens = 8000) {
  const google = require('./google');
  if (google.usar()) {
    let g;
    try { g = await google.conversar({ sistema, mensagens: [{ role: 'user', content: usuario }], maxTokens: Math.max(maxTokens, 16000), json: true }); }
    catch (e) { throw new Error(e.limite ? (e.diaria ? 'A cota gratuita diária do Google acabou (em todos os modelos de texto). Ela volta amanhã; para não parar, ative o faturamento da chave no Google AI Studio.' : 'O Google limitou o uso agora (limite por minuto). Aguarde um minuto e tente de novo.') : 'A IA não respondeu (' + (e.status || e.message) + '). Tente de novo em instantes.'); }
    const txt = String(g.texto || ''), ini = txt.indexOf('{'), fim = txt.lastIndexOf('}');
    if (ini < 0 || fim < ini) throw new Error('A IA não devolveu um resultado legível.');
    try { return JSON.parse(txt.slice(ini, fim + 1)); } catch { throw new Error('A IA devolveu um resultado incompleto (arquivo grande demais?). Tente enviar menos arquivos por vez.'); }
  }
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error('A IA não está configurada no servidor (ANTHROPIC_API_KEY).');
  await antesDaApi('anthropic');   // pausa antes da chamada da API
  const r = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODELO, max_tokens: maxTokens, system: sistema, messages: [{ role: 'user', content: usuario }] }),
  });
  if (!r.ok) {
    const t = await r.text();
    if (/credit|billing|balance/i.test(t)) throw new Error('A conta da IA está sem créditos.');
    throw new Error('A IA não respondeu (' + r.status + '). Tente de novo em instantes.');
  }
  const d = await r.json();
  const txt = (d.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const ini = txt.indexOf('{'), fim = txt.lastIndexOf('}');
  if (ini < 0 || fim < ini) throw new Error('A IA não devolveu um resultado legível.');
  try { return JSON.parse(txt.slice(ini, fim + 1)); } catch { throw new Error('A IA devolveu um resultado incompleto (arquivo grande demais?). Tente enviar menos arquivos por vez.'); }
}

// ---------- planilhas: a IA só identifica as colunas; o servidor converte TODAS as linhas ----------
function lerCsv(txt) {
  const linhas = []; let campo = '', linha = [], aspas = false;
  const sep = (txt.split('\n')[0].match(/;/g) || []).length > (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (aspas) { if (c === '"' && txt[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; continue; }
    if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter(l => l.some(v => String(v).trim()));
}

const SIS_PLANILHA = `Você analisa planilhas de projetos de implantação de manutenção HVAC (climatização) da Arpol.
Receberá o começo de uma planilha (linhas numeradas a partir de 0, separadas por " | ").
Responda SÓ com JSON:
{"tipo":"ativos"|"verificacoes"|"pavimentos"|"atividades"|"outro","cabecalho":<número da linha do cabeçalho>,
 "colunas":{"t":idx,"d":idx,"p":idx,"l":idx,"s":idx,"te":idx,"f":idx,"c":idx,"v":idx,"dt":idx,"ap":idx,"o":[idx,...]},
 "pavimentoFixo":"texto ou vazio","cliente":"","empreendimento":"","resumo":"1 frase sobre o que é a planilha"}
Significado das colunas (use null se não existir):
- t: TAG / código / identificação do equipamento
- d: descrição / modelo / fabricante do equipamento
- p: pavimento / andar / bloco / setor
- l: local / ambiente / sala
- s: número de série
- te: tipo de equipamento (fancoil, split, chiller, VRF, self, exaustor…)
- f: família/sistema (HVAC, elétrica…); c: empresa responsável; v: status de verificação (aprovado/reprovado)
- dt: data da verificação/inspeção; ap: apontamentos / problemas encontrados / não conformidades
- o: lista de outras colunas úteis (capacidade, tensão, observação) para juntar nas observações
"ativos" = lista de equipamentos (cada linha um equipamento, cadastro/inventário).
"verificacoes" = relatório/checklist de verificação, inspeção ou comissionamento: cada linha um equipamento (TAG) com resultado (aprovado, reprovado, pendência) e/ou problemas encontrados.
"atividades" = cronograma/plano de ação. Na dúvida entre ativos e verificacoes: se a planilha traz resultado de inspeção ou problemas por equipamento, é "verificacoes".`;

async function planilhaParaImp(arq) {
  const linhas = lerCsv(arq.texto);
  if (linhas.length < 2) return null;
  const amostra = linhas.slice(0, 25).map((l, i) => i + ': ' + l.map(v => String(v).trim().slice(0, 60)).join(' | ')).join('\n');
  const m = await ia(SIS_PLANILHA, `Arquivo: ${arq.nome}\nTotal de linhas: ${linhas.length}\n\n${amostra}`, 1200);
  const imp = { emp: { cliente: m.cliente || '', nome: m.empreendimento || '' }, at: [], rows: [], prem: [], pav: [] };
  const C = m.colunas || {}, h = Number(m.cabecalho) || 0, cab = linhas[h] || [];
  const val = (l, k) => (C[k] === null || C[k] === undefined || C[k] === '') ? '' : String(l[Number(C[k])] ?? '').trim();
  if (m.tipo === 'ativos') {
    for (const l of linhas.slice(h + 1)) {
      const t = val(l, 't'), d = val(l, 'd');
      if (!t && !d) continue;
      const obs = (Array.isArray(C.o) ? C.o : []).map(i => { const v = String(l[i] ?? '').trim(); return v ? `${String(cab[i] || '').trim() || 'Info'}: ${v}` : ''; }).filter(Boolean).join(' · ');
      let v = val(l, 'v'); v = /reprov/i.test(v) ? 'Reprov.' : /pend/i.test(v) ? 'Aprov. com Pendência' : /aprov|ok\b/i.test(v) ? 'Aprov.' : '';
      imp.at.push({ p: (val(l, 'p') || m.pavimentoFixo || 'GERAL').toUpperCase(), l: val(l, 'l'), t, d, s: val(l, 's'), te: val(l, 'te'), f: val(l, 'f') || 'HVAC', c: val(l, 'c') || 'Arpol', st: '', v, r: 'Planilha ' + arq.nome, o: obs, a: '' });
    }
    imp.prem.push({ b: `Lista de ativos importada de "${arq.nome}"`, c: 'Informativo', d: `${imp.at.length} equipamentos. ${m.resumo || ''}`.trim() });
  } else if (m.tipo === 'verificacoes') {
    // cada linha vira uma verificação (entra na revisão como evento, para conferir antes de incluir)
    imp.ver = [];
    for (const l of linhas.slice(h + 1)) {
      const t = val(l, 't'); if (!t) continue;
      const bruto = val(l, 'v'), ap = val(l, 'ap');
      const v = /reprov|não conforme|nao conforme|nc|falh/i.test(bruto) ? 'Reprov.' : /pend|ressalva/i.test(bruto) ? 'Aprov. com Pendência' : /aprov|conforme|ok/i.test(bruto) ? 'Aprov.' : (ap ? 'Aprov. com Pendência' : '');
      const obs = (Array.isArray(C.o) ? C.o : []).map(i => { const x = String(l[i] ?? '').trim(); return x ? `${String(cab[i] || '').trim() || 'Info'}: ${x}` : ''; }).filter(Boolean).join(' · ');
      let dt = val(l, 'dt'); const md = dt.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/); dt = md ? `${md[3].length === 2 ? '20' + md[3] : md[3]}-${md[2].padStart(2, '0')}-${md[1].padStart(2, '0')}` : (/^\d{4}-\d{2}-\d{2}/.test(dt) ? dt.slice(0, 10) : '');
      imp.ver.push({ t, p: val(l, 'p'), l: val(l, 'l'), d: val(l, 'd'), s: val(l, 's'), te: val(l, 'te'), v, ap, o: obs, dt });
    }
  } else if (m.tipo === 'pavimentos') {
    for (const l of linhas.slice(h + 1)) { const p = val(l, 'p') || String(l[0] || '').trim(); if (p) imp.pav.push([p.toUpperCase(), p, val(l, 'l')]); }
  } else {
    // atividades ou outro: manda o conteúdo para a leitura de texto
    return { texto: true };
  }
  return imp;
}

// ---------- conversas e textos: a IA extrai atividades, chamados, ocorrências, premissas e apontamentos ----------
function sisTexto(fases, tags, existentes) {
  return `Você é o analista de implantação da Arpol (manutenção de climatização/HVAC). Recebe conversas exportadas do WhatsApp
e outros textos de um projeto e preenche o "Gerenciamento de Implantação". Seja fiel ao que está escrito: não invente.
Responda SÓ com JSON neste formato:
{"emp":{"nome":"nome do empreendimento","cliente":"nome do cliente","local":"cidade/endereço"},
 "d0":"AAAA-MM-DD (data de início da implantação, se der para saber)",
 "rows":[{"id":"CH-01","n":"título curto","f":"fase","r":"Contratada|Cliente|Contratada / Cliente","e":"equipe","st":"A Iniciar|Em Andamento|Aguardando|Concluído","ob":"situação atual em 1-2 frases","ini":"AAAA-MM-DD","fim":"AAAA-MM-DD","tk":[{"t":"DD/MM HH:MM · local · o que foi pedido — retorno","p":"AAAA-MM-DD","ok":true}]}],
 "prem":[{"b":"título","c":"Informativo|Pendência|Risco|Decisão","d":"detalhe"}],
 "apont":{"TAG-DO-EQUIPAMENTO":"[DD/MM] apontamento curto"},
 "status":{"TAG":{"v":"Aprov.|Reprov.|Aprov. com Pendência","o":"motivo curto"}}}
Regras:
- Chamados/pedidos de atendimento: agrupe por SEMANA (segunda a domingo) em uma linha cada, id "CH-01", "CH-02"…, n = "Chamados semana DD/MM a DD/MM (N chamados)", f = "05 Chamados de climatização (WhatsApp)", r = "Contratada", e = "Equipe Fixa"; cada chamado vira uma tarefa em tk (ok=true se teve retorno/atendimento).
- Problemas técnicos, falhas, trocas de peça, pendências de obra: uma linha por ocorrência, id "OC-01"…, f = "06 Ocorrências técnicas".
- Atividades do plano de implantação citadas (mobilização, inventário, comissionamento, treinamento…): use as fases existentes: ${fases.join(' | ')}; id "AT-01"…
- st: Concluído se resolvido; Em Andamento se começou; Aguardando se depende de terceiro/cliente; A Iniciar se só foi planejado.
- prem: resumo do projeto (contatos-chave sem telefone, escopo, decisões, riscos, pendências em aberto). No máximo 15 linhas.
- apont/status: só para TAGs que aparecem no texto${tags.length ? ' (TAGs conhecidas do projeto: ' + tags.slice(0, 120).join(', ') + ')' : ''}.
- Nunca copie telefones, CPF, RG, placas, e-mails ou senhas.
- Datas sempre AAAA-MM-DD. Se o ano não aparecer, use o ano da conversa.${existentes && existentes.length ? `
- O PROJETO JÁ EXISTE e já tem estas atividades (id · título · situação). Inclua SÓ informações NOVAS: não repita o que já está registrado.
  Use ids NOVOS (continue a numeração). Se uma atividade existente mudou de situação, crie em "atualizar" {"ID":{"st":"...","ob":"nova situação","fim":"AAAA-MM-DD"}}.
${existentes.join('\n')}` : ''}`;
}

const limparPessoal = t => String(t || '')
  .replace(/\+?\d{2}\s?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/g, '[telefone]')
  .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[cpf]')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail]');

async function textoParaImp(textos, fases, tags, existentes) {
  // WhatsApp: fica com o fim da conversa se for muito longa (o mais recente importa mais)
  const LIM = 150000;
  let corpo = textos.map(t => `===== ARQUIVO: ${t.nome} =====\n${limparPessoal(t.texto)}`).join('\n\n');
  let cortado = false;
  if (corpo.length > LIM) { corpo = corpo.slice(-LIM); cortado = true; }
  const imp = await ia(sisTexto(fases, tags, existentes), (cortado ? '(Conversa longa: segue a parte mais recente.)\n\n' : '') + corpo, 16000);
  return { imp, cortado };
}

// ---------- tudo junto ----------
const limparArquivos = arquivos => {
  if (!Array.isArray(arquivos) || !arquivos.length) throw new Error('Inclua pelo menos um arquivo.');
  arquivos = arquivos.filter(a => a && a.texto && String(a.texto).trim()).map(a => ({ nome: String(a.nome || 'arquivo').slice(0, 120), texto: String(a.texto), tipo: a.tipo || '' }));
  if (!arquivos.length) throw new Error('Não consegui ler nenhum conteúdo dos arquivos enviados.');
  return arquivos;
};

async function criarDeArquivos({ nome, arquivos }, autor) {
  arquivos = limparArquivos(arquivos);
  const proj = await implantacao.criar({ nome, modelo: 'estrutura' }, autor);
  const resumo = await processar(proj.id, arquivos, autor, false);
  // nada foi lido (IA fora do ar, arquivos ilegíveis): desfaz o projeto vazio e mostra o motivo
  if (!resumo.ativos && !resumo.atividades && !resumo.verificacoes && resumo.avisos.length) {
    try { await implantacao.apagar(proj.id, autor); } catch {}
    throw new Error('Não consegui preencher o projeto: ' + resumo.avisos.join(' · '));
  }
  return { id: proj.id, nome: proj.nome, resumo };
}

// "Adicionar novas informações" num projeto que já existe: só acrescenta o que é novo e atualiza o que mudou
async function adicionarArquivos({ id, arquivos }, autor) {
  arquivos = limparArquivos(arquivos);
  const proj = await implantacao.obter(id);
  if (!proj) throw new Error('Projeto não encontrado.');
  const resumo = await processar(id, arquivos, autor, true);
  if (!resumo.ativos && !resumo.atividades && !resumo.verificacoes && !resumo.atualizadas && resumo.avisos.length) throw new Error('Não consegui ler as novas informações: ' + resumo.avisos.join(' · '));
  return { id, nome: proj.nome, resumo };
}

async function processar(projId, arquivos, autor, existente) {
  const proj = { id: projId };
  const fases = [...new Set(implantacao.modelo('estrutura').rows.map(r => r.f))];
  const resumo = { arquivos: arquivos.length, ativos: 0, atividades: 0, atualizadas: 0, premissas: 0, verificacoes: 0, avisos: [] };
  const textos = [];
  const atual = existente ? (await implantacao.obter(projId))?.dados || {} : {};
  let tags = (atual.at || []).map(a => a.t).filter(Boolean);
  for (const f of atual.rows || []) if (f.f && !fases.includes(f.f)) fases.push(f.f);
  const existentes = (atual.rows || []).slice(-150).map(r => `${r.id} · ${String(r.n).slice(0, 90)} · ${r.st || ''}`);
  const idsUsados = new Set((atual.rows || []).map(r => r.id));
  // 1) planilhas primeiro (a Lista de Ativos ajuda a reconhecer as TAGs citadas nas conversas)
  for (const a of arquivos) {
    if (a.tipo !== 'planilha') { textos.push(a); continue; }
    try {
      const imp = await planilhaParaImp(a);
      if (!imp) continue;
      if (imp.texto) { textos.push({ nome: a.nome, texto: lerCsv(a.texto).slice(0, 400).map(l => l.join(' | ')).join('\n') }); continue; }
      imp.chave = 'arq:' + a.nome + ':' + Date.now();
      if (!imp.pav.length && imp.at.length) imp.pav = [...new Set(imp.at.map(x => x.p))].map(p => [p, p.charAt(0) + p.slice(1).toLowerCase(), '']);
      const r = await implantacao.aplicarImp(proj.id, imp, autor, a.nome);
      if (r) { resumo.ativos += r.ativos; resumo.premissas += r.premissas; }
      tags.push(...imp.at.map(x => x.t).filter(Boolean));
    } catch (e) { resumo.avisos.push(`${a.nome}: ${e.message}`); }
  }
  // 2) conversas e textos
  if (textos.length) {
    try {
      const { imp, cortado } = await textoParaImp(textos, fases, tags, existentes);
      if (cortado) resumo.avisos.push('A conversa era muito longa: foi lida a parte mais recente.');
      imp.chave = 'txt:' + Date.now();
      imp.rows = (Array.isArray(imp.rows) ? imp.rows : []).filter(r => r && r.n).map((r, i) => ({
        id: String(r.id || 'AT-' + (i + 1)).slice(0, 12), n: String(r.n).slice(0, 200), f: r.f || fases[0], r: r.r || 'Contratada', e: r.e || 'Equipe Fixa',
        st: ST.includes(r.st) ? r.st : 'A Iniciar', ob: String(r.ob || '').slice(0, 800), ini: /^\d{4}-\d{2}-\d{2}$/.test(r.ini) ? r.ini : '', fim: /^\d{4}-\d{2}-\d{2}$/.test(r.fim) ? r.fim : '',
        tk: (Array.isArray(r.tk) ? r.tk : []).slice(0, 60).map(t => ({ t: String(t.t || '').slice(0, 300), p: /^\d{4}-\d{2}-\d{2}$/.test(t.p) ? t.p : '', ok: !!t.ok })),
      }));
      // ids que já existem no projeto ganham o próximo número livre do mesmo prefixo
      for (const r of imp.rows) {
        if (!idsUsados.has(r.id)) { idsUsados.add(r.id); continue; }
        const pre = (r.id.match(/^[A-Z]+/) || ['AT'])[0];
        let n = 1; while (idsUsados.has(`${pre}-${String(n).padStart(2, '0')}`)) n++;
        r.id = `${pre}-${String(n).padStart(2, '0')}`; idsUsados.add(r.id);
      }
      // atividades que já existiam e mudaram de situação
      if (existente && imp.atualizar && typeof imp.atualizar === 'object') {
        const muda = {};
        for (const [rid, u] of Object.entries(imp.atualizar)) if (u && (atual.rows || []).some(x => x.id === rid)) muda[rid] = { st: ST.includes(u.st) ? u.st : undefined, ob: u.ob ? String(u.ob).slice(0, 800) : undefined, fim: /^\d{4}-\d{2}-\d{2}$/.test(u.fim || '') ? u.fim : undefined };
        if (Object.keys(muda).length) { resumo.atualizadas += await implantacao.atualizarAtividades(projId, muda, autor); }
      }
      imp.prem = (Array.isArray(imp.prem) ? imp.prem : []).slice(0, 20).map(p => ({ b: String(p.b || '').slice(0, 200), c: p.c || null, d: p.d ? String(p.d).slice(0, 1000) : null }));
      imp.prem.unshift({ b: `${existente ? 'NOVAS INFORMAÇÕES ADICIONADAS' : 'IMPORTADO DOS ARQUIVOS ENVIADOS'} (${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })})`, c: null, d: arquivos.map(a => a.nome).join(' · ') });
      const st = {};
      for (const [t, v] of Object.entries(imp.status || {})) if (v && VERIF.includes(v.v)) st[t] = { v: v.v, o: v.o ? String(v.o).slice(0, 300) : '' };
      imp.status = st;
      imp.apont = Object.fromEntries(Object.entries(imp.apont || {}).map(([k, v]) => [k, String(v).slice(0, 400)]));
      imp.emp = imp.emp && typeof imp.emp === 'object' ? imp.emp : {};
      if (!/^\d{4}-\d{2}-\d{2}$/.test(imp.d0 || '')) delete imp.d0;
      imp.at = []; imp.pav = [];
      const r = await implantacao.aplicarImp(proj.id, imp, autor, 'conversas/textos');
      if (r) { resumo.atividades += r.atividades; resumo.premissas += r.premissas; resumo.verificacoes += r.verificacoes; }
    } catch (e) { resumo.avisos.push('Conversas: ' + e.message); }
  }
  return resumo;
}

module.exports = { criarDeArquivos, adicionarArquivos, lerCsv, limparPessoal, planilhaParaImp, ia };
