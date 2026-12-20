import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../src/model'
const api: Bridge = {
  checkpoint: (data) => {
    ipcRenderer.sendSync('checkpoint', data)
  },
  load: () => ipcRenderer.invoke('load'),
  save: (data) => ipcRenderer.invoke('save', data),
  add: (meta, bytes) => ipcRenderer.invoke('add', meta, bytes),
  read: (id) => ipcRenderer.invoke('read', id),
  remove: (id) => ipcRenderer.invoke('remove', id),
  guidance: (id, mapping) => ipcRenderer.invoke('guidance', id, mapping),
  saveGuidance: (id, data) => ipcRenderer.invoke('saveGuidance', id, data),
  aiSettings: () => ipcRenderer.invoke('aiSettings'),
  configureAI: (value) => ipcRenderer.invoke('configureAI', value),
  reviewAI: (passages) => ipcRenderer.invoke('reviewAI', passages),
  cancelAI: () => ipcRenderer.invoke('cancelAI'),
  backup: () => ipcRenderer.invoke('backup'),
  restore: () => ipcRenderer.invoke('restore'),
  fullscreen: () => ipcRenderer.send('fullscreen'),
}
contextBridge.exposeInMainWorld('piano', api)
