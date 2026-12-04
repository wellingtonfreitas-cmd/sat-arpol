// Ponte segura entre a interface e o Windows (atualização, janela e backup dos projetos)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('satDesktop', {
  atualizar: (url, token) => ipcRenderer.invoke('sat:atualizar', { url, token }),
  aoProgredir: cb => ipcRenderer.on('sat:progresso', (_e, p) => cb(p)),
  janela: acao => ipcRenderer.invoke('sat:janela', acao),
  aoMudarJanela: cb => ipcRenderer.on('sat:janela', (_e, st) => cb(st)),
  salvarBackup: dados => ipcRenderer.invoke('sat:backup', dados),
  abrirBackups: () => ipcRenderer.invoke('sat:abrir-backups'),
});
