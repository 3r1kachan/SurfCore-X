'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = Object.freeze({
  open: 'surfcore:snowluma-embed:open',
  bounds: 'surfcore:snowluma-embed:set-bounds',
  show: 'surfcore:snowluma-embed:show',
  hide: 'surfcore:snowluma-embed:hide',
  reload: 'surfcore:snowluma-embed:reload',
  external: 'surfcore:snowluma-embed:open-external',
  state: 'surfcore:snowluma-embed:get-state',
  changed: 'surfcore:snowluma-embed:state',
});

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const api = Object.freeze({
  open: (rect) => invoke(CHANNELS.open, rect),
  setBounds: (rect) => invoke(CHANNELS.bounds, rect),
  show: () => invoke(CHANNELS.show),
  hide: () => invoke(CHANNELS.hide),
  reload: () => invoke(CHANNELS.reload),
  openExternal: () => invoke(CHANNELS.external),
  getState: () => invoke(CHANNELS.state),
  onState: (callback) => {
    if (typeof callback !== 'function') throw new TypeError('onState 需要回调函数');
    const listener = (_event, state) => callback(state);
    ipcRenderer.on(CHANNELS.changed, listener);
    return () => ipcRenderer.removeListener(CHANNELS.changed, listener);
  },
});

contextBridge.exposeInMainWorld('surfcoreDesktop', Object.freeze({ snowlumaEmbed: api }));
