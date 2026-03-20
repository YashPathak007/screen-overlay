const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
  // Settings → Main → Overlay communication
  onUpdateOverlay: (callback) => ipcRenderer.on('update-overlay', (event, data) => callback(data)),
  onToggleVisibility: (callback) => ipcRenderer.on('toggle-visibility', (event, visible) => callback(visible)),
  onCursorMove: (callback) => ipcRenderer.on('cursor-move', (event, pos) => callback(pos)),

  // Settings window API
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),
  toggleOverlay: (visible) => ipcRenderer.send('toggle-overlay', visible),
  updateGifVisibility: (gifId, visible) => ipcRenderer.send('update-gif-visibility', { gifId, visible }),
  updateGifSize: (gifId, size) => ipcRenderer.send('update-gif-size', { gifId, size }),
  updateGifOpacity: (gifId, opacity) => ipcRenderer.send('update-gif-opacity', { gifId, opacity }),
  updateGifHue: (gifId, hue) => ipcRenderer.send('update-gif-hue', { gifId, hue }),
  updateGifBlur: (gifId, blur) => ipcRenderer.send('update-gif-blur', { gifId, blur }),
  updateGifPosition: (gifId, anchor, offsetX, offsetY) => ipcRenderer.send('update-gif-position', { gifId, anchor, offsetX, offsetY }),
  deleteGif: (gifId) => ipcRenderer.send('delete-gif', gifId),

  // Clock
  updateClock: (clock) => ipcRenderer.send('update-clock', clock),
  onUpdateClock: (callback) => ipcRenderer.on('update-clock', (event, data) => callback(data)),

  // Notifications
  onShowToast: (callback) => ipcRenderer.on('show-toast', (event, data) => callback(data)),
  sendToast: (data) => ipcRenderer.send('show-toast', data),
  sendTestToast: () => ipcRenderer.send('test-toast'),

  // GIF Import
  importGif: (filePath) => ipcRenderer.invoke('import-gif', filePath),

  // Desktop Pet
  updatePet: (pet) => ipcRenderer.send('update-pet', pet),
  onUpdatePet: (callback) => ipcRenderer.on('update-pet', (event, data) => callback(data)),

  // Drawing Mode
  onToggleDrawingMode: (callback) => ipcRenderer.on('toggle-drawing-mode', (event, active) => callback(active)),
  clearDrawing: () => ipcRenderer.send('clear-drawing'),
  onClearDrawing: (callback) => ipcRenderer.on('clear-drawing', () => callback()),
  updateDrawing: (config) => ipcRenderer.send('update-drawing', config),
  onUpdateDrawing: (callback) => ipcRenderer.on('update-drawing', (event, config) => callback(config)),

  // Particles
  updateParticles: (particles) => ipcRenderer.send('update-particles', particles),
  onUpdateParticles: (callback) => ipcRenderer.on('update-particles', (event, data) => callback(data)),
});
