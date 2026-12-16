// Edição com IA pelo bot, nas partes liberadas pelo CTA Administrador no cadastro de cada pessoa:
//   impl    → projetos de implantação (nome/observação/situação das atividades e premissas)
//   conhec  → base de conhecimento (texto de notas e documentos do CTA HUB)
//   avisos  → reuniões e ações / providências (título, descrição, local)
//   cracha  → dados do crachá (nome e sobrenome, celular)
// Fluxo: alvos (o que a pessoa pode editar) → preparar (a IA propõe; nada é gravado) → salvar (a pessoa confere e grava).
const auth = require('./auth');
const perfis = require('./perfis');
const db = require('./db');
const implantacao = require('./implantacao');
const { editarTexto, iaJson } = require('./editarTexto');

const ROT = { impl: 'Projeto de implantação', conhec: 'Base de conhecimento', avisos: 'Avisos / Ações e Reuniões', cracha: 'Cartão de identificação' };
const ST = ['A Iniciar', 'Em Andamento', 'Aguardando', 'Concluído'];
const lojaAvisos = require('./avisos').loja;
const k = s => String(s || '').toLowerCase();
const exigir = (u, parte) => { if (!auth.podeIA(u, parte)) throw Object.assign(new Error(`A edição com IA de "${ROT[parte] || parte}" não está liberada no seu cadastro. Peça ao CTA Administrador.`), { status: 403 }); };

// ---------- o que a pessoa pode editar ----------
async function alvos(u, parte) {
  exigir(u, parte);
  if (parte === 'impl') {
    if (auth.leituraHub(u)) throw Object.assign(new Error('No CTA HUB o seu acesso é só leitura.'), { status: 403 });
    return (await implantacao.listar()).filter(p => auth.podeProjetoImpl(u, p.id)).map(p => ({ id: p.id, nome: p.nome }));
  }
  if (parte === 'conhec') {
    if (!db.ativo) return [];
    return (await db.selecionar('documentos', 'select=id,titulo,tipo,status&status=eq.pronto&order=titulo.asc&limit=500'))
      .map(d => ({ id: d.id, nome: `${d.titulo} (${d.tipo})` }));
  }
  if (parte === 'avisos') {
    const d = await lojaAvisos.ler();
    return (d.itens || []).filter(a => a.tipo !== 'curso' && (k(a.de.usuario) === k(u.usuario) || u.nivel === 'admin'))
      .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 200)
      .map(a => ({ id: a.id, nome: `${a.tipo === 'reuniao' ? '📅 Reunião' : '🛠️ Ação'} · ${a.titulo}${a.encerrado ? ' (encerrado)' : ''}` }));
  }
  if (parte === 'cracha') {
    const todos = await auth.listarPublico();
    const meus = u.nivel === 'admin' ? todos.filter(x => x.ativo) : todos.filter(x => k(x.usuario) === k(u.usuario));
    return meus.map(x => ({ id: x.usuario, nome: x.nome || x.usuario }));
  }
  throw new Error('Parte desconhecida.');
}

// ---------- texto completo de um documento da base (junta os trechos sem repetir a sobreposição) ----------
async function textoDoc(id) {
  const tr = await db.selecionar('trechos', `select=ordem,texto&documento_id=eq.${db.q(id)}&order=ordem.asc`);
  let out = '';
  for (const t of tr) {
    if (!out) { out = t.texto; continue; }
    let sob = 0;
    for (let n = Math.min(400, t.texto.length, out.length); n >= 20; n--) if (out.endsWith(t.texto.slice(0, n))) { sob = n; break; }
    out += (sob ? '' : '\n') + t.texto.slice(sob);
  }
  return out;
}

// ---------- campos atuais de cada alvo ----------
async function campos(u, parte, id) {
  if (parte === 'impl') {
    if (!auth.podeProjetoImpl(u, id)) throw Object.assign(new Error('Você não tem acesso a este projeto.'), { status: 403 });
    const p = await implantacao.obter(id); if (!p) throw new Error('Projeto não encontrado.');
    const d = p.dados || {}, c = {};
    for (const r of d.rows || []) { c[`row:${r.id}:n`] = r.n || ''; c[`row:${r.id}:ob`] = r.ob || ''; c[`row:${r.id}:st`] = r.st || ''; }
    (d.prem || []).forEach((x, i) => { c[`prem:${i}:b`] = x.b || ''; c[`prem:${i}:d`] = x.d || ''; });
    return { titulo: p.nome, c };
  }
  if (parte === 'conhec') {
    const [doc] = await db.selecionar('documentos', `select=id,titulo&id=eq.${db.q(id)}`); if (!doc) throw new Error('Documento não encontrado.');
    return { titulo: doc.titulo, c: { texto: await textoDoc(id) } };
  }
  if (parte === 'avisos') {
    const a = ((await lojaAvisos.ler()).itens || []).find(x => x.id === id);
    if (!a || (k(a.de.usuario) !== k(u.usuario) && u.nivel !== 'admin')) throw new Error('Só quem criou (ou o CTA Administrador) pode editar este aviso.');
    return { titulo: a.titulo, c: { titulo: a.titulo || '', texto: a.texto || '', local: a.local || '' } };
  }
  if (parte === 'cracha') {
    if (u.nivel !== 'admin' && k(id) !== k(u.usuario)) throw new Error('Você só pode editar o seu próprio cartão de identificação.');
    const x = (await auth.listarPublico()).find(y => k(y.usuario) === k(id)); if (!x) throw new Error('Usuário não encontrado.');
    return { titulo: x.nome || x.usuario, c: { nome: x.nome || '', celular: x.celular || '' } };
  }
  throw new Error('Parte desconhecida.');
}

const ROTULO = chave => {
  const m = /^row:([^:]+):(n|ob|st)$/.exec(chave); if (m) return `${m[1]} · ${{ n: 'atividade', ob: 'observação', st: 'situação' }[m[2]]}`;
  const p = /^prem:(\d+|novo):(b|d)$/.exec(chave); if (p) return `Premissa ${p[1] === 'novo' ? 'nova' : Number(p[1]) + 1} · ${p[2] === 'b' ? 'texto' : 'detalhe'}`;
  return { texto: 'Texto', titulo: 'Título', local: 'Local', nome: 'Nome completo (nome e sobrenome)', celular: 'Celular' }[chave] || chave;
};

const SIS = `Você ajuda a editar informações do sistema CTA da Arpol (climatização), em português do Brasil.
Recebe os CAMPOS atuais (chave → valor) e um PEDIDO. Responda SÓ com JSON: {"resumo":"o que mudou, em 1 frase","campos":{"chave":"novo valor", ...}}
- Devolva apenas os campos que MUDAM, com o valor completo novo. Não invente dados; não mude o que não foi pedido.
- Chaves "row:<id>:st" aceitam só: ${ST.join(', ')}.
- Para criar uma premissa nova use as chaves "prem:novo:b" (texto) e "prem:novo:d" (detalhe).
- "celular" só com números de telefone brasileiros (ex.: 11987654321). "nome" é o nome completo da pessoa.
- Se o pedido não se aplicar, devolva "campos":{} e explique no "resumo".`;

async function preparar(u, { parte, id, pedido }) {
  exigir(u, parte);
  pedido = String(pedido || '').trim(); if (!pedido) throw new Error('Diga o que mudar.');
  const { titulo, c } = await campos(u, parte, String(id || ''));
  let novos, resumo = '';
  if (parte === 'conhec') {
    const r = await editarTexto({ nome: titulo, texto: c.texto, pedido });
    novos = { texto: r.texto }; resumo = 'Texto do documento revisado conforme o pedido.';
  } else {
    const ctx = JSON.stringify(c);
    if (ctx.length > 180000) throw new Error('Este item é grande demais para editar de uma vez.');
    const r = await iaJson(SIS, `ITEM: ${ROT[parte]} · ${titulo}\nPEDIDO: ${pedido}\nCAMPOS: ${ctx}`);
    novos = r.campos && typeof r.campos === 'object' ? r.campos : {}; resumo = String(r.resumo || '').slice(0, 500);
  }
  const lista = [];
  for (const [chave, valor] of Object.entries(novos)) {
    if (!(chave in c) && !/^prem:novo:(b|d)$/.test(chave)) continue;
    let v = String(valor ?? '');
    if (/:st$/.test(chave) && !ST.includes(v)) continue;
    if (v === (c[chave] ?? '')) continue;
    lista.push({ chave, rotulo: ROTULO(chave), antes: c[chave] ?? '', depois: v });
  }
  return { parte, id, titulo, resumo, campos: lista.slice(0, 300) };
}

async function salvar(u, { parte, id, campos: valores }) {
  exigir(u, parte);
  const atual = await campos(u, parte, String(id || ''));   // confere de novo o acesso
  const v = valores && typeof valores === 'object' ? valores : {};
  const quero = Object.entries(v).filter(([ch]) => ch in atual.c || /^prem:novo:(b|d)$/.test(ch)).map(([ch, x]) => [ch, String(x ?? '')]);
  if (!quero.length) throw new Error('Nada para salvar.');
  if (parte === 'impl') {
    await implantacao.editarDados(id, d => {
      const novaPrem = {};
      for (const [ch, x] of quero) {
        let m = /^row:([^:]+):(n|ob|st)$/.exec(ch);
        if (m) { const r = (d.rows || []).find(y => y.id === m[1]); if (r && (m[2] !== 'st' || ST.includes(x))) r[m[2]] = x.slice(0, m[2] === 'n' ? 200 : 2000); continue; }
        m = /^prem:(\d+):(b|d)$/.exec(ch);
        if (m) { const p = (d.prem || [])[Number(m[1])]; if (p) p[m[2]] = x.slice(0, 2000); continue; }
        m = /^prem:novo:(b|d)$/.exec(ch); if (m) novaPrem[m[1]] = x.slice(0, 2000);
      }
      if (novaPrem.b) { d.prem = Array.isArray(d.prem) ? d.prem : []; d.prem.push({ b: novaPrem.b, c: null, d: novaPrem.d || null }); }
    }, u.usuario);
  } else if (parte === 'conhec') {
    const texto = (quero.find(([ch]) => ch === 'texto') || [])[1] || '';
    if (texto.trim().length < 20) throw new Error('O texto ficou curto demais.');
    const [doc] = await db.selecionar('documentos', `select=*&id=eq.${db.q(id)}`);
    const base = require('./baseDados');
    await db.apagar('trechos', `documento_id=eq.${db.q(id)}`);
    await base.gravarTrechos(doc, base.picotar(texto));   // refaz a busca inteligente com o texto novo
  } else if (parte === 'avisos') {
    await lojaAvisos.alterar(d => {
      const a = (d.itens || []).find(x => x.id === id); if (!a) throw new Error('Aviso não encontrado.');
      for (const [ch, x] of quero) a[ch] = x.replace(/\s+/g, ' ').trim().slice(0, ch === 'texto' ? 1500 : ch === 'local' ? 160 : 120);
      a.editadoEm = new Date().toISOString(); a.editadoPor = u.usuario;
    });
  } else if (parte === 'cracha') {
    const nome = (quero.find(([ch]) => ch === 'nome') || [])[1];
    const cel = (quero.find(([ch]) => ch === 'celular') || [])[1];
    if (nome !== undefined) await auth.definirNome(id, nome);
    if (cel !== undefined) {
      const n = auth.mensageiro.normalizarCelular(cel);
      if (cel && !n) throw new Error('Celular inválido. Use DDD + número (ex.: 11 98765-4321).');
      await perfis.mudarPerfil(id, p => { if (n) p.celular = n; else delete p.celular; });
    }
  }
  return { ok: true, salvos: quero.length };
}

const partesLiberadas = u => auth.PARTES_IA.filter(p => auth.podeIA(u, p));

module.exports = { alvos, preparar, salvar, partesLiberadas, ROT };
