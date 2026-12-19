const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hanziDesktop', {
  platform: process.platform,
  tts: (text, speed) => ipcRenderer.invoke('tts', text, speed),
  ttsAvailable: () => ipcRenderer.invoke('tts-available'),
});
