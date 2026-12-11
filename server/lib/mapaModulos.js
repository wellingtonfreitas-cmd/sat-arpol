// Mapa dos módulos do CTA → arquivos do código (e o trecho de cada arquivo que pertence ao módulo).
// Usado pela edição por IA: "altera o módulo Team para…" → o sistema sabe quais arquivos abrir e modificar.
// Os trechos são achados pelo título de seção do código ("// ---------- CTA TEAM ----------"), do título até a próxima seção,
// então continuam certos mesmo quando o arquivo cresce.
const vm = require('vm');
const crypto = require('crypto');

const APP = 'web/app.js', CSS = 'web/style.css', HTML = 'web/index.html';

// arquivos: { caminho, secoes?: [títulos] }  (sem "secoes" = arquivo inteiro)
const MAPA = {
  cyberbot: { nome: 'CTA Cyber Bot (conversa por texto e voz)', sinonimos: ['cyber bot', 'cyberbot', 'bot', 'chat', 'conversa', 'assistente', 'voz', 'tempo real'],
    arquivos: [{ caminho: APP, secoes: ['mensagens ----------', 'avaliação das respostas', 'voz: falar', 'voz: ouvir', 'conversa em tempo real', 'vídeos ----------'] },
      { caminho: 'server/lib/ia.js' }, { caminho: 'server/lib/tempoReal.js' }, { caminho: 'server/lib/voz.js' },
      { caminho: CSS, secoes: ['Conversa em tempo real', 'Escolha de voz'] }] },
  edicao_arquivos: { nome: 'Editar arquivo com IA (esta função)', sinonimos: ['editar arquivo', 'edicao de arquivo', 'editor de arquivo'],
    arquivos: [{ caminho: APP, secoes: ['📝 Editar arquivo de texto com a IA'] }, { caminho: 'server/lib/editarTexto.js' }, { caminho: 'server/lib/mapaModulos.js' }, { caminho: CSS, secoes: ['Editar arquivo de texto com IA'] }] },
  hub: { nome: 'Tela principal / CTA HUB (cartões dos módulos e Favoritos)', sinonimos: ['tela principal', 'tela inicial', 'inicio', 'favoritos', 'cartoes', 'modulos', 'menu principal'],
    arquivos: [{ caminho: APP, secoes: ['CTA HUB: tela inicial', 'Favoritos (faixa', 'layout dos cartões', 'tela principal: mostrar todos'] },
      { caminho: CSS, secoes: ['CTA HUB ----------', 'V.127: tela principal'] }] },
  implantacao: { nome: 'CTA HUB · Painel e projetos de Implantação', sinonimos: ['cta hub', 'hub', 'painel do hub', 'implantacao', 'projetos de implantacao', 'visao geral', 'lista de ativos', 'cronograma'],
    arquivos: [{ caminho: APP, secoes: ['Painel do CTA HUB (logo)'] }, { caminho: 'server/lib/implantacao.js' },
      { caminho: 'server/modulos/implantacao/ajustes.js' }, { caminho: 'server/modulos/implantacao/colaboracao.js' }, { caminho: 'server/modulos/implantacao/empreendimento.js' },
      { caminho: CSS, secoes: ['Painel do CTA HUB ----------'] }] },
  novas_informacoes: { nome: 'Novas informações / criar projeto a partir de arquivos (WhatsApp e planilhas)', sinonimos: ['novas informacoes', 'whatsapp', 'importar arquivos', 'extracao', 'revisao'],
    arquivos: [{ caminho: APP, secoes: ['revisão do que foi extraído', 'salvar a análise'] }, { caminho: 'server/lib/analiseConversas.js' }, { caminho: 'server/lib/importarArquivos.js' }, { caminho: 'server/lib/whatsapp.js' },
      { caminho: CSS, secoes: ['Novas informações: revisão'] }] },
  team: { nome: 'CTA Team (Dashboard, Estrutura Operacional, Reuniões, Ações / Providências)', sinonimos: ['team', 'cta team', 'reunioes', 'chamados', 'acoes', 'providencias', 'estrutura operacional', 'contratos', 'equipe'],
    arquivos: [{ caminho: APP, secoes: ['CTA TEAM ----------', 'CTA TEAM · Reuniões e Chamados', 'Relatório de chamados', 'CTA TEAM · Dashboard'] }, { caminho: 'server/lib/team.js' }, { caminho: 'server/lib/avisos.js' },
      { caminho: CSS, secoes: ['CTA Team: Dashboard', 'V.128: CTA Team'] }] },
  crachas: { nome: 'CTA Team · Crachás', sinonimos: ['cracha', 'crachas', 'cracha avulso', 'identificacao'],
    arquivos: [{ caminho: APP, secoes: ['🪪 Crachás (CTA Team)'] }, { caminho: 'server/lib/fotos.js' }, { caminho: CSS, secoes: ['CTA Team · Crachás'] }] },
  supply: { nome: 'CTA Supply (ferramentas)', sinonimos: ['supply', 'ferramentas', 'ferramenta', 'estoque'],
    arquivos: [{ caminho: APP, secoes: ['CTA SUPPLY'] }, { caminho: 'server/lib/supply.js' }, { caminho: CSS, secoes: ['CTA SUPPLY'] }] },
  feedback: { nome: 'CTA Feedback', sinonimos: ['feedback', 'sugestoes', 'opinioes'],
    arquivos: [{ caminho: APP, secoes: ['CTA FEEDBACK'] }, { caminho: 'server/lib/feedback.js' }] },
  activemind: { nome: 'Active Mind (cursos, game, ranking)', sinonimos: ['active mind', 'activemind', 'cursos', 'game', 'ranking'],
    arquivos: [{ caminho: APP, secoes: ['ACTIVE MIND'] }, { caminho: 'server/lib/activemind.js' }, { caminho: CSS, secoes: ['V.129: Active Mind'] }] },
  cadastros: { nome: 'Painel do CTA Administrador / Cadastros de usuários', sinonimos: ['cadastros', 'cadastro', 'usuarios', 'usuario', 'administrador', 'moderador', 'novo usuario', 'acessos'],
    arquivos: [{ caminho: APP, secoes: ['painel do moderador', 'Fotos dos usuários', 'QR Code de acesso'] }, { caminho: 'server/lib/auth.js' }, { caminho: 'server/lib/perfis.js' },
      { caminho: CSS, secoes: ['Painel do CTA Administrador', 'Novo usuário (formulário'] }] },
  avisos: { nome: 'Central de avisos e alertas', sinonimos: ['avisos', 'central de avisos', 'alertas', 'notificacoes'],
    arquivos: [{ caminho: APP, secoes: ['Central de avisos', 'Alerta sonoro'] }, { caminho: 'server/lib/avisos.js' }] },
  configuracoes: { nome: 'Configurações (senha, nome, voz, atualizações, download dos apps)', sinonimos: ['configuracoes', 'configuracao', 'ajustes', 'senha', 'atualizacoes'],
    arquivos: [{ caminho: APP, secoes: ['senha: obrigatória', 'nome: o moderador', 'atualizações ----------', 'voz masculina', 'Configurações: baixar', 'janelas (Painel'] },
      { caminho: CSS, secoes: ['Configurações: cabeçalho'] }] },
  login: { nome: 'Tela de login', sinonimos: ['login', 'entrar', 'acesso', 'tela de entrada'],
    arquivos: [{ caminho: APP, secoes: ['sessão (login)'] }, { caminho: CSS, secoes: ['Login com a arte oficial'] }] },
  transcricoes: { nome: 'Bloco de notas por voz e transcrições', sinonimos: ['transcricoes', 'bloco de notas', 'registro por voz', 'ditado'],
    arquivos: [{ caminho: APP, secoes: ['bloco de notas por voz', 'transcrições salvas'] }] },
  consulta: { nome: 'Respostas do bot sobre o conteúdo do CTA (hierarquia, projetos)', sinonimos: ['hierarquia', 'consulta', 'organograma'],
    arquivos: [{ caminho: 'server/lib/consultaCta.js' }] },
  screen: { nome: 'CTA Screen (apresentações)', sinonimos: ['screen', 'cta screen', 'apresentacao', 'slides'],
    arquivos: [{ caminho: 'server/modulos/screen/formato-papel.js' }, { caminho: 'server/modulos/screen/pptx-importar.js' }, { caminho: 'server/modulos/screen/mes-ano.js' }] },
};

const semAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// "altera o módulo do team" → 'team'; devolve também as alternativas mais próximas
function resolverModulo(texto) {
  const t = ' ' + semAc(texto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  if (MAPA[String(texto || '').trim()]) return { chave: String(texto).trim(), alternativas: [] };
  const pontos = Object.entries(MAPA).map(([k, m]) => {
    let p = 0;
    for (const s of [k.replace(/_/g, ' '), semAc(m.nome), ...m.sinonimos.map(semAc)]) if (t.includes(' ' + s + ' ')) p = Math.max(p, s.length);
    return [k, p];
  }).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  return { chave: pontos.length ? pontos[0][0] : null, alternativas: pontos.slice(1, 4).map(x => x[0]) };
}

// ---------- seções dentro de um arquivo ----------
const RX_TITULO = /^\s*(\/\/ -{8,}|\/\/ ={8,}|\/\* -{8,}|\/\* ={5,})/;
function secao(conteudo, titulo) {
  const linhas = conteudo.split('\n');
  const i = linhas.findIndex(l => RX_TITULO.test(l) && l.includes(titulo));
  if (i < 0) return null;
  let j = i + 1;
  while (j < linhas.length && !RX_TITULO.test(linhas[j])) j++;
  // bloco "// ====" de duas linhas: inclui o título que vem logo abaixo
  const inicio = linhas.slice(0, i).join('\n').length + (i ? 1 : 0);
  const texto = linhas.slice(i, j).join('\n');
  return { inicio, fim: inicio + texto.length, texto, linhas: [i + 1, j] };
}

// ---------- GitHub (lê e grava os arquivos do repositório) ----------
const REPO = () => process.env.GITHUB_REPO || 'wellingtonfreitas-cmd/sat-arpol';
const RAMO = () => process.env.GITHUB_RAMO || 'main';
async function gh(caminho, opc = {}) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('falta o GITHUB_TOKEN no servidor (Render → Environment) para ler e gravar o código.');
  const r = await fetch(`${process.env.GITHUB_API || 'https://api.github.com'}/repos/${REPO()}${caminho}`, { ...opc, headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'cta-arpol' } });
  const corpo = await r.text();
  if (!r.ok) {
    if (r.status === 403 || r.status === 404) throw new Error(`o GitHub recusou (${r.status}). O GITHUB_TOKEN precisa da permissão "Contents: Read and write" no repositório ${REPO()}.`);
    throw new Error(`GitHub ${r.status}: ${corpo.slice(0, 200)}`);
  }
  return corpo ? JSON.parse(corpo) : {};
}
async function lerArquivo(caminho) {
  const j = await gh(`/contents/${caminho.split('/').map(encodeURIComponent).join('/')}?ref=${RAMO()}`);
  let conteudo;
  if (j.content) conteudo = Buffer.from(j.content, 'base64').toString('utf8');
  else { const b = await gh(`/git/blobs/${j.sha}`); conteudo = Buffer.from(b.content, 'base64').toString('utf8'); } // arquivos > 1 MB
  return { caminho, sha: j.sha, conteudo };
}
// grava vários arquivos num único commit (um só deploy)
async function gravarCommit(arquivos, mensagem) {
  const ref = await gh(`/git/ref/heads/${RAMO()}`);
  const base = await gh(`/git/commits/${ref.object.sha}`);
  const tree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha,
    tree: arquivos.map(a => ({ path: a.caminho, mode: '100644', type: 'blob', content: a.conteudo })) }) });
  const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: mensagem, tree: tree.sha, parents: [ref.object.sha] }) });
  await gh(`/git/refs/heads/${RAMO()}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  return commit.sha;
}

// ---------- edição de um módulo pela IA ----------
const LIMITE_CONTEXTO = 160000;
const PENDENTES = new Map(); // id → { ... } (prévia aguardando confirmação, 30 min)
const SIS = `Você é o programador do sistema CTA da Arpol (JavaScript: servidor Node.js, web em HTML/CSS/JS puro, apps Electron e Capacitor).
Recebe trechos dos arquivos de UM módulo e um pedido de alteração. Responda SÓ com JSON:
{"resumo":"o que muda, em 1-3 frases simples para um usuário leigo","alteracoes":[{"arquivo":"caminho","buscar":"trecho EXATO copiado do arquivo","substituir":"novo trecho"}],"anexar":[{"arquivo":"web/style.css","texto":"CSS novo para o fim do arquivo"}]}
Regras:
- "buscar" deve ser copiado EXATAMENTE (espaços e quebras de linha) de um dos trechos e aparecer UMA única vez no arquivo; use 3 a 15 linhas para ficar único.
- Faça a menor alteração que resolve o pedido; mantenha o estilo do código (português, sem frameworks, sem bibliotecas novas).
- Nunca exponha chaves/senhas, nunca remova verificações de permissão ou segurança, nunca apague dados.
- Textos de tela em português do Brasil. CSS novo: prefira "anexar" no fim de web/style.css.
- Se o pedido não puder ser feito com segurança nesses arquivos, devolva "alteracoes":[] e explique no "resumo".`;

function checarSintaxe(caminho, conteudo) {
  if (!/\.js$/.test(caminho)) return null;
  try { new vm.Script(caminho.startsWith('server/') ? `(function(exports,require,module,__filename,__dirname){${conteudo}\n})` : conteudo, { filename: caminho }); return null; }
  catch (e) { return `${caminho}: ${e.message}`; }
}

async function prepararEdicao({ modulo, pedido }, usuario, ia) {
  const { chave } = resolverModulo(modulo);
  if (!chave) throw new Error(`Não reconheci o módulo "${modulo}". Módulos: ${Object.values(MAPA).map(m => m.nome).join(' · ')}`);
  pedido = String(pedido || '').trim(); if (!pedido) throw new Error('Diga o que mudar no módulo.');
  const m = MAPA[chave];
  const caminhos = [...new Set(m.arquivos.map(a => a.caminho))];
  const lidos = Object.fromEntries(await Promise.all(caminhos.map(async c => [c, await lerArquivo(c)])));
  // contexto: só os trechos do módulo (arquivos inteiros quando não há seções)
  let ctx = '';
  for (const a of m.arquivos) {
    const f = lidos[a.caminho];
    const partes = a.secoes ? a.secoes.map(s => secao(f.conteudo, s)).filter(Boolean).map(s => `--- ${a.caminho} (linhas ${s.linhas[0]}-${s.linhas[1]}) ---\n${s.texto}`) : [`--- ${a.caminho} (arquivo inteiro) ---\n${f.conteudo}`];
    for (const p of partes) if (ctx.length + p.length < LIMITE_CONTEXTO) ctx += p + '\n\n';
  }
  const r = await ia(SIS, `MÓDULO: ${m.nome}\nPEDIDO: ${pedido}\n\n${ctx}`);
  const novos = Object.fromEntries(caminhos.map(c => [c, lidos[c].conteudo]));
  const problemas = [], previa = [];
  for (const alt of Array.isArray(r.alteracoes) ? r.alteracoes : []) {
    const c = String(alt.arquivo || ''), b = String(alt.buscar || ''), s = String(alt.substituir ?? '');
    if (!(c in novos)) { problemas.push(`Arquivo fora do módulo: ${c}`); continue; }
    const n = b ? novos[c].split(b).length - 1 : 0;
    if (n !== 1) { problemas.push(`${c}: trecho a trocar ${n ? 'aparece ' + n + ' vezes' : 'não encontrado'}`); continue; }
    novos[c] = novos[c].replace(b, () => s);
    previa.push({ arquivo: c, antes: b, depois: s });
  }
  for (const an of Array.isArray(r.anexar) ? r.anexar : []) {
    const c = String(an.arquivo || ''); if (!(c in novos) || !an.texto) continue;
    novos[c] = novos[c].replace(/\s*$/, '\n') + '\n' + String(an.texto).trim() + '\n';
    previa.push({ arquivo: c, antes: '', depois: String(an.texto).trim() });
  }
  for (const c of caminhos) { const e = novos[c] !== lidos[c].conteudo && checarSintaxe(c, novos[c]); if (e) problemas.push('Erro de sintaxe: ' + e); }
  const mudou = caminhos.filter(c => novos[c] !== lidos[c].conteudo);
  const id = crypto.randomBytes(8).toString('hex');
  if (mudou.length && !problemas.some(p => p.startsWith('Erro de sintaxe'))) PENDENTES.set(id, { em: Date.now(), usuario, modulo: chave, pedido, arquivos: mudou.map(c => ({ caminho: c, sha: lidos[c].sha, antes: lidos[c].conteudo, depois: novos[c] })) });
  for (const [k, v] of PENDENTES) if (Date.now() - v.em > 30 * 60000) PENDENTES.delete(k);
  return { id: PENDENTES.has(id) ? id : null, modulo: chave, nomeModulo: m.nome, arquivos: m.arquivos.map(a => a.caminho + (a.secoes ? ` (${a.secoes.length} seção/ões)` : '')),
    resumo: String(r.resumo || '').slice(0, 1000), previa, problemas, alterados: mudou };
}

// próxima versão + números de versão nos arquivos (o navegador busca os arquivos novos)
async function arquivosDeVersao(notas) {
  const [v, idx, pkg] = await Promise.all(['web/versao.js', HTML, 'desktop/package.json'].map(lerArquivo));
  const atual = (v.conteudo.match(/'([\d.]+)'/) || [, '0'])[1], nova = String(Math.floor(Number(atual.split('.')[0])) + 1);
  const p = JSON.parse(pkg.conteudo); p.version = `${nova}.0.0`;
  return { nova, arquivos: [
    { caminho: 'web/versao.js', conteudo: v.conteudo.replace(/'[\d.]+'/, `'${nova}'`) },
    { caminho: HTML, conteudo: idx.conteudo.replace(/\?v=[\d.]+/g, `?v=${nova}`) },
    { caminho: 'desktop/package.json', conteudo: JSON.stringify(p, null, 2) + '\n' },
    { caminho: 'NOVIDADES.txt', conteudo: `CTA V.${nova}\n\n${notas}\n` }] };
}

async function aplicarEdicao(id, usuario) {
  const p = PENDENTES.get(id);
  if (!p) throw new Error('Esta prévia expirou. Peça a alteração de novo.');
  // confere se ninguém mexeu nesses arquivos depois da prévia
  for (const a of p.arquivos) { const atual = await lerArquivo(a.caminho); if (atual.sha !== a.sha) throw new Error(`${a.caminho} mudou depois da prévia. Peça a alteração de novo.`); }
  const ver = await arquivosDeVersao(`Alteração pelo bot no módulo ${MAPA[p.modulo].nome}: ${p.pedido}`.slice(0, 300));
  const lista = [...p.arquivos.map(a => ({ caminho: a.caminho, conteudo: a.depois })), ...ver.arquivos.filter(v => !p.arquivos.some(a => a.caminho === v.caminho))];
  const sha = await gravarCommit(lista, `V.${ver.nova}: ${p.pedido.slice(0, 120)} (bot, ${usuario})\n\nMódulo: ${MAPA[p.modulo].nome}`);
  PENDENTES.delete(id);
  PENDENTES.set('desfazer:' + sha, { em: Date.now(), usuario, modulo: p.modulo, pedido: p.pedido, arquivos: p.arquivos });
  return { ok: true, commit: sha, versao: ver.nova };
}

async function desfazerEdicao(commit, usuario) {
  const p = PENDENTES.get('desfazer:' + commit);
  if (!p) throw new Error('Não há o que desfazer (a janela de 30 minutos passou ou o servidor reiniciou).');
  for (const a of p.arquivos) { const atual = await lerArquivo(a.caminho); if (atual.conteudo !== a.depois) throw new Error(`${a.caminho} já foi alterado de novo; desfazer agora apagaria outra mudança.`); }
  const ver = await arquivosDeVersao(`Desfeita a alteração do bot: ${p.pedido}`.slice(0, 300));
  const sha = await gravarCommit([...p.arquivos.map(a => ({ caminho: a.caminho, conteudo: a.antes })), ...ver.arquivos.filter(v => !p.arquivos.some(a => a.caminho === v.caminho))],
    `V.${ver.nova}: desfaz "${p.pedido.slice(0, 100)}" (bot, ${usuario})`);
  PENDENTES.delete('desfazer:' + commit);
  return { ok: true, commit: sha, versao: ver.nova };
}

const listar = () => Object.entries(MAPA).map(([chave, m]) => ({ chave, nome: m.nome, arquivos: m.arquivos.map(a => a.caminho + (a.secoes ? ' › ' + a.secoes.join(' · ') : '')) }));

module.exports = { MAPA, resolverModulo, secao, listar, prepararEdicao, aplicarEdicao, desfazerEdicao };
