// Links de nuvem: Google Drive, OneDrive/SharePoint, Dropbox e links diretos.
// - Links públicos ("qualquer pessoa com o link"): baixados direto, sem configuração.
// - Arquivos/pastas restritos: usam conexões autorizadas (nunca senhas):
//     Google Drive ...... conta de serviço (GOOGLE_SERVICE_ACCOUNT_JSON); compartilhe a pasta com o e-mail dela
//     OneDrive/SharePoint aplicativo da empresa no Microsoft 365 (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET)
//     Dropbox ........... "Conectar Dropbox" no Painel do moderador (DROPBOX_APP_KEY/SECRET + autorização)
const crypto = require('crypto');
const path = require('path');
const db = require('./db');

const LIMITE = 100 * 1024 * 1024;       // 100 MB por arquivo
const MAX_PASTA = 300;                    // arquivos por importação de pasta (incluindo subpastas)
const SUPORTADOS = /\.(pdf|txt|md|mp3|m4a|wav|ogg|opus|aac|flac|mp4|mov|m4v|webm|mkv|avi|3gp)$/i;

// ---------------- identificação do link ----------------
function identificar(link) {
  const u = new URL(String(link).trim());
  const h = u.hostname.toLowerCase();
  if (/youtube\.com|youtu\.be/.test(h)) return { provedor: 'youtube' };
  if (/drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com/.test(h)) {
    const pasta = u.pathname.match(/\/folders\/([\w-]+)/);
    if (pasta) return { provedor: 'google', pasta: true, id: pasta[1] };
    const doc = u.pathname.match(/\/(document|presentation|spreadsheets)\/d\/([\w-]+)/);
    if (doc) return { provedor: 'google', id: doc[2], googleDoc: doc[1] };
    const id = (u.pathname.match(/\/file\/d\/([\w-]+)/) || [])[1] || u.searchParams.get('id');
    if (id) return { provedor: 'google', id };
  }
  if (/sharepoint\.com|onedrive\.live\.com|1drv\.ms/.test(h)) return { provedor: 'microsoft', pasta: /\/:f:\//.test(u.pathname) };
  if (/dropbox\.com|dropboxusercontent\.com/.test(h)) return { provedor: 'dropbox', pasta: /\/(sh|scl\/fo)\//.test(u.pathname) };
  return { provedor: 'direto' };
}

const nomeDoCabecalho = (r, padrao) => {
  const cd = r.headers.get('content-disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  return m ? decodeURIComponent(m[1]) : padrao;
};

async function lerResposta(r, nomePadrao) {
  if (!r.ok) throw new Error(`a nuvem respondeu ${r.status}${r.status === 401 || r.status === 403 || r.status === 404 ? ' (o link é restrito ou não existe)' : ''}`);
  const tipo = r.headers.get('content-type') || '';
  if (/text\/html/i.test(tipo)) throw new Error('o link abriu uma página, não um arquivo. Verifique se ele está como "qualquer pessoa com o link" ou configure a conexão da nuvem.');
  const tam = Number(r.headers.get('content-length') || 0);
  if (tam > LIMITE) throw new Error(`arquivo maior que ${LIMITE / 1024 / 1024} MB.`);
  const buffer = Buffer.from(await r.arrayBuffer());
  if (buffer.length > LIMITE) throw new Error(`arquivo maior que ${LIMITE / 1024 / 1024} MB.`);
  return { buffer, nome: nomeDoCabecalho(r, nomePadrao), tipo };
}

// ---------------- Google Drive ----------------
function contaGoogle() {
  const bruto = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '';
  if (!bruto) return null;
  try { return JSON.parse(bruto.trim().startsWith('{') ? bruto : Buffer.from(bruto, 'base64').toString('utf8')); } catch { return null; }
}
let tokenGoogle = { valor: null, expira: 0 };
async function acessoGoogle() {
  const sa = contaGoogle();
  if (!sa) return null;
  if (tokenGoogle.valor && Date.now() < tokenGoogle.expira) return tokenGoogle.valor;
  const agora = Math.floor(Date.now() / 1000);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const corpo = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 })}`;
  const assinatura = crypto.createSign('RSA-SHA256').update(corpo).sign(sa.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${corpo}.${assinatura}` }),
  });
  if (!r.ok) throw new Error(`conexão Google recusada (${r.status}).`);
  const d = await r.json();
  tokenGoogle = { valor: d.access_token, expira: Date.now() + (d.expires_in - 120) * 1000 };
  return tokenGoogle.valor;
}
const API_G = 'https://www.googleapis.com/drive/v3/files';
const EXPORTAR = { 'application/vnd.google-apps.document': ['application/pdf', '.pdf'], 'application/vnd.google-apps.presentation': ['application/pdf', '.pdf'] };

async function baixarGoogle(id, googleDoc) {
  const tok = await acessoGoogle();
  if (tok) {
    const h = { authorization: `Bearer ${tok}` };
    const meta = await (await fetch(`${API_G}/${id}?fields=name,mimeType,size&supportsAllDrives=true`, { headers: h })).json();
    if (meta.error) throw new Error(`Google Drive: ${meta.error.message} (a pasta/arquivo foi compartilhado com ${contaGoogle().client_email}?)`);
    const exp = EXPORTAR[meta.mimeType];
    const url = exp ? `${API_G}/${id}/export?mimeType=${encodeURIComponent(exp[0])}` : `${API_G}/${id}?alt=media&supportsAllDrives=true`;
    const arq = await lerResposta(await fetch(url, { headers: h }), meta.name);
    arq.nome = exp ? meta.name + exp[1] : meta.name;
    return arq;
  }
  // Sem conexão: só links públicos
  if (googleDoc === 'document' || googleDoc === 'presentation') {
    const arq = await lerResposta(await fetch(`https://docs.google.com/${googleDoc}/d/${id}/export?format=pdf`), 'documento.pdf');
    if (!/\.pdf$/i.test(arq.nome)) arq.nome += '.pdf';
    return arq;
  }
  return lerResposta(await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`), 'arquivo');
}

// Pasta PÚBLICA ("qualquer pessoa com o link"): lê a lista pela página de visualização incorporada do Drive, sem conta de
// serviço. Entra nas subpastas (até 3 níveis) e guarda o caminho no nome ("Daikin / VRV III / manual.pdf").
async function listarGooglePublico(id, prefixo = '', nivel = 0, vistos = new Set()) {
  if (vistos.has(id) || nivel > 3) return [];
  vistos.add(id);
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(id)}`, { headers: { 'accept-language': 'pt-BR' } });
  if (!r.ok) throw new Error(`Google Drive respondeu ${r.status} ao listar a pasta (ela está como "qualquer pessoa com o link"?)`);
  const html = await r.text();
  if (/accounts\.google\.com\/(ServiceLogin|v3\/signin)/.test(html) && !/flip-entry/.test(html))
    throw new Error('a pasta do Google Drive é restrita: compartilhe como "qualquer pessoa com o link" (Leitor) ou configure a conexão Google.');
  const tiraHtml = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  const saida = [];
  for (const bloco of html.split(/<div class="flip-entry"/).slice(1)) {
    const href = (bloco.match(/href="([^"]+)"/) || [])[1] || '';
    const nome = tiraHtml((bloco.match(/class="flip-entry-title">([\s\S]*?)<\/div>/) || [])[1] || '');
    const pasta = href.match(/\/folders\/([\w-]+)/), arq = href.match(/\/file\/d\/([\w-]+)/) || href.match(/[?&]id=([\w-]+)/);
    const gdoc = href.match(/\/(document|presentation)\/d\/([\w-]+)/);
    if (pasta) saida.push(...await listarGooglePublico(pasta[1], prefixo + nome + ' / ', nivel + 1, vistos));
    else if (gdoc) saida.push({ nome: prefixo + nome + '.pdf', link: href.replace(/&amp;/g, '&'), baixar: () => baixarGoogle(gdoc[2], gdoc[1]) });
    else if (arq && SUPORTADOS.test(nome)) { const fid = arq[1]; saida.push({ nome: prefixo + nome, link: `https://drive.google.com/file/d/${fid}/view`, baixar: () => baixarGoogle(fid) }); }
    if (saida.length >= MAX_PASTA) break;
  }
  return saida;
}

async function listarGoogleChave(id, prefixo = '', nivel = 0) {
  if (nivel > 3) return [];
  const q = encodeURIComponent(`'${id}' in parents and trashed=false`);
  const d = await (await fetch(`${API_G}?q=${q}&fields=files(id,name,mimeType)&pageSize=300&key=${encodeURIComponent(process.env.GOOGLE_API_KEY)}`)).json();
  if (d.error) throw new Error(`não consegui listar a pasta do Google Drive (${d.error.message}). Confira se ela está como "qualquer pessoa com o link".`);
  const saida = [];
  for (const f of d.files || []) {
    if (f.mimeType === 'application/vnd.google-apps.folder') saida.push(...await listarGoogleChave(f.id, prefixo + f.name + ' / ', nivel + 1));
    else if (EXPORTAR[f.mimeType]) saida.push({ nome: prefixo + f.name + '.pdf', link: `https://drive.google.com/file/d/${f.id}/view`, baixar: () => baixarGoogle(f.id, f.mimeType.includes('presentation') ? 'presentation' : 'document') });
    else if (SUPORTADOS.test(f.name)) saida.push({ nome: prefixo + f.name, link: `https://drive.google.com/file/d/${f.id}/view`, baixar: () => baixarGoogle(f.id) });
  }
  return saida;
}

async function listarGoogle(id) {
  const tok = await acessoGoogle();
  if (!tok) {   // sem conexão Google: pasta pública
    const lista = await listarGooglePublico(id).catch(e => { if (!process.env.GOOGLE_API_KEY) throw e; return []; });
    if (lista.length || !process.env.GOOGLE_API_KEY) return lista;
    return listarGoogleChave(id);   // 2ª via: API do Drive com a chave do Google (se a API do Drive estiver ativa no projeto)
  }
  const q = encodeURIComponent(`'${id}' in parents and trashed=false`);
  const d = await (await fetch(`${API_G}?q=${q}&fields=files(id,name,mimeType)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    { headers: { authorization: `Bearer ${tok}` } })).json();
  if (d.error) throw new Error(`Google Drive: ${d.error.message}`);
  return d.files.filter(f => EXPORTAR[f.mimeType] || SUPORTADOS.test(f.name))
    .map(f => ({ nome: EXPORTAR[f.mimeType] ? f.name + '.pdf' : f.name, link: `https://drive.google.com/file/d/${f.id}/view`, baixar: () => baixarGoogle(f.id) }));
}

// ---------------- OneDrive / SharePoint ----------------
const msConfigurado = () => !!(process.env.MS_TENANT_ID && process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);
let tokenMs = { valor: null, expira: 0 };
async function acessoMicrosoft() {
  if (!msConfigurado()) return null;
  if (tokenMs.valor && Date.now() < tokenMs.expira) return tokenMs.valor;
  const r = await fetch(`https://login.microsoftonline.com/${process.env.MS_TENANT_ID}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, client_secret: process.env.MS_CLIENT_SECRET,
      scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  if (!r.ok) throw new Error(`conexão Microsoft recusada (${r.status}). Confira o aplicativo no Microsoft 365.`);
  const d = await r.json();
  tokenMs = { valor: d.access_token, expira: Date.now() + (d.expires_in - 120) * 1000 };
  return tokenMs.valor;
}
const codigoCompartilhamento = link => 'u!' + Buffer.from(link).toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');

async function itemMicrosoft(link) {
  const tok = await acessoMicrosoft();
  if (!tok) return null;
  const h = { authorization: `Bearer ${tok}` };
  const r = await fetch(`https://graph.microsoft.com/v1.0/shares/${codigoCompartilhamento(link)}/driveItem`, { headers: h });
  if (!r.ok) throw new Error(`OneDrive/SharePoint respondeu ${r.status} (o aplicativo tem permissão para esse site/pasta?)`);
  return { item: await r.json(), h };
}

async function baixarMicrosoft(link) {
  const ms = await itemMicrosoft(link);
  if (ms) {
    const { item, h } = ms;
    return lerResposta(await fetch(`https://graph.microsoft.com/v1.0/drives/${item.parentReference.driveId}/items/${item.id}/content`, { headers: h }), item.name);
  }
  const u = new URL(link);
  if (/sharepoint\.com/i.test(u.hostname)) { u.searchParams.set('download', '1'); return lerResposta(await fetch(u), 'arquivo'); }
  return lerResposta(await fetch(`https://api.onedrive.com/v1.0/shares/${codigoCompartilhamento(link)}/root/content`), 'arquivo');
}

async function listarMicrosoft(link) {
  const ms = await itemMicrosoft(link);
  if (!ms) {
    // OneDrive pessoal permite listar pasta pública sem conexão
    const r = await fetch(`https://api.onedrive.com/v1.0/shares/${codigoCompartilhamento(link)}/root/children`);
    if (!r.ok) throw new Error('para importar pastas do OneDrive/SharePoint da empresa, configure a conexão Microsoft (veja o guia no painel).');
    const d = await r.json();
    return (d.value || []).filter(f => f.file && SUPORTADOS.test(f.name))
      .map(f => ({ nome: f.name, link: f.webUrl, baixar: async () => lerResposta(await fetch(f['@content.downloadUrl']), f.name) }));
  }
  const { item, h } = ms;
  const d = await (await fetch(`https://graph.microsoft.com/v1.0/drives/${item.parentReference.driveId}/items/${item.id}/children?$top=200`, { headers: h })).json();
  return (d.value || []).filter(f => f.file && SUPORTADOS.test(f.name)).map(f => ({
    nome: f.name, link: f.webUrl,
    baixar: async () => lerResposta(await fetch(`https://graph.microsoft.com/v1.0/drives/${f.parentReference.driveId}/items/${f.id}/content`, { headers: h }), f.name),
  }));
}

// ---------------- Dropbox ----------------
const dbxConfigurado = () => !!(process.env.DROPBOX_APP_KEY && process.env.DROPBOX_APP_SECRET);
let tokenDbx = { valor: null, expira: 0 };
async function refreshDropbox() {
  if (process.env.DROPBOX_REFRESH_TOKEN) return process.env.DROPBOX_REFRESH_TOKEN;
  if (!db.ativo) return null;
  try { const [c] = await db.selecionar('conexoes', 'select=dados&provedor=eq.dropbox'); return c?.dados?.refresh_token || null; } catch { return null; }
}
async function acessoDropbox() {
  if (!dbxConfigurado()) return null;
  if (tokenDbx.valor && Date.now() < tokenDbx.expira) return tokenDbx.valor;
  const refresh = await refreshDropbox();
  if (!refresh) return null;
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: process.env.DROPBOX_APP_KEY, client_secret: process.env.DROPBOX_APP_SECRET }),
  });
  if (!r.ok) throw new Error('a conexão com o Dropbox expirou. Conecte de novo no Painel do moderador.');
  const d = await r.json();
  tokenDbx = { valor: d.access_token, expira: Date.now() + (d.expires_in - 120) * 1000 };
  return tokenDbx.valor;
}

async function baixarDropbox(link, caminho) {
  const tok = await acessoDropbox();
  if (tok) {
    const r = await fetch('https://content.dropboxapi.com/2/sharing/get_shared_link_file', {
      method: 'POST', headers: { authorization: `Bearer ${tok}`, 'Dropbox-API-Arg': JSON.stringify(caminho ? { url: link, path: caminho } : { url: link }) },
    });
    const arq = await lerResposta(r, path.basename(caminho || 'arquivo'));
    try { arq.nome = JSON.parse(r.headers.get('dropbox-api-result') || '{}').name || arq.nome; } catch {}
    return arq;
  }
  const u = new URL(link); u.searchParams.delete('dl'); u.searchParams.set('raw', '1');
  return lerResposta(await fetch(u), 'arquivo');
}

async function listarDropbox(link) {
  const tok = await acessoDropbox();
  if (!tok) throw new Error('para importar pastas do Dropbox, use "Conectar Dropbox" no Painel do moderador.');
  const r = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
    method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
    body: JSON.stringify({ path: '', shared_link: { url: link } }),
  });
  if (!r.ok) throw new Error(`Dropbox respondeu ${r.status}.`);
  const d = await r.json();
  return d.entries.filter(e => e['.tag'] === 'file' && SUPORTADOS.test(e.name))
    .map(e => ({ nome: e.name, link, baixar: () => baixarDropbox(link, '/' + e.name) }));
}

// ---------------- interface usada pelo servidor ----------------
async function baixar(link) {
  const i = identificar(link);
  if (i.provedor === 'google') return baixarGoogle(i.id, i.googleDoc);
  if (i.provedor === 'microsoft') return baixarMicrosoft(link);
  if (i.provedor === 'dropbox') return baixarDropbox(link);
  return lerResposta(await fetch(link, { redirect: 'follow' }), decodeURIComponent(path.basename(new URL(link).pathname)) || 'arquivo');
}

async function listarPasta(link) {
  const i = identificar(link);
  let lista;
  if (i.provedor === 'google') lista = await listarGoogle(i.id);
  else if (i.provedor === 'microsoft') lista = await listarMicrosoft(link);
  else if (i.provedor === 'dropbox') lista = await listarDropbox(link);
  else throw new Error('importação de pasta disponível para Google Drive, OneDrive/SharePoint e Dropbox.');
  return lista.slice(0, MAX_PASTA);
}

function status() {
  const g = contaGoogle();
  return {
    google: { configurado: !!g, email: g?.client_email || null },
    microsoft: { configurado: msConfigurado() },
    dropbox: { configurado: dbxConfigurado() },
  };
}

// ---------------- conexão Dropbox (autorização OAuth) ----------------
function urlConectarDropbox(baseUrl, estado) {
  const p = new URLSearchParams({ client_id: process.env.DROPBOX_APP_KEY, response_type: 'code', token_access_type: 'offline',
    redirect_uri: `${baseUrl}/conectar/dropbox/retorno`, state: estado });
  return `https://www.dropbox.com/oauth2/authorize?${p}`;
}
async function concluirDropbox(baseUrl, codigo, usuario) {
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: codigo, grant_type: 'authorization_code', client_id: process.env.DROPBOX_APP_KEY,
      client_secret: process.env.DROPBOX_APP_SECRET, redirect_uri: `${baseUrl}/conectar/dropbox/retorno` }),
  });
  if (!r.ok) throw new Error(`Dropbox recusou a autorização (${r.status}).`);
  const d = await r.json();
  if (!d.refresh_token) throw new Error('o Dropbox não enviou a autorização permanente.');
  await db.inserir('conexoes', [{ provedor: 'dropbox', dados: { refresh_token: d.refresh_token, conta: d.account_id }, atualizado_por: usuario }], { upsert: true, retornar: false });
  tokenDbx = { valor: null, expira: 0 };
}
async function dropboxConectado() { return !!(dbxConfigurado() && await refreshDropbox()); }

module.exports = { identificar, baixar, listarPasta, status, urlConectarDropbox, concluirDropbox, dropboxConectado, SUPORTADOS };
