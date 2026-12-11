// S.A.T — app de Windows (Electron). Carrega a mesma interface da pasta web/.
const { app, BrowserWindow, shell, session, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

// O app se chama CTA: mantém a pasta de dados antiga para ninguém perder o login
app.setPath('userData', path.join(app.getPath('appData'), 'CTA CYBER BOT'));

let janela;
// Preferência de janela (tela cheia ou não) guardada entre uma abertura e outra
const ARQ_JANELA = () => path.join(app.getPath('userData'), 'janela.json');
const lerJanela = () => { try { return JSON.parse(fs.readFileSync(ARQ_JANELA(), 'utf8')); } catch { return { telaCheia: false }; } };
const gravarJanela = d => { try { fs.writeFileSync(ARQ_JANELA(), JSON.stringify(d)); } catch {} };
const estadoJanela = () => ({ telaCheia: !!janela?.isFullScreen(), maximizada: !!janela?.isMaximized() });

function criarJanela() {
  janela = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 420,
    minHeight: 560,
    title: 'CTA',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    backgroundColor: '#030a12',
    autoHideMenuBar: true,
    show: false,
    fullscreen: !!lerJanela().telaCheia,   // abre como ficou da última vez (Esc sai, F11 alterna)
    maximizable: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', plugins: true, preload: path.join(__dirname, 'preload.js') },
  });

  janela.once('ready-to-show', () => { if (!janela.isFullScreen()) janela.maximize(); janela.show(); });
  const avisar = () => { janela?.webContents.send('sat:janela', estadoJanela()); gravarJanela({ telaCheia: !!janela?.isFullScreen() }); };
  ['enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize'].forEach(ev => janela.on(ev, avisar));

  // Libera o microfone para a conversa por voz
  session.defaultSession.setPermissionRequestHandler((_wc, permissao, ok) => ok(['media', 'fullscreen'].includes(permissao)));
  session.defaultSession.setPermissionCheckHandler((_wc, permissao) => permissao === 'media');

  // Links externos abrem no navegador; links do YouTube vindos do player interno são bloqueados
  const tratarLink = url => {
    // só endereços da web (http/https); outros tipos de link são ignorados por segurança
    if (/^https?:\/\//i.test(url) && !/youtube\.com|youtu\.be|youtube-nocookie\.com/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  };
  janela.webContents.setWindowOpenHandler(({ url }) => tratarLink(url));
  app.on('web-contents-created', (_e, wc) => wc.setWindowOpenHandler(({ url }) => tratarLink(url)));

  // Esc sai da tela cheia; F11 entra/sai
  janela.webContents.on('before-input-event', (_e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'Escape' && janela.isFullScreen()) janela.setFullScreen(false);
    else if (input.key === 'F11') janela.setFullScreen(!janela.isFullScreen());
  });

  janela.loadFile(path.join(__dirname, 'web', 'index.html'));
}

// Atualização: baixa o novo instalador, instala em silêncio e reabre o S.A.T
ipcMain.handle('sat:atualizar', async (_e, { url, token }) => {
  const destino = path.join(os.tmpdir(), `SAT-Instalador-${Date.now()}.exe`);
  const r = await net.fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Falha no download (${r.status})`);
  const total = Number(r.headers.get('content-length')) || 0;
  const arquivo = fs.createWriteStream(destino);
  const leitor = r.body.getReader();
  let recebido = 0, ultimo = -1;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    recebido += value.length;
    if (!arquivo.write(Buffer.from(value))) await new Promise(ok => arquivo.once('drain', ok));
    const pct = total ? Math.floor((recebido / total) * 100) : -1;
    if (pct !== ultimo) { ultimo = pct; janela?.webContents.send('sat:progresso', { pct, recebido }); }
  }
  await new Promise(ok => arquivo.end(ok));
  if (recebido < 1_000_000) throw new Error('Arquivo de atualização inválido');

  // /S = instalação silenciosa | --force-run = abre o S.A.T ao terminar
  spawn(destino, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 800);
  return true;
});

// Tela cheia / maximizar (botões no topo da tela principal do CTA)
ipcMain.handle('sat:janela', (_e, acao) => {
  if (!janela) return {};
  if (acao === 'telaCheia') janela.setFullScreen(!janela.isFullScreen());
  else if (acao === 'maximizar') { if (janela.isMaximized()) janela.unmaximize(); else janela.maximize(); }
  return estadoJanela();
});

// Backup automático dos projetos de implantação: Documentos\CTA\Backups\<projeto>\ (guarda os 100 mais novos)
const PASTA_BACKUP = () => path.join(app.getPath('documents'), 'CTA', 'Backups');
const nomeLimpo = t => String(t || '').replace(/[^\w.\- ]+/g, '_').replace(/^[ ._]+|[ ._]+$/g, '').slice(0, 80) || 'projeto';
ipcMain.handle('sat:backup', async (_e, { pasta, arquivo, conteudo }) => {
  if (typeof conteudo !== 'string' || conteudo.length > 60 * 1024 * 1024) throw new Error('Backup inválido');
  const dir = path.join(PASTA_BACKUP(), nomeLimpo(pasta));
  await fs.promises.mkdir(dir, { recursive: true });
  const nome = nomeLimpo(arquivo).replace(/\.json$/i, '') + '.json';
  const destino = path.join(dir, nome);
  await fs.promises.writeFile(destino, conteudo, 'utf8');
  const lista = (await fs.promises.readdir(dir)).filter(f => f.endsWith('.json')).sort();
  for (const velho of lista.slice(0, Math.max(0, lista.length - 100))) await fs.promises.unlink(path.join(dir, velho)).catch(() => {});
  return { caminho: destino };
});
ipcMain.handle('sat:abrir-backups', async () => { await fs.promises.mkdir(PASTA_BACKUP(), { recursive: true }); return shell.openPath(PASTA_BACKUP()); });

app.whenReady().then(criarJanela);
app.on('window-all-closed', () => app.quit());
