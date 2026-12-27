// Node 25 and later have a `localStorage` global of their own. It is
// undefined unless Node starts with --localstorage-file, and because the name
// is taken, Vitest does not install jsdom's over it. Tests in jsdom get
// jsdom's storage, so they run the same on every Node version. (Defined
// without reading Node's first: reading it prints a warning in every worker.)
const dom = (globalThis as { jsdom?: { window: { localStorage: Storage } } }).jsdom;
if (dom) {
  Object.defineProperty(globalThis, 'localStorage', { value: dom.window.localStorage, configurable: true, writable: true });
}
