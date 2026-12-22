// Datenquellen: origin, publisher, version, licence and use of every dataset.
// Metadata mirrors docs/quellen.md (sources opened and checked on 09.12.2026).
import { esc } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { t } from '../core/i18n.js';
import { card, pageHeader, dtype, callout } from '../core/ui.js';
import { REPO } from '../main.js';

const SRC = [
  { id: 'delfi', dt: 'soll', pub: 'DELFI e.V. (Datenhaltung rms GmbH)', ver: 'Export 05.12.2026 · 21.11.2026–31.03.2027', lic: 'CC BY', url: 'https://www.opendata-oepnv.de/ht/de/organisation/delfi/startseite' },
  { id: 'zensus', dt: 'mess', pub: 'Statistische Ämter des Bundes und der Länder', ver: 'Zensus 2022 (15.05.2022), Version 2 vom 30.09.2024', lic: 'dl-de/by-2-0', url: 'https://www.destatis.de/static/DE/zensus/gitterdaten/Zensus2022_Bevoelkerungszahl.zip' },
  { id: 'vg250', dt: 'mess', pub: 'Bundesamt für Kartographie und Geodäsie (BKG)', ver: 'VG250, Stand 15.05.2022', lic: '© GeoBasis-DE / BKG (2026) (Daten verändert)', provider: 'https://www.bkg.bund.de/', licenceUrl: 'https://www.govdata.de/dl-de/by-2-0', url: 'https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip' },
  { id: 'lfstat', dt: 'mess', pub: 'Bayerisches Landesamt für Statistik', ver: 'Stand 31.12.2025 (A I 2-1 j 2025), Mai 2026', lic: t('qu.licLfstat'), url: 'https://www.statistik.bayern.de/mam/produkte/veroffentlichungen/statistische_berichte/a1210c_202500.pdf' },
  { id: 'leitlinie', dt: 'soll', pub: 'Bayerisches Staatsministerium für Wirtschaft, Verkehr und Technologie', ver: 'Juli 1998, Anhang C', lic: t('qu.licOfficial'), url: 'https://www.bay-landkreistag.de/media/106196/vwi-10062025-weiterentwicklung-der-leitlinie-zur-nahverkehrs.pdf' },
  { id: 'nvp', dt: 'soll', pub: 'gevas humberg & partner im Auftrag der INVG', ver: 'Juni 2017 (Anlage zu V0444/17)', lic: '© gevas humberg & partner', url: 'https://www.ingolstadt.de/sessionnet/getfile.php?id=115337&type=do' },
  { id: 'vgipdf', dt: 'soll', pub: 'Verkehrsverbund Großraum Ingolstadt (VGI)', ver: t('qu.verVgi'), lic: t('qu.licNone'), url: null },
  { id: 'gtfsrt', dt: 'prog', pub: 'GTFS.de (Daten u. a. DELFI e.V.)', ver: t('qu.verGtfsrt'), lic: 'CC BY-SA 4.0', url: 'https://www.gtfs.de/de/realtime/' },
  { id: 'delfirt', dt: 'prog', pub: 'DELFI e.V. über Mobilithek', ver: t('qu.verDelfirt'), lic: 'CC BY-SA', url: 'https://mobilithek.info/offers/858688352316981248' },
  { id: 'osm', dt: 'abg', pub: 'OpenStreetMap-Mitwirkende', ver: t('qu.verOsm'), lic: 'ODbL', url: 'https://www.openstreetmap.org/copyright' },
];

export async function render(root) {
  root.innerHTML = `
    ${pageHeader({ title: t('nav.quellen'), sub: t('qu.sub'), right: `<a class="btn sm" href="${REPO}/blob/main/docs/quellen.md" target="_blank" rel="noopener">${icon('file', 'sm')}${t('qu.full')}</a>` })}
    ${card({ title: t('qu.tbl.t'), sub: t('qu.tbl.s'), bodyCls: 'flush', body: `<div class="tbl-scroll auto"><table class="tbl"><thead><tr>
      <th>${t('qu.col.ds')}</th><th>${t('qu.col.pub')}</th><th>${t('qu.col.ver')}</th><th>${t('qu.col.lic')}</th><th>${t('qu.col.use')}</th><th>${t('me.col.type')}</th></tr></thead><tbody>
      ${SRC.map(s => `<tr><td style="vertical-align:top"><b>${t(`qu.${s.id}`)}</b>${s.url ? `<div><a class="note" href="${esc(s.url)}" target="_blank" rel="noopener">${t('qu.link')} ${icon('external', 'sm')}</a></div>` : ''}</td>
        <td style="vertical-align:top">${esc(s.pub)}</td><td style="vertical-align:top" class="note">${esc(s.ver)}</td><td style="vertical-align:top">${esc(s.lic)}${s.licenceUrl ? `<div><a href="${esc(s.provider)}">BKG</a> · <a href="${esc(s.licenceUrl)}">dl-de/by-2-0</a></div>` : ''}</td>
        <td style="vertical-align:top" class="note">${t(`qu.${s.id}.use`)}</td><td style="vertical-align:top">${dtype(s.dt)}</td></tr>`).join('')}
      </tbody></table></div>` })}
    <div class="grid" style="margin-top:16px">
      <div class="c6">${callout(t('qu.note1'), 'neutral', 'info')}</div>
      <div class="c6">${callout(t('qu.note2'), 'neutral', 'shield')}</div>
      <div class="c12">${callout(t('qu.note3'), 'neutral', 'database')}</div>
    </div>`;
}
