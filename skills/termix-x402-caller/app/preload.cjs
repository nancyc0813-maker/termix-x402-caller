// The only door between the window and the program.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("tool", { call: (name, input) => ipcRenderer.invoke("tool", String(name), input) });
