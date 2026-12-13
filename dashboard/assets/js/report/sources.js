// Reporting Engine, layer 1: data acquisition.
// The only module that touches the network: it reuses the app's cached loaders
// and hands plain objects to the pure layers. Optional inputs (accessibility
// batch, data-quality run) may be missing; the report then says so instead of
// showing zeros.
import { D, loadAcc, loadDq } from '../core/data.js';

export async function loadReportSources() {
  const [acc, dq] = await Promise.all([loadAcc(), loadDq()]);
  return { o: D, acc: acc || null, dq: dq || null };
}
