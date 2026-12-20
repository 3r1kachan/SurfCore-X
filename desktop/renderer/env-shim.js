import { createAppearanceRegistry } from './appearance.js';

export const appearanceRegistry = createAppearanceRegistry();
window.surfcoreAppearance = Object.freeze({ register: appearanceRegistry.register });

// SurfCore 客户端包的入口契约：它调用 window.__ModuleLoader__.load({ id: 'surfcore', factory })
// 注册自己，factory(require) 里只 require("react")。这里先放一个收集器，再由 main.jsx 取出。
const registry = new Map();
window.__surfcoreLoaded = registry;
window.__ModuleLoader__ = {
  load(entry) {
    if (entry && entry.id) registry.set(entry.id, entry);
  },
};
