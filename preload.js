const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rgb", {
  state: () => ipcRenderer.invoke("state"),
  reconnect: (cfg) => ipcRenderer.invoke("reconnect", cfg),
  update: (ids, patch) => ipcRenderer.invoke("update", ids, patch),
  hardwareMode: (id, mode) => ipcRenderer.invoke("hardware-mode", id, mode),
  kraken: (patch) => ipcRenderer.invoke("kraken", patch),
  krakenLogo: (action) => ipcRenderer.invoke("kraken-logo", action),
  setServer: (cfg) => ipcRenderer.invoke("openrgb-server", cfg),
  saveHardware: () => ipcRenderer.invoke("save-hardware"),
  applyPreset: (id, ids) => ipcRenderer.invoke("preset-apply", id, ids),
  savePreset: (name) => ipcRenderer.invoke("preset-save", name),
  deletePreset: (id) => ipcRenderer.invoke("preset-delete", id),
  onState: (fn) => ipcRenderer.on("state", (_e, s) => fn(s)),
});
