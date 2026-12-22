// Synchronised before/after maps for the scenario simulator (Plotly mapbox,
// no API key). Green is used only for cells/halts that the scenario improves.
import { esc } from '../core/dom.js';
import { t, fmt } from '../core/i18n.js';
import { loadPlotly, baseLayout, CONFIG } from '../core/plot.js';

const OSM = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
export const SIMC = { newly: '#059669', remain: '#111827', served: '#0F6275', unserved: '#94A3B8', hypo: '#7C3AED', up: '#059669' };

function circle(lat, lon, r, n = 64) {
  const pts = [];
  const dLat = r / 111320, dLon = r / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI; pts.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]); }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} };
}

export class SimMaps {
  constructor(hostA, hostB, opts) {
    this.o = opts;            // { pkg, geo, onPlace(lat, lon), onHalt(i) }
    this.a = hostA; this.b = hostB;
    this.syncing = false; this.view = null; this.placing = false;
  }

  traces(which, r, indicator) {
    const pkg = this.o.pkg, c = pkg.cells, h = pkg.halts;
    const cells = r.cells[indicator];
    const remain = which === 'base' ? cells.remainBase : cells.remainScen;
    const tr = [];
    tr.push({ type: 'scattermapbox', mode: 'markers', name: 'remain', lat: remain.map(i => c.lat[i]), lon: remain.map(i => c.lon[i]),
      marker: { size: remain.map(i => Math.max(3, Math.min(7, 2 + Math.sqrt(c.ew[i]) * 0.6))), color: SIMC.remain, opacity: 0.4 },
      customdata: remain.map(i => c.ew[i]), hovertemplate: `${t('sim.map.remain')}<br>${t('col.ew')}: %{customdata}<extra></extra>` });
    if (which === 'scen' && cells.newly.length) {
      tr.push({ type: 'scattermapbox', mode: 'markers', name: 'newly', lat: cells.newly.map(i => c.lat[i]), lon: cells.newly.map(i => c.lon[i]),
        marker: { size: cells.newly.map(i => Math.max(5, Math.min(10, 3 + Math.sqrt(c.ew[i]) * 0.8))), color: SIMC.newly, opacity: 0.9 },
        customdata: cells.newly.map(i => c.ew[i]), hovertemplate: `${t('sim.map.newly')}<br>${t('col.ew')}: %{customdata}<extra></extra>` });
    }
    // existing halts: served on the selected day / not served; newly served in green
    const day = r.day;
    const newSet = new Set(which === 'scen' ? r.halts.newServed : []);
    const dep = h[`dep_${day}`];
    const idx = [...Array(h.id.length).keys()].filter(i => !this.o.scopeHalt || this.o.scopeHalt(i));
    const served = idx.filter(i => dep[i] > 0 && !newSet.has(i)), un = idx.filter(i => dep[i] === 0 && !newSet.has(i));
    const htxt = i => `<b>${esc(h.name[i])}</b><br>${t('day.werktag')} ${h.dep_werktag[i]} · ${t('day.samstag')} ${h.dep_samstag[i]} · ${t('day.sonntag')} ${h.dep_sonntag[i]}`;
    tr.push({ type: 'scattermapbox', mode: 'markers', name: 'unserved', lat: un.map(i => h.lat[i]), lon: un.map(i => h.lon[i]),
      marker: { size: 4, color: SIMC.unserved, opacity: 0.9 }, customdata: un, text: un.map(htxt), hovertemplate: `%{text}<br>${t('sim.map.unserved', { day: t(`day.${day}`) })}<extra></extra>` });
    tr.push({ type: 'scattermapbox', mode: 'markers', name: 'served', lat: served.map(i => h.lat[i]), lon: served.map(i => h.lon[i]),
      marker: { size: 4.5, color: SIMC.served, opacity: 0.85 }, customdata: served, text: served.map(htxt), hovertemplate: '%{text}<extra></extra>' });
    if (newSet.size) {
      const ns = [...newSet];
      tr.push({ type: 'scattermapbox', mode: 'markers', name: 'newhalt', lat: ns.map(i => h.lat[i]), lon: ns.map(i => h.lon[i]),
        marker: { size: 11, color: SIMC.newly, opacity: 1 }, customdata: ns, text: ns.map(htxt), hovertemplate: `%{text}<br>${t('sim.map.newServed')}<extra></extra>` });
    }
    if (which === 'scen' && r.extra.length) {
      tr.push({ type: 'scattermapbox', mode: 'markers', name: 'hypo', lat: r.extra.map(e => e.lat), lon: r.extra.map(e => e.lon),
        marker: { size: 15, color: SIMC.hypo, opacity: 1 }, text: r.extra.map(e => `<b>${esc(e.name || t('sim.stop.unnamed'))}</b><br>${t('sim.map.hypo')}<br>${t('sim.stop.potential')}: ${fmt(e.potential.inArea)}`),
        hovertemplate: '%{text}<extra></extra>' });
    }
    return tr;
  }

  layout(r, keepView) {
    const layers = [];
    if (this.o.osm !== false) layers.push({ sourcetype: 'raster', source: OSM, below: 'traces', opacity: 0.38 });
    if (this.o.geo) layers.push({ sourcetype: 'geojson', source: this.o.geo, type: 'line', color: '#94A3B8', line: { width: 0.7 }, below: 'traces' });
    if (r.extra.length) {
      layers.push({ sourcetype: 'geojson', source: { type: 'FeatureCollection', features: r.extra.map(e => circle(e.lat, e.lon, e.radiusShown)) },
        type: 'fill', color: 'rgba(124,58,237,0.12)', below: 'traces' });
      layers.push({ sourcetype: 'geojson', source: { type: 'FeatureCollection', features: r.extra.map(e => circle(e.lat, e.lon, e.radiusShown)) },
        type: 'line', color: SIMC.hypo, line: { width: 1.5 }, below: 'traces' });
    }
    const mapbox = { style: 'white-bg', layers };
    if (!keepView || !this.view) this.view = this.o.fit();
    Object.assign(mapbox, this.view);
    return baseLayout({ margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, uirevision: this.view.rev, mapbox });
  }

  // Renders are serialised: a second Plotly.react on a map whose style is still loading throws
  // "Style is not done loading" (seen when a case study replaces the initial scenario). Only the
  // latest pending state is drawn once the previous render has finished.
  render(r, indicator, keepView = true) {
    this.next = [r, indicator, keepView];
    if (!this.busy) {
      this.busy = (async () => {
        try { while (this.next) { const args = this.next; this.next = null; await this.draw(...args); } }
        finally { this.busy = null; }
      })();
    }
    return this.busy;
  }

  async draw(r, indicator, keepView = true) {
    const Plotly = await loadPlotly();
    if (!this.a.isConnected || !this.b.isConnected) return;
    const ea = this.a.querySelector('.map'), eb = this.b.querySelector('.map');
    const lay = this.layout(r, keepView);
    const cfg = { ...CONFIG, scrollZoom: true, displayModeBar: 'hover', modeBarButtonsToRemove: [...CONFIG.modeBarButtonsToRemove, 'toImage'] };
    const pa = Plotly.react(ea, this.traces('base', r, indicator), lay, cfg);
    const pb = Plotly.react(eb, this.traces('scen', r, indicator), JSON.parse(JSON.stringify(lay)), cfg);
    this.bind(Plotly, ea, eb);
    // blocked map tiles can reject the render promise; the traces and the click hook still work
    await Promise.race([Promise.all([pa, pb]).catch(() => {}), new Promise(res => setTimeout(res, 8000))]);
    if (eb.isConnected) this.hookClick(eb);
    // The map library names every map canvas "Map" (English, twice); name each after its side.
    for (const [el, key] of [[ea, 'sim.map.aria.base'], [eb, 'sim.map.aria.scen']]) {
      const canvas = el._fullLayout?.mapbox?._subplot?.map?.getCanvas();
      if (canvas) canvas.setAttribute('aria-label', t(key));
    }
  }

  bind(Plotly, ea, eb) {
    if (this.bound) return;
    this.bound = true;
    const sync = (from, to) => from.on('plotly_relayout', ev => {
      if (!from.isConnected || !to.isConnected || this.syncing || ev['mapbox.center'] === undefined && ev['mapbox.zoom'] === undefined) return;
      const m = from._fullLayout.mapbox;
      this.view = { center: { ...m.center }, zoom: m.zoom, rev: this.view?.rev || 'v' };
      this.syncing = true;
      Plotly.relayout(to, { 'mapbox.center': m.center, 'mapbox.zoom': m.zoom }).finally(() => { this.syncing = false; });
    });
    sync(ea, eb); sync(eb, ea);
    for (const el of [ea, eb]) el.on('plotly_click', ev => { const p = ev.points && ev.points[0]; if (p && /served|newhalt/.test(p.data.name) && this.o.onHalt) this.o.onHalt(p.customdata); });
  }

  // background clicks (placing hypothetical stops) need the map library itself
  hookClick(eb) {
    const map = eb._fullLayout?.mapbox?._subplot?.map;
    if (!map || this.hooked === map) return;
    this.hooked = map;
    map.on('click', e => { if (this.placing && this.o.onPlace) this.o.onPlace(e.lngLat.lat, e.lngLat.lng); });
    map.getCanvas().style.cursor = this.placing ? 'crosshair' : '';
  }
  setPlacing(on) {
    this.placing = on;
    const map = this.b.querySelector('.map')?._fullLayout?.mapbox?._subplot?.map;
    if (map) map.getCanvas().style.cursor = on ? 'crosshair' : '';
  }
}
