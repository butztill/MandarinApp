import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateSettings } from '../src/lib/store';

const info = { build: 60, version: '1.60', target: 'arch' };
const update = { build: 61, version: '1.61', size: 1000 };

/** Frisches Modul je Test, denn der Zustand lebt im Modul */
async function start(over: Record<string, unknown> = {}) {
  vi.resetModules();
  const shell = { info: vi.fn(async () => info), check: vi.fn(async () => update), download: vi.fn(async () => update), install: vi.fn(async () => null), ...over };
  const store = await import('../src/lib/store');
  const u = await import('../src/lib/update');
  return { shell, store, u, run: async () => { await u.setupUpdates(shell as never); await new Promise((r) => setTimeout(r)); } };
}

describe('Update-Hinweis', () => {
  beforeEach(() => {
    localStorage.clear();
    updateSettings({ updateCheck: true });
  });

  it('sucht beim Start, lädt aber nichts von selbst', async () => {
    const { shell, u, run } = await start();
    await run();
    expect(u.getUpdateState().update).toEqual(update);
    expect(shell.download).not.toHaveBeenCalled();
    expect(shell.install).not.toHaveBeenCalled();
  });

  it('fragt nicht nach, wenn der Schalter aus ist', async () => {
    const { shell, store, run } = await start();
    store.updateSettings({ updateCheck: false });
    await run();
    expect(shell.check).not.toHaveBeenCalled();
  });

  it('fragt höchstens einmal am Tag und merkt sich den Fund', async () => {
    await (await start()).run();
    const again = await start();
    await again.run();
    expect(again.shell.check).not.toHaveBeenCalled();
    expect(again.u.getUpdateState().update).toEqual(update);
  });

  it('vergisst den Hinweis nach dem Update', async () => {
    await (await start()).run();
    const after = await start({ info: async () => ({ ...info, build: 61, version: '1.61' }) });
    await after.run();
    expect(after.u.getUpdateState().update).toBeNull();
  });

  it('bleibt ohne Netz still, von Hand kommt eine Meldung', async () => {
    const { u, run } = await start({ check: async () => Promise.reject('Keine Verbindung zu GitHub.') });
    await run();
    expect(u.getUpdateState()).toMatchObject({ phase: 'idle', message: '' });
    await u.checkForUpdate();
    expect(u.getUpdateState().message).toBe('Keine Verbindung zu GitHub.');
  });

  it('installiert nur, was geladen wurde, und zeigt Fehler', async () => {
    const { shell, u, run } = await start({ install: vi.fn(async () => Promise.reject('Abgebrochen.')) });
    await run();
    await u.installUpdate();
    expect(shell.install).not.toHaveBeenCalled();
    await u.downloadUpdate();
    await u.installUpdate();
    expect(u.getUpdateState()).toMatchObject({ phase: 'ready', message: 'Abgebrochen.' });
  });
});
