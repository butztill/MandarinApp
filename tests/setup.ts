// Minimale Browser-Umgebung für den Speicher der App (localStorage, window, document)
const mem = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
};
g.sessionStorage = g.localStorage;
g.window = globalThis;
g.addEventListener ??= () => {};
g.removeEventListener ??= () => {};
g.document = { hidden: false, addEventListener: () => {}, removeEventListener: () => {} };
