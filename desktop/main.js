// S.A.T — app de Windows (Electron). Carrega a mesma interface da pasta web/.
const { app, BrowserWindow, shell, session, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

// O app passou a se chamar CTA HUB: mantém a pasta de dados antiga para ninguém perder o login
app.setPath('userData', path.join(app.getPath('appData'), 'CTA CYBER BOT'));

let janela;

function criarJanela() {
  janela = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 420,
    minHeight: 560,
    title: 'CTA HUB',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    backgroundColor: '#030a12',
    autoHideMenuBar: true,
    fullscreen: true,          // abre em tela cheia (Esc sai, F11 alterna)
    maximizable: false,        // duplo clique na barra de título não muda mais o tamanho da janela
    webPreferences: { contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', preload: path.join(__dirname, 'preload.js') },
  });

  // Libera o microfone para a conversa por voz
  session.defaultSession.setPermissionRequestHandler((_wc, permissao, ok) => ok(['media', 'fullscreen'].includes(permissao)));
  session.defaultSession.setPermissionCheckHandler((_wc, permissao) => permissao === 'media');

  // Links externos abrem no navegador; links do YouTube vindos do player interno são bloqueados
  const tratarLink = url => {
    if (!/youtube\.com|youtu\.be|youtube-nocookie\.com/i.test(url)) shell.openExternal(url);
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

app.whenReady().then(criarJanela);
app.on('window-all-closed', () => app.quit());
