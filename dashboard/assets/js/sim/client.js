// Client for the simulation worker with stale-request handling and an
// in-page fallback when module workers are unavailable.
export function createSimClient(pkg) {
  let worker = null, seq = 0, fallback = null, closed = false;
  const pending = new Map(), latest = {};
  const start = () => {
    try {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (ev) => { const p = pending.get(ev.data.id); if (!p) return; pending.delete(ev.data.id); ev.data.ok ? p.res(ev.data.result) : p.rej(new Error(ev.data.error)); };
      worker.onerror = (e) => { for (const p of pending.values()) p.rej(new Error(e.message || 'worker error')); pending.clear(); };
    } catch (e) { worker = null; }
  };
  start();
  async function viaFallback(kind, payload) {
    if (!fallback) {
      const [E, W] = await Promise.all([import('./engine.js'), import('./runner.js')]);
      if (closed) return null;
      fallback = { E, W, ctx: E.prepare(pkg) };
    }
    if (kind === 'init') return { ms: 0 };
    return fallback.W.run(kind, payload, fallback.ctx);
  }
  return {
    // kind: request type; returns null when a newer request of the same kind superseded it
    async request(kind, payload) {
      if (closed) return null;
      const id = ++seq; latest[kind] = id;
      let result;
      if (!worker) result = await viaFallback(kind, payload);
      else result = await new Promise((res, rej) => { pending.set(id, { res, rej }); worker.postMessage({ id, kind, payload }); });
      return !closed && (latest[kind] === id || kind === 'init') ? result : null;
    },
    init() { return this.request('init', { pkg }); },
    terminate() {
      closed = true;
      worker?.terminate();
      for (const p of pending.values()) p.res(null);
      pending.clear();
      worker = fallback = null;
    },
  };
}
