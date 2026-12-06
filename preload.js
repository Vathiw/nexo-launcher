const { contextBridge, ipcRenderer } = require('electron');

const CANAIS_IN = ['mostrar', 'escondido', 'descoberto', 'apps', 'sistema', 'gpu', 'midia', 'clima', 'janelas', 'modo', 'foco', 'desfoco', 'audios', 'recentes', 'fixados', 'dock-abrir', 'dock-fechar'];
const CANAIS_OUT = ['abrir', 'copiar', 'esconder', 'midia', 'nota', 'acao', 'janela', 'dock-tamanho'];

contextBridge.exposeInMainWorld('nexo', {
  on: (canal, cb) => { if (CANAIS_IN.includes(canal)) ipcRenderer.on(canal, (_, d) => cb(d)); },
  enviar: (canal, d) => { if (CANAIS_OUT.includes(canal)) ipcRenderer.send(canal, d); },
  estado: () => ipcRenderer.invoke('estado'),
  fixar: nome => ipcRenderer.invoke('fixar', nome),
  salvarFixados: lista => ipcRenderer.invoke('fixados', lista),
});
