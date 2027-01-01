// CTA › Auditoria de duplicidades e divergências de contratos e pessoas. SOMENTE LEITURA: não grava, não apaga, não funde nada.
// O relatório é montado na hora, devolvido ao administrador para baixar e nunca é guardado no servidor nem no repositório.
// Regra de ouro: nome parecido NÃO decide sozinho. As decisões do dono (iguais, separados, a conferir) chegam como texto,
// em tempo de execução, e valem mais do que qualquer cálculo. Nenhum nome real fica no código.
const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const limpo = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const K = s => String(s || '').toLowerCase();
const GENERICAS = /\b(de|da|do|das|dos|e|edificio|ed|edif|torre|torres|condominio|cond|predio)\b/g;
// chave do nome: sem acento/pontuação e sem palavras genéricas (edifício, ed., torre…)
const chave = t => semAcento(t).replace(/[^a-z0-9 ]+/g, ' ').replace(GENERICAS, ' ').replace(/\s+/g, ' ').trim();
const chaveNome = t => chave(t) || chaveCheia(t);
const chaveCheia = t => semAcento(t).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const ROMANO = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/;
// identificadores que diferenciam contratos de mesma "família": números e algarismos romanos (JK 140 ≠ JK 180; Atrium II ≠ Atrium III)
const identificadores = t => chaveCheia(t).split(' ').filter(w => /^\d+$/.test(w) || ROMANO.test(w)).sort().join(',');
function distancia(a, b) {
  const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n);
  let p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; }
  return p[n];
}
const palavras = c => new Set(c.split(' ').filter(Boolean));
// "melicidade" dentro de "mercado livre melicidade": todas as palavras do menor aparecem no maior
const contido = (a, b) => { const x = palavras(a), y = palavras(b), [p, g] = x.size <= y.size ? [x, y] : [y, x]; return p.size > 0 && [...p].every(w => g.has(w)); };
const inter = (a, b) => [...a].filter(x => b.has(x));

// ---------- decisões do dono (texto, uma por linha; # comenta) ----------
//   igual: Nome A = Nome B = Nome C          (mesmo contrato)
//   separado: Nome A | Nome B | Nome C       (contratos diferentes, nunca fundir)
//   conferir: Nome A | Nome B                (ainda sem decisão)
//   separado-todos: Nome                     (TODOS os cadastros com esse nome, ou que contenham essas palavras, são contratos diferentes entre si, mesmo com nome e supervisor idênticos)
//   separado-id: t:abc | p:cl-3              (separa por ID interno, para homônimos; os IDs aparecem no relatório)
//   pessoa-igual: Nome ou login = Nome ou login
//   supervisor-do-contrato: Contrato 1 | Contrato 2 = Supervisor   (Etapa 2: quem responde por contratos hoje sem supervisor)
//   coordenador-do-contrato: Contrato = Coordenador              (exceção aprovada e visível; o normal é vir da hierarquia)
//   superior: Pessoa = Superior imediato                         (Etapa 2: correção de hierarquia decidida)
//   pessoa-destino: login antigo -> login oficial                (Etapa 2: redirecionar tudo para o login oficial; histórico fica)
//   superior-vazio: Supervisor                                   (Etapa 2: técnicos alocados nos contratos dele e sem superior passam a tê-lo como superior, salvo cobertura)
//   contagem-esperada: Supervisor = N                           (Etapa 2: a prévia confere quantos contratos ele terá na base única)
//   conferir-pessoa: Pessoa                                      (Etapa 2: mostra antes e depois)
//   esperado: Contrato | supervisor 1, supervisor 2 | coordenador   (confere o que está cadastrado; campo vazio não confere)
function lerDecisoes(texto) {
  const d = { iguais: [], separados: [], separadosTodos: [], separadosId: [], conferir: [], supervisorDoContrato: [], coordenadorDoContrato: [], superiores: [], pessoaDestino: [], superiorVazio: [], conferirPessoa: [], criarContratos: [], totalOficial: 0, contagemEsperada: [], pessoasIguais: [], esperados: [], ignoradas: [] };
  for (const bruta of String(texto || '').split(/\r?\n/)) {
    const l = limpo(bruta); if (!l || l.startsWith('#')) continue;
    const m = /^(igual|separado-todos|separado-id|separado|conferir|pessoa-igual|esperado|supervisor-do-contrato|coordenador-do-contrato|superior|pessoa-destino|superior-vazio|conferir-pessoa|contagem-esperada|criar-contrato-planilha|total-contratos-oficiais)\s*:\s*(.+)$/i.exec(l);
    if (!m) { d.ignoradas.push(l); continue; }
    const tipo = m[1].toLowerCase(), r = m[2];
    if (tipo === 'igual') d.iguais.push(r.split('=').map(limpo).filter(Boolean));
    else if (tipo === 'supervisor-do-contrato' || tipo === 'coordenador-do-contrato') { const [a, b] = r.split('='); (tipo === 'supervisor-do-contrato' ? d.supervisorDoContrato : d.coordenadorDoContrato).push({ contratos: (a || '').split('|').map(limpo).filter(Boolean), pessoa: limpo(b) }); }
    else if (tipo === 'criar-contrato-planilha') { const [a, b] = r.split('='); d.criarContratos.push({ nome: limpo(a), pessoa: limpo(b) }); }
    else if (tipo === 'total-contratos-oficiais') d.totalOficial = Number(limpo(r)) || 0;
    else if (tipo === 'superior') { const [a, b] = r.split('='); d.superiores.push({ pessoa: limpo(a), superior: limpo(b) }); }
    else if (tipo === 'pessoa-destino') { const [a, b] = r.split('->'); d.pessoaDestino.push({ de: limpo(a), para: limpo(b) }); }
    else if (tipo === 'contagem-esperada') { const [a, b] = r.split('='); d.contagemEsperada.push({ pessoa: limpo(a), n: Number(limpo(b)) }); }
    else if (tipo === 'superior-vazio') d.superiorVazio.push(limpo(r));
    else if (tipo === 'conferir-pessoa') d.conferirPessoa.push(limpo(r));
    else if (tipo === 'separado-todos') d.separadosTodos.push(limpo(r));
    else if (tipo === 'separado-id') d.separadosId.push(r.split('|').map(limpo).filter(Boolean));
    else if (tipo === 'separado') d.separados.push(r.split('|').map(limpo).filter(Boolean));
    else if (tipo === 'conferir') d.conferir.push(r.split('|').map(limpo).filter(Boolean));
    else if (tipo === 'pessoa-igual') d.pessoasIguais.push(r.split('=').map(limpo).filter(Boolean));
    else { const [nome, sups, coord] = r.split('|').map(limpo); d.esperados.push({ nome, sups: (sups || '').split(',').map(limpo).filter(Boolean), coord: coord || '' }); }
  }
  return d;
}

// ---------- coleta (só leitura) ----------
async function coletar({ auth, pmoc, perfis, tt, fotos, team }) {
  const gente = await auth.listarPublico();
  const porLogin = new Map(gente.map(p => [K(p.usuario), p]));
  const ativos = gente.filter(p => p.ativo);
  const nomeDe = l => { const p = porLogin.get(K(l)); return p ? (p.nome || p.usuario) : String(l || ''); };
  const coordDe = login => { const c = team.coordenadorDe(ativos, login); return c ? c.usuario : ''; };
  const ler = async (chaveLoja, vazio) => { try { return await perfis.criarLoja(chaveLoja, () => vazio).ler(); } catch { return vazio; } };
  const [teamD, clientes, docs, chamados, alertas, emails, cfgTt, prev, etiquetas, gestao, idxFotos] = await Promise.all([
    perfis.team.ler(), pmoc.listarClientes(), ler('pmoc-docs', { docs: [] }), tt.interno.chamLoja.ler(), ler('tt-alertas', { itens: [] }), ler('tt-emails', { itens: [] }),
    tt.interno.cfgLoja.ler(), tt.interno.prevLoja.ler(), ler('etiquetas', { registros: [] }), ler('contratos-gestao', { pendentes: [] }), fotos.indice().catch(() => ({}))]);
  const conta = (lista, f) => { const m = new Map(); for (const x of lista || []) { const v = f(x); if (v) m.set(v, (m.get(v) || 0) + 1); } return m; };
  const docsPor = conta(docs.docs, x => x.clienteId), etqPor = conta(etiquetas.registros, x => x.clienteId || (x.ficha && x.ficha.clienteId));
  const chamPor = conta(chamados.itens, x => x.contrato), alertPor = conta(alertas.itens, x => x.contrato), mailPor = conta(emails.itens, x => x.contrato);
  const prevIds = new Set(Object.keys(prev.vigentes || {}).map(c => String(c).split('|')[0])), cfgIds = new Set(Object.keys(cfgTt.contratos || {}));
  const vinc = id => ({ chamadosTermicos: chamPor.get(id) || 0, alertasTermicos: alertPor.get(id) || 0, emailsTermicos: mailPor.get(id) || 0, configTermica: cfgIds.has(id), previsaoTermica: [...prevIds].some(p => p === id || p.startsWith(id)) });
  const contratos = [];
  for (const c of teamD.contratos || []) {
    const sups = team.donosDe(c);
    contratos.push({ id: 't:' + c.id, idInterno: c.id, modulo: 'CTA Team (Estrutura Operacional / CTA HUB › Contratos)', nome: c.nome, cliente: c.cliente || '', local: c.local || '',
      supervisores: sups, coordenador: c.coordenador || coordDe(sups[0]), coordenadorGravado: c.coordenador || '', coordenadorPelaHierarquia: sups[0] ? coordDe(sups[0]) : '',
      equipe: [...new Set([...(c.tecnicos || []), ...(c.pessoas || []).map(p => p.usuario).filter(Boolean)])],
      alocacoes: [...(c.tecnicos || []).map(u => ({ usuario: u, papel: 'tecnico' })), ...(c.pessoas || []).map(p => ({ usuario: p.usuario || '', nome: p.nome, papel: p.papel || 'colaborador' }))], supervisoresAdicionais: c.supervisores || [], qtdAtivos: 0, unidades: 0, documentos: 0, etiquetas: 0, foto: !!idxFotos['ct-' + c.id],
      inativo: !!c.inativo || !!c.absorvidoPor, ...vinc('t:' + c.id), obs: c.obs || '' });
  }
  for (const c of clientes) {
    const g = c.gestao || {}, sups = [...new Set([g.supervisor, ...(g.supervisores || [])].filter(Boolean))];
    contratos.push({ id: 'p:' + c.id, idInterno: c.id, modulo: 'PMOC (cadastro com ativos)', nome: c.nome, cliente: '', local: c.local || '', supervisores: sups,
      coordenador: g.coordenador || (sups[0] ? coordDe(sups[0]) : ''), coordenadorGravado: g.coordenador || '', coordenadorPelaHierarquia: sups[0] ? coordDe(sups[0]) : '',
      equipe: [...new Set([...(g.colaboradores || []), ...(g.equipe || []), ...(g.pessoas || [])].map(x => (typeof x === 'string' ? x : x && x.usuario)).filter(Boolean))],
      alocacoes: (g.pessoas || []).map(p => ({ usuario: p.usuario || '', nome: p.nome, papel: p.papel || 'colaborador' })), supervisoresAdicionais: [],
      qtdAtivos: (c.ativos || []).length, unidades: (c.unidades || []).length, documentos: docsPor.get(c.id) || 0, etiquetas: etqPor.get(c.id) || 0, foto: false,
      inativo: !!c.inativo, ...vinc('p:' + c.id), obs: '' });
  }
  return { gente, ativos, porLogin, nomeDe, contratos, pendentesGestao: (gestao.pendentes || []).map(p => p.contrato || p.nome || '').filter(Boolean),
    totais: { usuarios: gente.length, usuariosAtivos: ativos.length, contratosTeam: (teamD.contratos || []).length, clientesPmoc: clientes.length, chamadosTermicos: (chamados.itens || []).length } };
}

// ---------- análise (pura: recebe a coleta e as decisões; usada também nos testes) ----------
function analisar(col, dec = lerDecisoes('')) {
  const { contratos, nomeDe, porLogin } = col, ativosC = contratos.filter(c => !c.inativo);
  const ck = new Map(contratos.map(c => [c.id, chaveNome(c.nome)]));
  // cadastro composto ("Predio Um / Predio Dois"): o nome inteiro e cada parte separada por "/" valem como nome do contrato
  const partes = new Map(contratos.map(c => [c.id, [chaveNome(c.nome), ...String(c.nome).split('/').map(chaveNome)].filter(Boolean)]));
  const idsPorNome = (nm, aprox) => { const k = chaveNome(nm), ex = ativosC.filter(c => partes.get(c.id).includes(k)).map(c => c.id); if (ex.length || k.length < 6) return ex;
    const fz = ativosC.filter(c => distancia(ck.get(c.id), k) <= 2).map(c => c.id); // grafia diferente (grafia com uma letra a mais ou a menos) só vale para achar o nome da SUA decisão
    return fz.length || !aprox ? fz : ativosC.filter(c => contido(ck.get(c.id), k) && k.includes(' ')).map(c => c.id); };
  const sem = { naoAchados: [] }, status = [];
  const grupos = (lista, tipo) => lista.map(nomes => { const achados = nomes.map(n => ({ nome: n, ids: idsPorNome(n) })); const algum = achados.some(a => a.ids.length); achados.forEach(a => { a.opcional = !a.ids.length && algum && tipo === 'igual'; }); achados.filter(a => !a.ids.length && !a.opcional).forEach(a => sem.naoAchados.push(a.nome)); const ids = [...new Set(achados.flatMap(a => a.ids))]; status.push({ tipo, nomes, achados, ids }); return { nomes, ids }; });
  const gIguais = grupos(dec.iguais, 'igual'), gConf = grupos(dec.conferir, 'conferir');
  const gSep = grupos(dec.separados, 'separado');
  // separado-todos: cada contrato achado vira um grupo de 1 + todos separados entre si; separado-id: IDs informados
  const todosSep = dec.separadosTodos.map(nm => { const ws = chaveNome(nm).split(' ').filter(Boolean); const ids = ativosC.filter(c => ws.every(w => palavras(ck.get(c.id)).has(w))).map(c => c.id); if (!ids.length) sem.naoAchados.push(nm); status.push({ tipo: 'separado-todos', nomes: [nm], achados: [{ nome: nm, ids }], ids }); return { nomes: [nm], ids }; });
  const idSep = dec.separadosId.map(l => { const ids = l.filter(i => ativosC.some(c => c.id === i)); l.filter(i => !ids.includes(i)).forEach(i => sem.naoAchados.push('ID ' + i)); status.push({ tipo: 'separado-id', nomes: l, achados: l.map(i => ({ nome: i, ids: ids.includes(i) ? [i] : [] })), ids }); return { nomes: l, ids }; });
  const gSepTudo = [...gSep, ...todosSep, ...idSep];
  const par = (a, b) => [a, b].sort().join('~');
  const noGrupo = (gs, a, b) => gs.some(g => g.ids.includes(a) && g.ids.includes(b));
  const pares = { A: [], B: [], C: [] };
  const eqSup = (a, b) => inter(new Set(a.supervisores.map(K)), new Set(b.supervisores.map(K))).length > 0;
  for (let i = 0; i < ativosC.length; i++) for (let j = i + 1; j < ativosC.length; j++) {
    const a = ativosC[i], b = ativosC[j], ka = ck.get(a.id), kb = ck.get(b.id); if (!ka || !kb) continue;
    const prova = [], falta = [];
    let classe = null, decisao = '';
    if (noGrupo(gSepTudo, a.id, b.id)) { classe = 'C'; decisao = 'decisão do dono: contratos separados'; }
    else if (noGrupo(gIguais, a.id, b.id)) { classe = 'A'; decisao = 'decisão do dono: mesmo contrato'; }
    else if (noGrupo(gConf, a.id, b.id)) { classe = 'B'; decisao = 'ainda sem decisão do dono'; }
    else {
      const ia = identificadores(a.nome), ib = identificadores(b.nome);
      const igual = ka === kb, proximo = igual || contido(ka, kb) || (Math.min(ka.length, kb.length) >= 6 && distancia(ka, kb) <= 2);
      if (!proximo) continue;
      if (ia !== ib) { classe = 'C'; decisao = `numeração/identificador diferente (${ia || '—'} × ${ib || '—'}): contratos distintos`; }
      else {
        if (igual) prova.push('mesmo nome depois de tirar acento, pontuação e palavras genéricas'); else prova.push('nome muito parecido (um contém o outro ou difere por poucas letras)');
        const cl = chave(a.cliente) && chave(a.cliente) === chave(b.cliente), lo = chave(a.local) && chave(a.local) === chave(b.local), su = eqSup(a, b);
        const tagsA = a.qtdAtivos, tagsB = b.qtdAtivos, eq = inter(new Set(a.equipe.map(K)), new Set(b.equipe.map(K))).length;
        const indep = [];
        if (cl && a.cliente !== a.nome) indep.push('mesmo cliente'); if (lo) indep.push('mesmo local'); if (su) indep.push('mesmo supervisor'); if (eq) indep.push(`${eq} pessoa(s) em comum na equipe`);
        if (a.modulo !== b.modulo) prova.push('estão em módulos/cadastros diferentes (Team × PMOC)');
        if (tagsA && tagsB) falta.push('os dois têm ativos: confirmar se os ativos são os mesmos');
        classe = igual && indep.length ? 'A' : 'B';
        prova.push(...indep.map(x => 'evidência independente: ' + x));
        if (classe === 'B') falta.push(igual ? 'só o nome coincide: falta cliente, local, supervisor ou equipe em comum' : 'nome parecido: falta confirmar com cliente, local, supervisor e equipe');
      }
    }
    pares[classe].push({ a: a.id, b: b.id, decisao, prova, falta, chave: par(a.id, b.id) });
  }
  // grupos (componentes conexos) para A e B
  const agrupar = lista => { const pai = new Map(); const f = x => { while ((pai.get(x) || x) !== x) x = pai.get(x); return x; };
    for (const p of lista) { pai.set(f(p.a), f(p.b)); } const m = new Map();
    for (const p of lista) for (const id of [p.a, p.b]) { const r = f(id); (m.get(r) || m.set(r, new Set()).get(r)).add(id); }
    return [...m.values()].map(s => [...s]); };
  const porId = new Map(contratos.map(c => [c.id, c]));
  const peso = c => c.qtdAtivos * 5 + c.documentos * 2 + c.chamadosTermicos + (c.modulo.startsWith('PMOC') ? 3 : 0);
  const proposta = ids => {
    const cs = ids.map(i => porId.get(i)).sort((x, y) => (y.modulo.startsWith('PMOC') - x.modulo.startsWith('PMOC')) || peso(y) - peso(x)), fica = cs[0], resto = cs.slice(1);
    const campos = ['nome', 'cliente', 'local', 'coordenador'], conflitos = [];
    for (const f of campos) { const v = [...new Set(cs.map(c => limpo(c[f])).filter(Boolean))]; if (v.length > 1) conflitos.push({ campo: f, valores: cs.map(c => ({ id: c.id, valor: limpo(c[f]) })) }); }
    const sv = cs.map(c => [...c.supervisores].map(K).sort().join(',')); if (new Set(sv.filter(Boolean)).size > 1) conflitos.push({ campo: 'supervisores', valores: cs.map(c => ({ id: c.id, valor: c.supervisores.map(nomeDe).join(' + ') })) });
    const eq = cs.map(c => c.equipe.map(K).sort().join(',')); if (new Set(eq).size > 1) conflitos.push({ campo: 'equipe', valores: cs.map(c => ({ id: c.id, valor: c.equipe.map(nomeDe).join(', ') || '(vazia)' })) });
    const soma = f => resto.reduce((n, c) => n + (c[f] || 0), 0);
    return { permanece: fica.id, nomeOficial: fica.nome, apelidos: [...new Set(resto.map(c => c.nome).filter(n => limpo(n) !== limpo(fica.nome)))],
      aproveitar: 'campo vazio do que permanece recebe o valor do outro; campo preenchido nunca é apagado', conflitos,
      redirecionar: { ativos: soma('qtdAtivos'), unidades: soma('unidades'), documentos: soma('documentos'), etiquetas: soma('etiquetas'), chamadosTermicos: soma('chamadosTermicos'), alertasTermicos: soma('alertasTermicos'), emailsTermicos: soma('emailsTermicos'), fotos: resto.filter(c => c.foto).length, config_e_previsao_termica: resto.filter(c => c.configTermica || c.previsaoTermica).length } };
  };
  const gA = agrupar(pares.A).map(ids => ({ ids, proposta: proposta(ids), pares: pares.A.filter(p => ids.includes(p.a)) }));
  const idsA = new Set(gA.flatMap(g => g.ids));
  const gB = agrupar(pares.B).map(ids => ({ ids, proposta: proposta(ids), pares: pares.B.filter(p => ids.includes(p.a)) }));

  // D: divergências
  const D = [];
  const verSup = c => c.supervisores.map(nomeDe).join(' + ') || '(sem supervisor)';
  for (const g of [...gA, ...gB]) for (const cf of g.proposta.conflitos.filter(x => x.campo !== 'nome')) D.push({ tipo: 'divergência entre cadastros do mesmo contrato (ou provável)', ids: g.ids, campo: cf.campo, valores: cf.valores });
  for (const c of ativosC) {
    if (c.coordenadorGravado && c.coordenadorPelaHierarquia && K(c.coordenadorGravado) !== K(c.coordenadorPelaHierarquia)) D.push({ tipo: 'coordenador gravado no contrato ≠ coordenador pela hierarquia dos supervisores', ids: [c.id], campo: 'coordenador', valores: [{ id: c.id, valor: nomeDe(c.coordenadorGravado) + ' (contrato)' }, { id: c.id, valor: nomeDe(c.coordenadorPelaHierarquia) + ' (hierarquia)' }] });
    const fora = c.equipe.filter(l => !porLogin.has(K(l))); if (fora.length) D.push({ tipo: 'equipe com login que não existe no cadastro de usuários', ids: [c.id], campo: 'equipe', valores: fora.map(l => ({ id: c.id, valor: l })) });
    const desat = c.equipe.filter(l => porLogin.get(K(l)) && !porLogin.get(K(l)).ativo); if (desat.length) D.push({ tipo: 'equipe com pessoa desativada', ids: [c.id], campo: 'equipe', valores: desat.map(l => ({ id: c.id, valor: nomeDe(l) })) });
  }
  for (const e of dec.esperados) {
    const ids = idsPorNome(e.nome, true); status.push({ tipo: 'esperado', nomes: [e.nome], achados: [{ nome: e.nome, ids }], ids }); if (!ids.length) { sem.naoAchados.push(e.nome); continue; }
    for (const id of ids) { const c = porId.get(id), cur = new Set(c.supervisores.map(l => K(nomeDe(l))));
      const faltam = e.sups.filter(s => ![...cur].some(n => chaveCheia(n).includes(chaveCheia(s))));
      const a = c.coordenador ? chaveCheia(nomeDe(c.coordenador)) : '';
      if (faltam.length || (e.coord && !a.includes(chaveCheia(e.coord)))) D.push({ tipo: 'diferente do que o dono informou', ids: [id], campo: 'supervisor/coordenador', valores: [{ id, valor: `cadastrado: ${verSup(c)} / coordenador ${c.coordenador ? nomeDe(c.coordenador) : '(vazio)'}` }, { id, valor: `esperado: ${e.sups.join(' + ')} / coordenador ${e.coord || '(não informado)'}` }] }); }
  }
  // contratos que aparecem em um módulo e somem no outro (por chave de nome, agrupando os já ligados A/B)
  const famDe = new Map(); for (const g of [...gA, ...gB]) for (const id of g.ids) famDe.set(id, 'g:' + g.ids.slice().sort()[0]);
  const fam = c => famDe.get(c.id) || ck.get(c.id) || c.id;
  const mods = new Map(); for (const c of ativosC) { const f = fam(c), s = mods.get(f) || { team: [], pmoc: [] }; (c.id.startsWith('t:') ? s.team : s.pmoc).push(c); mods.set(f, s); }
  const soTeam = [...mods.values()].filter(s => s.team.length && !s.pmoc.length).flatMap(s => s.team), soPmoc = [...mods.values()].filter(s => s.pmoc.length && !s.team.length).flatMap(s => s.pmoc);

  const sem3 = {
    contratosSemSupervisor: ativosC.filter(c => !c.supervisores.length), contratosSemCoordenador: ativosC.filter(c => !c.coordenador), contratosSemEquipe: ativosC.filter(c => !c.equipe.length),
    pessoasSemContrato: col.ativos.filter(p => ['supervisor', 'tecnico', 'coordenador'].includes(p.nivel) && !ativosC.some(c => c.supervisores.concat(c.equipe, [c.coordenador]).map(K).includes(K(p.usuario)))),
    equipeEmSupervisorDiferente: [], contadores: [], soTeam, soPmoc, termicosOrfaos: [],
  };
  for (const p of col.ativos.filter(x => !['supervisor', 'coordenador', 'gerente', 'diretor', 'admin'].includes(x.nivel))) {
    const donos = [...new Set(ativosC.filter(c => c.equipe.map(K).includes(K(p.usuario))).flatMap(c => c.supervisores.map(K)))];
    if (donos.length > 1 || (donos.length === 1 && p.superior && K(p.superior) !== donos[0] && !donos.includes(K(p.superior)))) sem3.equipeEmSupervisorDiferente.push({ pessoa: p.nome || p.usuario, login: p.usuario, superiorNoCadastro: p.superior ? nomeDe(p.superior) : '(sem superior)', supervisoresDosContratos: donos.map(nomeDe) });
  }
  const t = col.totais;
  sem3.contadores = [
    ['Contratos no CTA Team', t.contratosTeam], ['Contratos (clientes) no PMOC', t.clientesPmoc], ['Contratos ativos somando os dois cadastros', ativosC.length],
    ['Contratos distintos se os grupos A forem fundidos', ativosC.length - gA.reduce((n, g) => n + g.ids.length - 1, 0)],
    ['Usuários cadastrados', t.usuarios], ['Usuários ativos', t.usuariosAtivos], ['Chamados do Thermal Twin', t.chamadosTermicos]];

  // pessoas duplicadas
  const ps = col.gente, P = { A: [], B: [], C: [] };
  const pdec = dec.pessoasIguais.map(l => l.map(x => ps.filter(p => chaveCheia(p.nome) === chaveCheia(x) || K(p.usuario) === K(x)).map(p => p.usuario)));
  const noPD = (a, b) => pdec.some(g => g.flat().includes(a) && g.flat().includes(b) && g.some(x => x.includes(a)) && g.some(x => x.includes(b)) && g.findIndex(x => x.includes(a)) !== g.findIndex(x => x.includes(b)));
  const ligadas = new Set(); for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j], na = chaveCheia(a.nome || a.usuario), nb = chaveCheia(b.nome || b.usuario), wa = na.split(' '), wb = nb.split(' ');
    const ev = []; let classe = null;
    if (noPD(a.usuario, b.usuario)) { classe = 'A'; ev.push('decisão do dono: mesma pessoa'); }
    else if (na === nb) { classe = a.nivel === b.nivel && K(a.superior) === K(b.superior) ? 'A' : 'B'; ev.push('mesmo nome completo'); if (a.nivel === b.nivel) ev.push('mesmo nível'); if (K(a.superior) === K(b.superior)) ev.push('mesmo superior'); }
    else if (wa[0] === wb[0] && wa[0].length > 2 && (contido(na, nb) || (wa.length >= 2 && wb.length >= 2 && wa[wa.length - 1] === wb[wb.length - 1]))) { classe = 'B'; ev.push('mesmo primeiro nome e sobrenome compatível'); }
    else if ([a, b].some(x => /^[a-z]+_[a-z]$/i.test(x.usuario)) && wa[0] === wb[0] && wa[0].length > 2) { classe = 'B'; ev.push('login "nome_inicial" com o mesmo primeiro nome'); }
    else if (wa[0] === wb[0] && wa[0].length > 3) { classe = 'C'; ev.push('só o primeiro nome coincide'); }
    if (!classe) continue;
    P[classe].push({ a: `${a.nome || a.usuario} (${a.usuario}${a.ativo ? '' : ', desativado'}, ${a.nivel})`, b: `${b.nome || b.usuario} (${b.usuario}${b.ativo ? '' : ', desativado'}, ${b.nivel})`, evidencias: ev,
      vinculosA: ativosC.filter(c => c.supervisores.concat(c.equipe, [c.coordenador]).map(K).includes(K(a.usuario))).length, vinculosB: ativosC.filter(c => c.supervisores.concat(c.equipe, [c.coordenador]).map(K).includes(K(b.usuario))).length });
  }
  return { A: gA, B: gB, C: { contratos: pares.C }, D, listas: sem3, pessoas: P, decisoesNaoEncontradas: [...new Set(sem.naoAchados)], status, decisoesIgnoradas: dec.ignoradas, idsA };
}

// ---------- relatório em Markdown ----------
const esc = s => String(s ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
const tab = (cab, linhas) => linhas.length ? `| ${cab.join(' | ')} |\n|${cab.map(() => '---').join('|')}|\n${linhas.map(l => `| ${l.map(esc).join(' | ')} |`).join('\n')}\n` : '_Nenhum._\n';
function relatorio(col, r, agora = new Date()) {
  const porId = new Map(col.contratos.map(c => [c.id, c])), n = col.nomeDe;
  const ficha = c => [c.nome, c.id, c.modulo, c.cliente, c.local, c.supervisores.map(n).join(' + ') || '—', c.coordenador ? n(c.coordenador) : '—', c.equipe.length, c.qtdAtivos, c.chamadosTermicos, c.documentos, c.inativo ? 'inativo' : 'ativo'];
  const CAB = ['Nome', 'ID interno', 'Módulo/aba', 'Cliente', 'Local', 'Supervisor(es)', 'Coordenador', 'Equipe', 'Ativos', 'Chamados térmicos', 'Documentos', 'Situação'];
  const nm = id => { const c = porId.get(id); return c ? `${c.nome} [${c.id}]` : id; };
  const bloco = (titulo, gs, dica) => `## ${titulo}\n\n${dica}\n\n` + (gs.length ? gs.map((g, i) => {
    const p = g.proposta;
    return `### ${i + 1}. ${g.ids.map(nm).join('  ≡  ')}\n\n${tab(CAB, g.ids.map(id => ficha(porId.get(id))))}\n` +
      `**Por que:** ${[...new Set(g.pares.flatMap(x => [x.decisao, ...x.prova].filter(Boolean)))].join('; ')}\n\n` +
      (g.pares.some(x => x.falta.length) ? `**O que falta confirmar:** ${[...new Set(g.pares.flatMap(x => x.falta))].join('; ')}\n\n` : '') +
      `**Proposta (nada foi gravado):** permanece ${nm(p.permanece)}; nome oficial "${p.nomeOficial}"; viram apelido de busca: ${p.apelidos.join(', ') || '—'}.\n` +
      `Vínculos a redirecionar: ${Object.entries(p.redirecionar).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ')}.\n` +
      (p.conflitos.length ? `\nConflitos campo a campo (decisão sua):\n\n${tab(['Campo', 'Valores'], p.conflitos.map(c => [c.campo, c.valores.map(v => `${v.id}: ${v.valor || '(vazio)'}`).join('  ×  ')]))}` : '\nSem conflito de campos.\n');
  }).join('\n') : '_Nenhum._\n');
  const lc = l => tab(['Nome', 'ID', 'Módulo', 'Cliente', 'Local'], l.map(c => [c.nome, c.id, c.modulo, c.cliente, c.local]));
  const L = r.listas;
  const todosAtivos = col.contratos.filter(c => !c.inativo);
  return `# Auditoria de contratos e pessoas — SOMENTE LEITURA\n\nGerada em ${agora.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Nada foi gravado, apagado ou fundido. **Este arquivo tem nomes reais: não colocar no GitHub.**\n\n` +
  `## Resumo\n\n${tab(['Item', 'Quantidade'], [...L.contadores, ['Grupo A (duplicidade certa): grupos', r.A.length], ['Grupo B (provável): grupos', r.B.length], ['Grupo C (parecidos, provavelmente diferentes): pares', r.C.contratos.length], ['Grupo D (divergências): itens', r.D.length], ['Pessoas A / B / C', `${r.pessoas.A.length} / ${r.pessoas.B.length} / ${r.pessoas.C.length}`]])}\n` +
  (r.decisoesNaoEncontradas.length ? `Nomes das suas decisões que não achei em nenhum cadastro ativo: ${r.decisoesNaoEncontradas.join('; ')}\n\n` : '') + (r.decisoesIgnoradas.length ? `Linhas das decisões que não entendi (ignoradas): ${r.decisoesIgnoradas.join(' / ')}\n\n` : '') +
  `Fontes lidas: usuários e hierarquia, CTA Team (contratos), PMOC (clientes, ativos, unidades, documentos), Thermal Twin (configuração, previsões, chamados, alertas, e-mails), etiquetas, fotos de contrato e pendências da carga de gestão. O CTA Inspec guarda ocorrências **sem vínculo com contrato** (por decisão), então não entra em fusão; o CTA Supply e o estoque não guardam contrato; os projetos de implantação (MELICIDADE, WTNU) são projetos, não cadastro de contrato.\n\n` +
  `## Conferência das suas decisões (o que cada linha encontrou)\n\n${tab(['Tipo', 'Linha', 'Contratos encontrados (ID)', 'Situação hoje'], r.status.map(x => [x.tipo, x.nomes.join(' ≡ '), x.achados.map(a => a.ids.length ? a.ids.map(nm).join(', ') : `${a.nome}: NÃO ACHEI`).join('  ||  '), (x.tipo === 'igual' ? (x.ids.length > 1 ? `ainda há ${x.ids.length} cadastros ativos (${[...new Set(x.ids.map(i => porId.get(i).modulo.split(' ')[0]))].join(' + ')}): fusão pendente` : x.ids.length === 1 ? 'só 1 cadastro ativo: sem duplicidade' : 'não achei') : x.tipo === 'separado-todos' || x.tipo === 'separado' || x.tipo === 'separado-id' ? `${x.ids.length} cadastro(s) mantidos separados` : x.tipo === 'conferir' ? 'aguardando decisão' : `${x.ids.length} cadastro(s) conferidos`)]))}\n` +
  `## 1. Todos os contratos (${todosAtivos.length} ativos)\n\n${tab(CAB, col.contratos.map(ficha))}\n` +
  bloco('A. Duplicidade certa, com prova', r.A, 'Só entra aqui o que tem decisão sua ou nome igual **mais** evidência independente (cliente, local, supervisor ou equipe).') + '\n' +
  bloco('B. Provável duplicidade (falta confirmar)', r.B, 'Nome coincide ou é muito parecido, mas falta prova independente. Nada será fundido sem a sua decisão.') + '\n' +
  `## C. Nome parecido, mas provavelmente diferentes\n\n${tab(['Contrato 1', 'Contrato 2', 'Motivo'], r.C.contratos.map(p => [nm(p.a), nm(p.b), p.decisao]))}\n` +
  `## D. Divergências sem duplicidade\n\n${tab(['Tipo', 'Contrato(s)', 'Campo', 'Valores'], r.D.map(d => [d.tipo, d.ids.map(nm).join(' / '), d.campo, d.valores.map(v => v.valor).join('  ×  ')]))}\n` +
  `## E. Listas de conferência\n\n### Contratos sem supervisor\n${lc(L.contratosSemSupervisor)}\n### Contratos sem coordenador\n${lc(L.contratosSemCoordenador)}\n### Contratos sem equipe\n${lc(L.contratosSemEquipe)}\n` +
  `### Só no CTA Team (não aparecem no PMOC)\n${lc(L.soTeam)}\n### Só no PMOC (não aparecem no CTA Team)\n${lc(L.soPmoc)}\n` +
  `### Pessoas ativas sem nenhum contrato (supervisor, coordenador ou técnico)\n${tab(['Pessoa', 'Login', 'Nível'], L.pessoasSemContrato.map(p => [p.nome, p.usuario, p.nivel]))}\n` +
  `### Pessoas em equipes de supervisores diferentes do cadastro\n${tab(['Pessoa', 'Login', 'Superior no cadastro', 'Supervisores dos contratos'], L.equipeEmSupervisorDiferente.map(x => [x.pessoa, x.login, x.superiorNoCadastro, x.supervisoresDosContratos.join(' + ')]))}\n` +
  `## F. Pessoas\n\n### A. Mesma pessoa (certa)\n${tab(['Cadastro 1', 'Cadastro 2', 'Evidências', 'Contratos 1', 'Contratos 2'], r.pessoas.A.map(p => [p.a, p.b, p.evidencias.join('; '), p.vinculosA, p.vinculosB]))}\n### B. Provável\n${tab(['Cadastro 1', 'Cadastro 2', 'Evidências', 'Contratos 1', 'Contratos 2'], r.pessoas.B.map(p => [p.a, p.b, p.evidencias.join('; '), p.vinculosA, p.vinculosB]))}\n### C. Só nome parecido\n${tab(['Cadastro 1', 'Cadastro 2', 'Evidências'], r.pessoas.C.map(p => [p.a, p.b, p.evidencias.join('; ')]))}\n` +
  `### Todas as pessoas\n\n${tab(['Nome', 'Login', 'Nível', 'Superior', 'Situação', 'Contratos vinculados'], col.gente.map(p => [p.nome || p.usuario, p.usuario, p.nivel, p.superior ? n(p.superior) : '—', p.ativo ? 'ativo' : 'desativado', todosAtivos.filter(c => c.supervisores.concat(c.equipe, [c.coordenador]).map(K).includes(K(p.usuario))).map(c => c.nome).join('; ') || '—']))}\n` +
  `## Como desfazer\n\nNada foi gravado. Na Etapa 2, antes de qualquer fusão, será feita cópia de segurança completa dos cadastros afetados e mostrado como restaurar.\n`;
}

async function gerar(deps, textoDecisoes = '') {
  const col = await coletar(deps), dec = lerDecisoes(textoDecisoes), r = analisar(col, dec);
  return { md: relatorio(col, r), resumo: { contratos: col.contratos.length, A: r.A.length, B: r.B.length, C: r.C.contratos.length, D: r.D.length, pessoasA: r.pessoas.A.length, pessoasB: r.pessoas.B.length } };
}
module.exports = { gerar, coletar, analisar, relatorio, lerDecisoes, chave, identificadores };
