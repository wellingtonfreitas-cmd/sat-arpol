// Busca do bot no conteúdo do CTA: implantações (Lista de Ativos, Lista Consolidada, pavimentos, cronograma,
// premissas, spare parts), CTA Team (contratos e equipe), chamados, reuniões e cursos.
// Respeita o acesso de quem pergunta. Entende "12º pavimento", "pavimento 12", "12° andar", "décimo segundo".
const implantacao = require('./implantacao');
const auth = require('./auth');
const perfis = require('./perfis');

const sa = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ORDINAL = { primeiro: 1, segundo: 2, terceiro: 3, quarto: 4, quinto: 5, sexto: 6, setimo: 7, oitavo: 8, nono: 9, decimo: 10,
  'decimo primeiro': 11, 'decimo segundo': 12, 'decimo terceiro': 13, 'decimo quarto': 14, 'decimo quinto': 15 };
const PARADAS = new Set('o a os as de da do das dos e em no na nos nas um uma que qual quais tem ha sobre referente ao aos para por com me diga mostra mostre fale lista aba cta pavimento andar pav'.split(' '));

// pavimento citado na pergunta → forma usada na Lista de Ativos ("12º ANDAR", "COBERTURA", "TERREO", "INTERMEDIÁRIO 2")
function pavimentoDe(q) {
  const t = sa(q).replace(/[º°ª]/g, ' ');
  if (/\bcobertura\b/.test(t)) return { chave: 'COBERTURA', rotulo: 'Cobertura' };
  if (/\bterreo\b/.test(t)) return { chave: 'TERREO', rotulo: 'Térreo' };
  let m = t.match(/\bintermediario\s*(\d)\b/); if (m) return { chave: 'INTERMEDIÁRIO ' + m[1], rotulo: 'Intermediário ' + m[1] };
  m = t.match(/\b(\d{1,2})\s*o?\s*(?:pav\w*|andar\w*)\b/) || t.match(/\b(?:pav\w*|andar\w*)\s*(\d{1,2})\b/);
  if (!m) for (const [w, n] of Object.entries(ORDINAL).sort((a, b) => b[0].length - a[0].length)) if (new RegExp(`\\b${w}\\s+(?:pav|andar)`).test(t)) { m = [0, n]; break; }
  if (!m) return null;
  const n = Number(m[1]);
  return { chave: `${n}º ANDAR`, rotulo: `${n}º Pavimento` };
}
const termos = q => sa(q).replace(/[º°ª]/g, ' ').split(/[^a-z0-9\-]+/).filter(w => w.length > 2 && !PARADAS.has(w) && !/^\d{1,2}$/.test(w));
const pontua = (txt, ts) => { const s = sa(txt); return ts.reduce((n, w) => n + (s.includes(w) ? 1 : 0), 0); };
const curto = (t, n = 220) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const pendencias = a => String(a || '').split('\n').filter(l => /pend[eê]ncia remanescente|não atende|reprov/i.test(l)).map(l => l.replace(/^[•\-\s]+/, '').replace(/^Pendência remanescente:\s*/i, '')).slice(0, 3);

async function consultar(pergunta, usuario) {
  const q = String(pergunta || '').slice(0, 400);
  const t = sa(q), pav = pavimentoDe(q), ts = termos(q);
  const querProblemas = /consolidad|pendenc|reprov|problema|nao atende|nao conform|defeito/.test(t);
  const querAtivos = querProblemas || /ativo|equipament|lista de ativo|verifica|fancolete|fan.?coil|chiller|split|vrf|vrv|bomba|quadro|tag/.test(t) || !!pav;
  const saida = { pergunta: q, pavimento: pav ? pav.rotulo : undefined, resultados: [] };

  // ---- implantações (só projetos que a pessoa pode abrir) ----
  let projetos = [];
  try { projetos = (await implantacao.listar()).filter(p => auth.podeProjetoImpl(usuario, p.id)); } catch {}
  for (const pj of projetos.slice(0, 6)) {
    let dados; try { dados = (await implantacao.obter(pj.id))?.dados; } catch {}
    if (!dados) continue;
    if (querAtivos && Array.isArray(dados.at)) {
      let itens = dados.at;
      if (pav) itens = itens.filter(a => sa(a.p) === sa(pav.chave));
      if (querProblemas) itens = itens.filter(a => a.v === 'Reprov.' || a.v === 'Aprov. com Pendência' || pendencias(a.a).length);
      const filtro = ts.filter(w => !/consolidad|pendenc|reprov|problema|lista|ativo|equipament|verifica|atende/.test(w));
      if (filtro.length) { const c = itens.filter(a => pontua(`${a.d} ${a.l} ${a.f} ${a.c}`, filtro) > 0); if (c.length) itens = c; }
      const resumo = {};
      for (const a of itens) { const k = a.v || 'Não verificado'; resumo[k] = (resumo[k] || 0) + 1; }
      const porDisc = {};
      for (const a of itens) porDisc[a.f || '—'] = (porDisc[a.f || '—'] || 0) + 1;
      saida.resultados.push({
        fonte: `${pj.nome} · ${querProblemas ? 'Lista Consolidada (itens não conformes da verificação)' : 'Lista de Ativos'}${pav ? ' · ' + pav.rotulo : ''}`,
        total: itens.length, por_status: resumo, por_disciplina: porDisc,
        itens: itens.slice(0, 25).map(a => ({ equipamento: a.d, local: a.l, pavimento: a.p, disciplina: a.f, empresa: a.c, verificacao: a.v || 'Não verificado',
          pendencias: pendencias(a.a), observacao: curto(String(a.o || '').split('\n').pop(), 160) || undefined })),
        mais: itens.length > 25 ? itens.length - 25 : undefined,
      });
    }
    if (!querAtivos || ts.length) {
      const rows = (dados.rows || []).map(r => ({ r, s: pontua(`${r.id} ${r.n} ${r.f} ${r.r} ${r.e} ${r.ob}`, ts) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 8);
      if (rows.length) saida.resultados.push({ fonte: `${pj.nome} · Cronograma`, itens: rows.map(({ r }) => ({ atividade: `${r.id} ${r.n}`, fase: r.f, status: r.st, responsavel: r.r, inicio: r.ini || undefined, fim: r.fim || undefined, obs: curto(r.ob, 140) || undefined })) });
      const prem = (dados.prem || []).filter(p => pontua(`${p.b} ${p.c} ${p.d}`, ts) > 0).slice(0, 6);
      if (prem.length) saida.resultados.push({ fonte: `${pj.nome} · Premissas`, itens: prem.map(p => curto([p.b, p.c, p.d].filter(Boolean).join(' — '), 240)) });
    }
  }

  // ---- CTA Team: contratos e pessoas ----
  if (ts.length && (auth.podeAbrir(usuario, 'field') || usuario.nivel === 'admin')) {
    try {
      const { contratos = [] } = await perfis.team.ler();
      const cs = contratos.filter(c => pontua(`${c.nome} ${c.cliente} ${c.local} ${c.obs}`, ts) > 0).slice(0, 6);
      if (cs.length) {
        const nomes = Object.fromEntries((await auth.listarPublico()).map(u => [sa(u.usuario), u.nome || u.usuario]));
        saida.resultados.push({ fonte: 'CTA Team · Contratos', itens: cs.map(c => ({ contrato: c.nome, cliente: c.cliente, local: c.local, supervisor: nomes[sa(c.supervisor)] || c.supervisor, tecnicos: c.tecnicos.map(x => nomes[sa(x)] || x) })) });
      }
    } catch {}
  }
  // ---- chamados, reuniões e cursos pela Arpol que a pessoa vê ----
  try {
    const av = await require('./avisos').listar(usuario);
    const quer = /chamad|reuni|curso|ocorr|alerta|urgen/.test(t);
    const hits = av.itens.filter(a => !a.encerrado && (quer || pontua(`${a.titulo} ${a.texto} ${a.local}`, ts) > 0)).slice(0, 8);
    if (hits.length) saida.resultados.push({ fonte: 'Chamados, reuniões e cursos', itens: hits.map(a => ({ tipo: a.tipo, titulo: a.titulo, criticidade: a.criticidadeNome || undefined, quando: a.quando || undefined, local: a.local || undefined, de: a.de?.nome, cientes: `${a.cientes}/${a.total}` })) });
  } catch {}

  if (!saida.resultados.length) return { resultado: `Não encontrei nada no CTA sobre "${q}"${projetos.length ? '' : ' (este usuário não tem projetos de implantação liberados)'}. Diga isso em uma frase e peça mais um detalhe.` };
  return { resultado: saida };
}

module.exports = { consultar, pavimentoDe };
