// Map component on Plotly mapbox (no API key): municipality choropleth,
// stops (shown from a zoom level on, or when an area is filtered),
// rail stations, residential cells without adequate service, OSM basemap.
import { esc } from './dom.js';
import { icon } from './icons.js';
import { t, fmt, pct } from './i18n.js';
import { D, loadGeo, gem as getGem, kreisShort } from './data.js';
import { onRemove, loadPlotly, baseLayout, CONFIG, KLASSEC, C, MAPC, chartTheme } from './plot.js';

const OSM = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
// Base map: the same OpenStreetMap raster in both modes. Light: white ground, tiles at 38 % opacity.
// Dark: dark ground with desaturated, dimmed tiles, so areas and markers keep their contrast (no other tile provider).
function baseMap(osm) {
  if (chartTheme !== 'dark') return { style: 'white-bg', layers: osm ? [{ sourcetype: 'raster', source: OSM, below: 'traces', opacity: 0.38 }] : [] };
  const layers = [{ id: 'ground', type: 'background', paint: { 'background-color': '#0B1520' } }];
  if (osm) layers.push({ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': 0.55, 'raster-saturation': -0.85, 'raster-brightness-max': 0.42, 'raster-contrast': 0.08 } });
  return { style: { version: 8, sources: osm ? { osm: { type: 'raster', tiles: OSM, tileSize: 256 } } : {}, layers }, layers: [] };
}
const DAYBINS = [['none', '#94A3B8', h => !h], ['lo', '#9CCFDB', h => h > 0 && h <= 10], ['mid', '#0F6275', h => h > 10 && h <= 50], ['hi', '#0B4F5E', h => h > 50]];
// Coverage classes for the choropleth: a self-defined classification (not an
// official standard). Orange below 80 %, blue from 80 % (orientation value).
// Areas keep these colours in dark mode too: with the lighter chart pairs (plot.js) the classes below 50 %
// and 50 to 70 % would look the same. Swatches therefore set --k, which the dark pairs in ds.css do not touch.
export const QCLASSES = [[0, 50, '#9A3412'], [50, 70, '#E8913A'], [70, 80, '#F8D7A6'], [80, 90, '#9CCFDB'], [90, 100.01, '#0F6275']];
const CHORO = QCLASSES.flatMap(([a, b, c]) => [[a / 100, c], [Math.min(b, 100) / 100, c]]);
const GAPC = () => MAPC.gap;   // gap cells: dark in light mode, light in dark mode
let uid = 0;

// Web-mercator zoom at which a bounding box fits into w x h pixels (512 px tiles).
function fitZoom(b, w, h) {
  const y = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const dx = Math.max(b.e - b.w, 0.004) / 360;
  const dy = Math.max(y(b.n) - y(b.s), 0.004) / (2 * Math.PI);
  const z = Math.log2(Math.min((w * 0.88) / (512 * dx), (h * 0.86) / (512 * dy)));
  return Math.max(6.5, Math.min(14.5, z));
}

export class MapPanel {
  constructor(host, opts = {}) {
    this.o = { height: '', layers: { gem: true, cells: false, halts: true, rail: true, osm: true }, available: ['gem', 'cells', 'halts', 'rail', 'osm'], minStopZoom: 10.3, ...opts };
    this.layers = { ...this.o.layers };
    this.zoom = 8.6;
    this.id = `map${++uid}`;
    host.innerHTML = `<div class="map-wrap">
      <div class="map ${this.o.height}" id="${this.id}" role="img" aria-label="${esc(t('map.aria'))}"><div class="skel"></div></div>
      <div class="map-ov map-layers" ${this.o.layerControl === false ? 'hidden' : ''}>
        <button type="button" class="h" aria-expanded="true">${t('map.layers')}${icon('chevDown', 'sm')}</button>
        <div class="body">${this.o.available.map(k => `<label class="check"><input type="checkbox" data-layer="${k}" ${this.layers[k] ? 'checked' : ''}>${t(`map.ly.${k}`)}</label>`).join('')}</div>
      </div>
      <div class="map-ov map-legend"></div>
      <div class="map-ov map-hint" hidden></div>
      <div class="map-attr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · ${t('map.attrBkg')}</div>
    </div>`;
    this.el = host.querySelector('.map');
    this.wrap = host.querySelector('.map-wrap');
    const lc = host.querySelector('.map-layers');
    // the zoom buttons of the map sit below this control, whether its list is open or closed
    const bar = () => { if (lc.offsetHeight) this.wrap.style.setProperty('--map-bar', `${lc.offsetTop + lc.offsetHeight + 6}px`); };
    lc.querySelector('.h').addEventListener('click', () => {
      lc.classList.toggle('closed');
      lc.querySelector('.h').setAttribute('aria-expanded', String(!lc.classList.contains('closed')));
      bar();
    });
    lc.querySelectorAll('input[data-layer]').forEach(i => i.addEventListener('change', () => {
      this.layers[i.dataset.layer] = i.checked;
      this.o.onLayers && this.o.onLayers(this.layers);
      this.render(this.state, { keepView: true });
    }));
    if (this.o.layersOpen !== true) { lc.classList.add('closed'); lc.querySelector('.h').setAttribute('aria-expanded', 'false'); }
    bar();
    // keep the map canvas in sync with its container (flex layouts, fullscreen)
    if ('ResizeObserver' in window) {
      let tm = null;
      this.ro = new ResizeObserver(() => {
        bar();
        clearTimeout(tm);
        tm = setTimeout(() => {
          if (!this.el.isConnected) { this.ro.disconnect(); return; }
          if (window.Plotly && this.el.classList.contains('js-plotly-plot') && this.el.offsetParent) window.Plotly.Plots.resize(this.el);
        }, 120);
      });
      this.ro.observe(this.el);
      onRemove(this.el, () => { clearTimeout(tm); this.ro.disconnect(); this.next = null; });
    }
  }

  stopsVisible() {
    const st = this.state || {};
    return this.layers.halts && (this.zoom >= this.o.minStopZoom || !!st.gem || !!st.forceStops);
  }

  // Serialised like the simulator maps: a new Plotly.react only starts after the previous one finished
  // (avoids "Style is not done loading" on quick filter or selection changes); the latest state wins.
  render(state, opts = {}) {
    this.next = [state, opts];
    if (!this.busy) {
      this.busy = (async () => {
        try { while (this.next) { const [st, o] = this.next; this.next = null; await this.draw(st, o); } }
        catch (e) {
          if (this.el.isConnected) {
            this.el.setAttribute('role', 'alert');
            this.el.textContent = t('ui.unavailable');
          }
        } finally { this.busy = null; }
      })();
    }
    return this.busy;
  }

  async draw(state, { keepView = false } = {}) {
    this.state = state;
    this.el.setAttribute('aria-label', [t('map.aria'), this.el.closest('.card')?.querySelector('h2')?.innerText,
      state.day && t('day.' + state.day), state.kreis && t('kreis.' + state.kreis)].filter(Boolean).join(' · '));
    const [Plotly, geo] = await Promise.all([loadPlotly(), loadGeo()]);
    if (!this.el.isConnected) return;
    this.geoMissing = !geo;
    const st = state;
    const tr = [];
    this.stopTraces = [];
    const kreisSel = st.kreis || '';
    // 1 municipality choropleth
    if (geo && this.layers.gem && (D.gemeinden || []).length) {
      const gs = D.gemeinden.filter(g => !kreisSel || g.kreis === kreisSel);
      tr.push({
        type: 'choroplethmapbox', geojson: geo, featureidkey: 'properties.ags',
        locations: gs.map(g => g.ags), z: gs.map(g => g.anteil_ausreichend_pct_nvp), zmin: 0, zmax: 100, colorscale: CHORO, showscale: false,
        marker: { opacity: this.layers.cells ? 0.4 : 0.72, line: { width: gs.map(g => (g.ags === st.gem ? 3 : 0.6)), color: gs.map(g => (g.ags === st.gem ? C.navy : MAPC.line)) } },
        customdata: gs.map(g => [g.ags, g.gemeinde, kreisShort(g.kreis), fmt(g.einwohner_zensus), pct(g.anteil_ausreichend_pct_nvp), fmt(g.ohne_ausreichende_haltestelle_nvp)]),
        hovertemplate: `<b>%{customdata[1]}</b> · %{customdata[2]}<br>${t('map.hv.quote')}: %{customdata[4]}<br>${t('map.hv.ew')}: %{customdata[3]}<br>${t('map.hv.ohne')}: %{customdata[5]}<extra></extra>`,
        name: 'gem',
      });
    } else if (geo) {
      // outline only, keeps orientation when the choropleth is off
      tr.push({ type: 'choroplethmapbox', geojson: geo, featureidkey: 'properties.ags', locations: (D.gemeinden || []).filter(g => !kreisSel || g.kreis === kreisSel).map(g => g.ags),
        z: (D.gemeinden || []).filter(g => !kreisSel || g.kreis === kreisSel).map(() => 0), colorscale: [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']], showscale: false,
        marker: { line: { width: 0.6, color: MAPC.outline } }, hoverinfo: 'skip', name: 'outline' });
    }
    // 2 residential cells without adequate stop
    if (this.layers.cells && (D.zellen_ohne || []).length) {
      const z = D.zellen_ohne.filter(c => (!st.gem || c[3] === st.gem) && (!kreisSel || String(c[3]).startsWith(kreisSel)));
      tr.push({ type: 'scattermapbox', mode: 'markers', lat: z.map(c => c[0]), lon: z.map(c => c[1]),
        marker: { size: z.map(c => Math.max(4, Math.min(11, 2.5 + Math.sqrt(c[2])))), color: GAPC(), opacity: 0.72 },
        customdata: z.map(c => [fmt(c[2]), (getGem(c[3]) || {}).gemeinde || '']),
        hovertemplate: `<b>${t('map.hv.cell')}</b><br>%{customdata[1]}<br>${t('map.hv.ew')}: %{customdata[0]}<extra></extra>`, name: 'cells' });
    }
    // 3 stops
    const hs = st.halts || D.haltestellen.filter(h => (!kreisSel || h.kreis === kreisSel) && (!st.gem || h.ags === st.gem));
    const dk = `dep_${st.day || 'werktag'}`;
    const vis = this.stopsVisible();
    if (this.layers.halts) {
      if (this.layers.rail) {
        const rail = hs.filter(h => h.has_rail);
        // rail stations as a ring (dark outer, white inner) so they never look like gap cells
        this.stopTraces.push(tr.length, tr.length + 1);
        tr.push({ type: 'scattermapbox', mode: 'markers', lat: rail.map(h => h.lat), lon: rail.map(h => h.lon), visible: vis,
          marker: { size: 19, color: C.navy, opacity: 0.95 }, hoverinfo: 'skip', name: 'rail' },
        { type: 'scattermapbox', mode: 'markers', lat: rail.map(h => h.lat), lon: rail.map(h => h.lon), visible: vis,
          marker: { size: 13, color: MAPC.rail, opacity: 1 }, hoverinfo: 'skip', name: 'rail2' });
      }
      const groups = (st.day || 'werktag') === 'werktag'
        ? Object.keys(KLASSEC).map(k => [k, KLASSEC[k], hs.filter(h => h.klasse_key === k)])
        : DAYBINS.map(([k, col, f]) => [k, col, hs.filter(h => f(h[dk]))]);
      groups.forEach(([k, col, arr]) => {
        if (!arr.length) return;
        this.stopTraces.push(tr.length);
        tr.push({ type: 'scattermapbox', mode: 'markers', lat: arr.map(h => h.lat), lon: arr.map(h => h.lon), visible: vis,
          marker: { size: arr.map(h => Math.max(6, Math.min(15, 4 + Math.sqrt(h[dk] || 1)))), color: col, opacity: 0.92 },
          customdata: arr.map(h => [h.halt_id, h.halt_name, kreisShort(h.kreis), fmt(h.dep_werktag), fmt(h.dep_samstag), fmt(h.dep_sonntag), t(`klasse.${h.klasse_key}`)]),
          hovertemplate: `<b>%{customdata[1]}</b> · %{customdata[2]}<br>${t('day.werktag')} %{customdata[3]} · ${t('day.samstag')} %{customdata[4]} · ${t('day.sonntag')} %{customdata[5]}<br>%{customdata[6]}<extra></extra>`,
          name: `halt-${k}` });
      });
      if (st.halt) {
        const h = D.haltestellen.find(x => x.halt_id === st.halt);
        if (h) tr.push({ type: 'scattermapbox', mode: 'markers', lat: [h.lat], lon: [h.lon], marker: { size: 26, color: 'rgba(0,120,190,.18)' }, hoverinfo: 'skip', name: 'sel' },
          { type: 'scattermapbox', mode: 'markers', lat: [h.lat], lon: [h.lon], marker: { size: 11, color: C.navy }, hoverinfo: 'skip', name: 'sel2' });
      }
    }
    // camera
    let mapbox = baseMap(this.layers.osm);
    let uirev = this.uirev || 'init';
    if (!keepView) {
      const pts = st.focus || (st.halt ? D.haltestellen.filter(h => h.halt_id === st.halt) : null) || (st.gem || kreisSel ? hs : null);
      // fit the bounding box of the relevant stops (default: the whole area) into the actual map size
      const box = (pts && pts.length ? pts : D.haltestellen);
      const la = box.map(p => p.lat), lo = box.map(p => p.lon);
      const b = { s: Math.min(...la), n: Math.max(...la), w: Math.min(...lo), e: Math.max(...lo) };
      const center = { lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 };
      let zoom = fitZoom(b, this.el.clientWidth || 800, this.el.clientHeight || 500);
      if (st.halt && !st.gem) zoom = Math.max(zoom, 13.2);
      mapbox = { ...mapbox, center, zoom };
      this.zoom = zoom;
      uirev = `${Date.now()}`;
      this.uirev = uirev;
      // visibility depends on the target zoom
      const v2 = this.stopsVisible();
      this.stopTraces.forEach(i => { tr[i].visible = v2; });
    }
    const layout = baseLayout({ margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, uirevision: uirev, mapbox,
      hoverlabel: { bgcolor: '#0B192C', bordercolor: '#0B192C', font: { color: '#F1F5F9', size: 12 } } });
    this.el.querySelector('.skel')?.remove();
    const drawn = Plotly.react(this.el, tr, layout, { ...CONFIG, scrollZoom: true, displayModeBar: 'hover', modeBarButtonsToRemove: [...CONFIG.modeBarButtonsToRemove, 'toImage'] });
    // Bind events and draw the legend right away: if the tile server is unreachable the
    // map library may never report "loaded", but the data layers still work.
    this.traces = tr;
    this.bind(Plotly);
    this.legend();
    // A tile that fails to load rejects the render promise ("Mapbox error."), but the data layers still work.
    // Only real drawing errors may replace the map with the error message.
    const tileError = e => { if (!/mapbox error/i.test(String((e && e.message) || e))) throw e; };
    await Promise.race([drawn.catch(tileError), new Promise(r => setTimeout(r, 8000))]);
  }

  bind(Plotly) {
    if (this.bound) return;
    this.bound = true;
    this.el.on('plotly_click', ev => {
      const p = ev.points && ev.points[0];
      if (!p) return;
      if (p.data.type === 'choroplethmapbox' && p.data.name === 'gem') this.o.onGemeinde && this.o.onGemeinde(p.customdata ? p.customdata[0] : p.location);
      else if (p.customdata && String(p.data.name).startsWith('halt-')) this.o.onHalt && this.o.onHalt(p.customdata[0]);
      else if (p.data.name === 'outline') this.o.onGemeinde && this.o.onGemeinde(p.location);
    });
    this.el.on('plotly_relayout', ev => {
      const z = ev['mapbox.zoom'];
      if (z === undefined) return;
      const before = this.stopsVisible();
      this.zoom = z;
      const after = this.stopsVisible();
      if (before !== after && this.stopTraces.length) Plotly.restyle(this.el, { visible: after }, this.stopTraces);
      this.hint();
    });
  }

  hint() {
    const h = this.wrap.querySelector('.map-hint');
    const show = this.layers.halts && !this.stopsVisible();
    h.hidden = !show;
    if (show) h.innerHTML = `${icon('search', 'sm')} ${t('map.zoomHint')}`;
  }

  legend() {
    const st = this.state || {};
    const day = st.day || 'werktag';
    let h = '';
    if (this.layers.gem && this.geoMissing) {
      h += `<div class="h">${t('map.lg.quote')}</div><div class="src">${t('map.geoMissing')}</div>`;
    } else if (this.layers.gem) {
      h += `<div class="h">${t('map.lg.quote')}</div>${[...QCLASSES].reverse().map(([a, b, c]) => `<div class="cls"><i style="--k:${c}"></i><span>${b > 100 ? `≥ ${a} %` : a === 0 ? `< ${b} %` : `${a} – < ${b} %`}</span></div>`).join('')}<div class="src">${t('map.lg.quoteSrc')}</div>`;
    }
    if (this.layers.halts) {
      h += `<div class="h" style="margin-top:${this.layers.gem ? 8 : 0}px">${day === 'werktag' ? t('map.lg.klasse') : t('map.lg.dep', { day: t(`day.${day}`) })}</div>`;
      h += day === 'werktag'
        ? Object.keys(KLASSEC).filter(k => k !== 'nur_bedarf').map(k => `<div class="li"><span class="sw" style="background:${KLASSEC[k]}"></span>${t(`klasse.${k}`)}</div>`).join('')
        : DAYBINS.map(([k, col]) => `<div class="li"><span class="sw" style="background:${col}"></span>${t(`map.bin.${k}`)}</div>`).join('');
      if (this.layers.rail) h += `<div class="li"><span class="sw" style="background:#fff;border:3px solid ${C.navy}"></span>${t('map.ly.rail')}</div>`;
    }
    if (this.layers.cells) h += `<div class="li" style="margin-top:4px"><span class="sw" style="background:${GAPC()}"></span>${t('map.lg.cells')}</div>`;
    const lg = this.wrap.querySelector('.map-legend');
    if (this.lgOpen === undefined) this.lgOpen = (this.el.clientWidth || 800) >= 640;
    lg.innerHTML = h ? `<button type="button" class="lg-t" aria-expanded="${this.lgOpen}">${t('map.legend')}${icon('chevDown', 'sm')}</button><div class="lg-b"${this.lgOpen ? '' : ' hidden'}>${h}</div>` : '';
    lg.hidden = !h;
    const tg = lg.querySelector('.lg-t');
    if (tg) tg.addEventListener('click', () => { this.lgOpen = !this.lgOpen; tg.setAttribute('aria-expanded', String(this.lgOpen)); lg.querySelector('.lg-b').hidden = !this.lgOpen; });
    this.wrap.querySelector('.map-attr').style.display = this.layers.osm ? '' : 'none';
    this.hint();
  }
}
