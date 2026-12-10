// Web Worker: loads the simulator package once and runs the engine off the
// main thread. Messages: {id, kind, payload} -> {id, ok, result | error}.
import * as E from './engine.js';
import { run } from './runner.js';

let ctx = null;

self.onmessage = async (ev) => {
  const { id, kind, payload } = ev.data;
  try {
    let result;
    if (kind === 'init') {
      const t0 = performance.now();
      const r = await fetch(payload.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      ctx = E.prepare(await r.json());
      result = { ms: performance.now() - t0 };
    } else {
      if (!ctx) throw new Error('not initialised');
      const t0 = performance.now();
      result = run(kind, payload, ctx);
      result.ms = performance.now() - t0;
    }
    self.postMessage({ id, ok: true, result });
  } catch (e) {
    self.postMessage({ id, ok: false, error: e.message || String(e) });
  }
};
