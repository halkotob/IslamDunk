// Islam Dunk desktop: preload (runs isolated from the page). Exposes a tiny, explicit API.
// The page never gets Node or ipcRenderer itself.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('islamDunkNative', {
  platform: 'electron',
  edition: ipcRenderer.sendSync('app:edition'),                // 'full' or 'demo'
  storeBuild: ipcRenderer.sendSync('app:storeBuild'),          // the store this build is for ('steam'), or ''
  clipboardText: () => ipcRenderer.invoke('clip:read'),         // the clipboard's text, when the player presses Paste
  store: () => ipcRenderer.send('app:store'),                  // the full game's store page (the demo's Get the full game)
  storage: {
    load: () => ipcRenderer.sendSync('store:load'),          // { key: value } from the save file, or null on first run
    set: (k, v) => ipcRenderer.send('store:set', String(k), String(v)),
    remove: k => ipcRenderer.send('store:remove', String(k)),
    replace: items => ipcRenderer.send('store:replace', items),
    path: () => ipcRenderer.sendSync('store:path'),
    state: () => ipcRenderer.sendSync('store:state'),         // { locked (a newer version's save), newer, failed }
  },
  // Steam (electron/steam.cjs): { on, appId, deck, error }; unlock takes Steam achievement API names
  steam: {
    info: () => ipcRenderer.sendSync('steam:info'),
    unlock: names => ipcRenderer.send('steam:unlock', [].concat(names).map(String)),
    pass: () => ipcRenderer.invoke('steam:pass'),             // the online pass: { pass, exp } or { error }
    text: (description, max) => ipcRenderer.invoke('steam:text', String(description || ''), +max || 0),   // Steam's gamepad keyboard: the text, or null
  },
});
