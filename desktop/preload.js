// Ponte segura entre a interface e o Windows (só expõe a função de atualização)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('satDesktop', {
  atualizar: (url, token) => ipcRenderer.invoke('sat:atualizar', { url, token }),
  aoProgredir: cb => ipcRenderer.on('sat:progresso', (_e, p) => cb(p)),
});
