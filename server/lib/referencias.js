// Referências cruzadas para o bot: dado um equipamento (modelo, série, tipo) ou um problema, acha em quais contratos e projetos
// do CTA ele aparece e onde já houve ocorrência parecida. Só devolve o que a pessoa pode ver (mesmas regras da consulta ao CTA).
const implantacao = require('./implantacao');
const auth = require('./auth');
const pmoc = require('./pmoc');
const cta = require('./consultaCta');
const { sa, curto, pendencias } = cta;

const ROTINA = /consolidad|pendenc|reprov|problema|lista|ativo|equipament|verifica|atende|contrato|projeto|implanta|onde|qual|quais|quantos|quantas|temos|tenho|tem|ja|passou|mesmo|mesma|parecid|igual|outro|outros|manuten|falha|defeito|erro|nao|esta|estao|fazer|resolver|resolveu|causa/;
const MAX_FONTES = 8;

async function buscar(pergunta, usuario) {
  if (!usuario || usuario.nivel === 'cliente') return null;
  const q = String(pergunta || '').slice(0, 400);
  const ts = cta.termos(q).filter(w => !/^(consolidad|pendenc)/.test(w));
  const codigos = ts.filter(w => /\d/.test(w) && /[a-z]/.test(w) && w.length >= 5);   // ARNU28GBGA2, 38KCQ036, série…
  const gerais = ts.filter(w => !ROTINA.test(w) && w.length >= 3);
  if (!codigos.length && gerais.length < 2) return null;                              // pergunta vaga demais: não polui a resposta
  const casa = txt => { const t = sa(txt); return codigos.length ? codigos.some(c => t.includes(c)) : gerais.filter(w => t.includes(w)).length >= Math.min(2, gerais.length); };
  const fontes = [];

  // ---- projetos (implantação): Lista de Ativos com o equipamento e anotações/pendências parecidas ----
  try {
    const projetos = (await implantacao.listar()).filter(p => auth.podeProjetoImpl(usuario, p.id)).slice(0, 30);
    for (const pj of projetos) {
      const dados = (await implantacao.obter(pj.id))?.dados; if (!dados || !Array.isArray(dados.at)) continue;
      const hits = dados.at.filter(a => casa(`${a.t} ${a.d} ${a.te} ${a.s} ${a.o} ${a.a}`));
      if (!hits.length) continue;
      const comProblema = hits.filter(a => a.v === 'Reprov.' || a.v === 'Aprov. com Pendência' || pendencias(a.a).length);
      fontes.push({ tipo: 'projeto', projeto: pj.nome, equipamentos_encontrados: hits.length, com_pendencia_ou_problema: comProblema.length,
        exemplos: hits.slice(0, 3).map(a => ({ tag: a.t, equipamento: curto(a.d, 90), pavimento: a.p, local: a.l, verificacao: a.v || 'Não verificado' })),
        problemas_registrados: comProblema.slice(0, 3).map(a => ({ tag: a.t, anotacao: curto([...pendencias(a.a), String(a.o || '').split('\n').pop()].filter(Boolean).join(' · '), 200) })) });
    }
  } catch (e) { console.warn('[CTA] referências (projetos):', e.message); }

  // ---- contratos com ativos cadastrados (planilha de ativos do HUB) ----
  try {
    const { contratos = [] } = await pmoc.contratosHub(usuario);
    for (const c of contratos) {
      const hits = (c.ativos || []).filter(a => casa(`${a.tag} ${a.tipo} ${a.marca} ${a.modelo} ${a.serie} ${a.capacidade} ${a.refrigerante}`));
      if (!hits.length) continue;
      fontes.push({ tipo: 'contrato', contrato: c.nome, supervisor: c.supervisorNome || undefined, equipamentos_encontrados: hits.length,
        exemplos: hits.slice(0, 3).map(a => ({ tag: a.tag, tipo: a.tipo, marca: a.marca, modelo: a.modelo, capacidade: a.capacidade, local: a.local, unidade: a.unidade })) });
    }
  } catch (e) { console.warn('[CTA] referências (contratos):', e.message); }

  // ---- ações / providências, reuniões e anotações que já falaram disso ----
  try {
    const av = await require('./avisos').listar(usuario);
    const hits = av.itens.filter(a => casa(`${a.titulo} ${a.texto} ${a.local}`)).slice(0, 4);
    if (hits.length) fontes.push({ tipo: 'ações / providências', itens: hits.map(a => ({ titulo: curto(a.titulo, 100), texto: curto(a.texto, 220), local: a.local || undefined, encerrada: !!a.encerrado })) });
  } catch (e) { console.warn('[CTA] referências (ações):', e.message); }

  if (!fontes.length) return null;
  fontes.sort((a, b) => (b.com_pendencia_ou_problema || 0) - (a.com_pendencia_ou_problema || 0) || (b.equipamentos_encontrados || 0) - (a.equipamentos_encontrados || 0));
  return { fonte: 'Referências internas: contratos e projetos do CTA com este equipamento ou com problema parecido', buscou: [...codigos, ...gerais].slice(0, 8), itens: fontes.slice(0, MAX_FONTES) };
}

module.exports = { buscar };
