// DataTable: sortable, searchable, keyboard-accessible table with optional
// row selection, CSV export and incremental rendering for long lists.
import { esc, downloadCsv } from './dom.js';
import { icon } from './icons.js';
import { t, fmt, locale } from './i18n.js';
import { empty } from './ui.js';

export class DataTable {
  /**
   * columns: [{ key, label, num, render(row) -> html, value(row) -> sortable/export value, tip, sortable=true }]
   * opts: { rows, rowKey, onRow, selected, search=true, searchKeys, sort:{key,dir}, pageSize=200,
   *         csv: filename, csvExtra: [{ label, value(row) }] (CSV-only columns), height: 'h360'|'h640'|'auto', tools: extra html, dense }
   */
  constructor(el, columns, opts = {}) {
    this.el = el;
    this.cols = columns;
    this.o = { search: true, pageSize: 200, height: '', ...opts };
    this.rows = opts.rows || [];
    this.sort = opts.sort || null;
    this.q = opts.q || '';
    this.limit = this.o.pageSize;
    this.selected = opts.selected || null;
    this.renderShell();
    this.renderBody();
  }

  val(c, r) { return c.value ? c.value(r) : r[c.key]; }

  renderShell() {
    const o = this.o;
    const tools = (o.search || o.csv || o.tools) ? `<div class="tbl-tools">
      ${o.search ? `<label class="search">${icon('search', 'sm')}<span class="sr-only">${t('ui.search')}</span><input class="input" type="search" placeholder="${esc(o.placeholder || t('ui.search'))}" value="${esc(this.q)}"></label>` : ''}
      ${o.tools || ''}
      <span class="cnt" aria-live="polite"></span>
      ${o.csv ? `<button type="button" class="btn sm" data-csv>${icon('download', 'sm')}CSV</button>` : ''}
    </div>` : '';
    this.el.innerHTML = `${tools}<div class="tbl-scroll ${o.height}"><table class="tbl ${o.dense ? 'dense' : ''}"><thead><tr>${this.cols.map((c, i) => {
      const s = c.sortable === false ? '' : `data-sort="${i}" tabindex="0"`;
      return `<th class="${c.num ? 'n' : ''}" ${s} scope="col">${c.label}${c.sortable === false ? '' : '<span class="si" aria-hidden="true"></span>'}</th>`;
    }).join('')}</tr></thead><tbody></tbody></table></div><div class="tbl-more" hidden><button type="button" class="btn sm" data-more></button></div>`;
    this.tbody = this.el.querySelector('tbody');
    const inp = this.el.querySelector('input[type=search]');
    if (inp) inp.addEventListener('input', () => { this.q = inp.value; this.limit = this.o.pageSize; this.renderBody(); this.o.onSearch && this.o.onSearch(this.q); });
    this.el.querySelectorAll('th[data-sort]').forEach(th => {
      const f = () => {
        const i = +th.dataset.sort, c = this.cols[i];
        const dir = this.sort && this.sort.key === c.key ? -this.sort.dir : (c.num ? -1 : 1);
        this.sort = { key: c.key, dir };
        this.renderBody();
      };
      th.addEventListener('click', f);
      th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } });
    });
    this.tbody.addEventListener('click', e => {
      if (e.target.closest('a,button')) return;
      const tr = e.target.closest('tr[data-k]');
      if (tr && this.o.onRow) this.o.onRow(tr.dataset.k);
    });
    this.tbody.addEventListener('keydown', e => {
      const tr = e.target.closest('tr[data-k]');
      if (tr && e.key === 'Enter' && this.o.onRow) this.o.onRow(tr.dataset.k);
    });
    const more = this.el.querySelector('[data-more]');
    more.addEventListener('click', () => { this.limit += this.o.pageSize * 2; this.renderBody(); });
    const csv = this.el.querySelector('[data-csv]');
    if (csv) csv.addEventListener('click', () => this.exportCsv());
  }

  filtered() {
    let rows = this.rows;
    const q = this.q.trim().toLowerCase();
    if (q) {
      const keys = this.o.searchKeys || this.cols.map(c => c.key);
      rows = rows.filter(r => keys.some(k => String(typeof k === 'function' ? k(r) : r[k] ?? '').toLowerCase().includes(q)));
    }
    if (this.sort) {
      const c = this.cols.find(x => x.key === this.sort.key);
      if (c) {
        const coll = new Intl.Collator(locale(), { numeric: true });
        rows = [...rows].sort((a, b) => {
          const x = this.val(c, a), y = this.val(c, b);
          if (x == null && y == null) return 0;
          if (x == null) return 1;
          if (y == null) return -1;
          return (typeof x === 'number' && typeof y === 'number' ? x - y : coll.compare(String(x), String(y))) * this.sort.dir;
        });
      }
    }
    return rows;
  }

  renderBody() {
    const rows = this.filtered();
    this.view = rows;
    const shown = rows.slice(0, this.limit);
    const key = this.o.rowKey;
    const clickable = !!this.o.onRow;
    this.tbody.innerHTML = shown.length ? shown.map(r => {
      const k = key ? r[key] : '';
      return `<tr ${key ? `data-k="${esc(k)}"` : ''} class="${clickable ? 'clickable' : ''} ${this.selected && k === this.selected ? 'sel' : ''}" ${clickable ? 'tabindex="0"' : ''}>${this.cols.map(c =>
        `<td class="${c.num ? 'n' : ''} ${c.cls || ''}">${c.render ? c.render(r) : esc(r[c.key] ?? '–')}</td>`).join('')}</tr>`;
    }).join('') : `<tr><td colspan="${this.cols.length}">${empty(t('ui.noResults'), t('ui.noResultsHint'))}</td></tr>`;
    const cnt = this.el.querySelector('.cnt');
    if (cnt) cnt.textContent = t('ui.rows', { n: fmt(rows.length), total: fmt(this.rows.length) });
    this.el.querySelectorAll('th[data-sort]').forEach(th => {
      const c = this.cols[+th.dataset.sort];
      const active = this.sort && this.sort.key === c.key;
      th.querySelector('.si').textContent = active ? (this.sort.dir > 0 ? '▲' : '▼') : '';
      if (active) th.setAttribute('aria-sort', this.sort.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
    });
    const more = this.el.querySelector('.tbl-more');
    more.hidden = rows.length <= this.limit;
    more.querySelector('button').textContent = t('ui.showMore', { n: fmt(Math.min(this.o.pageSize * 2, rows.length - this.limit)), rest: fmt(rows.length - this.limit) });
  }

  setRows(rows) { this.rows = rows; this.limit = this.o.pageSize; this.renderBody(); }
  setSelected(k, scroll = false) {
    this.selected = k;
    this.tbody.querySelectorAll('tr.sel').forEach(tr => tr.classList.remove('sel'));
    if (k === null || k === undefined) return;
    const tr = [...this.tbody.querySelectorAll('tr[data-k]')].find(x => x.dataset.k === String(k));
    if (tr) { tr.classList.add('sel'); if (scroll) tr.scrollIntoView({ block: 'nearest' }); }
  }

  exportCsv() {
    // csvExtra: columns that only appear in the exported file (e.g. comparison type, quality state)
    const cols = this.cols.filter(c => c.csv !== false).concat(this.o.csvExtra || []);
    downloadCsv(this.o.csv, cols.map(c => c.csvLabel || c.label.replace(/<[^>]+>/g, '')), this.view.map(r => cols.map(c => {
      const v = c.csvValue ? c.csvValue(r) : this.val(c, r);
      return typeof v === 'number' ? String(v).replace('.', locale() === 'de-DE' ? ',' : '.') : v;
    })));
  }
}
