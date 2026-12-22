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
   *         csv: filename, csvExtra: [{ label, value(row) }] (CSV-only columns), height: 'h360'|'h640'|'auto', tools: extra html, dense,
   *         onSort({ key, dir }) after a sort by the user, csvOrder: [keys] column order of the CSV when the shown order varies }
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
        if (this.o.onSort) this.o.onSort(this.sort);
      };
      th.addEventListener('click', f);
      th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } });
    });
    this.tbody.addEventListener('click', e => {
      if (e.target.closest('a,button')) return;
      const tr = e.target.closest('tr[data-k]');
      if (tr && this.o.onRow) this.o.onRow(tr.dataset.k);
    });
    // Roving tabindex: the table body is one tab stop. Clickable rows are the stops themselves;
    // otherwise the links and buttons in the cells are, one per table. Arrow up/down move a row.
    this.tbody.addEventListener('focusin', e => { if (this.items().includes(e.target)) this.rove(e.target); });
    this.tbody.addEventListener('keydown', e => {
      const items = this.items();
      if (!items.includes(e.target)) return;
      const move = { Home: 'first', End: 'last', ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (move !== undefined) {
        e.preventDefault();
        const target = this.step(e.target, move, items);
        if (target) { this.rove(target); target.focus(); }
        return;
      }
      if (e.key === 'Enter' && this.o.onRow && e.target.matches('tr[data-k]')) this.o.onRow(e.target.dataset.k);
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
    const focused = clickable && this.tbody.contains(document.activeElement) ? document.activeElement.closest('tr[data-k]')?.dataset.k : undefined;
    this.tbody.innerHTML = shown.length ? shown.map(r => {
      const k = key ? r[key] : '';
      return `<tr ${key ? `data-k="${esc(k)}"` : ''} class="${clickable ? 'clickable' : ''} ${this.selected && k === this.selected ? 'sel' : ''}" ${clickable ? `tabindex="-1" aria-selected="${!!this.selected && k === this.selected}"` : ''}>${this.cols.map(c =>
        `<td class="${c.num ? 'n' : ''} ${c.cls || ''}">${c.render ? c.render(r) : esc(r[c.key] ?? '–')}</td>`).join('')}</tr>`;
    }).join('') : `<tr><td colspan="${this.cols.length}">${empty(t('ui.noResults'), t('ui.noResultsHint'))}</td></tr>`;
    // after search, sort or "show more": keep exactly one tab stop, and keep focus on the same row if it is still shown
    const back = focused !== undefined && this.row(focused);
    this.rove(back || null);
    if (back) back.focus({ preventScroll: true });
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

  row(k) { return k === null || k === undefined ? null : [...this.tbody.querySelectorAll('tr[data-k]')].find(x => x.dataset.k === String(k)) || null; }
  // Keyboard stops in the body: clickable rows, or else the links and buttons in the cells.
  items() {
    return this.o.onRow ? [...this.tbody.querySelectorAll('tr[data-k]')]
      : [...this.tbody.querySelectorAll('a[href],button')].filter(x => !x.disabled);
  }
  // Same position in the previous/next row (rows without a stop are skipped), or the first/last stop.
  step(from, move, items = this.items()) {
    if (move === 'first') return items[0];
    if (move === 'last') return items.at(-1);
    if (this.o.onRow) return items[items.indexOf(from) + move] || null;
    const rows = [...this.tbody.rows];
    const tr = from.closest('tr');
    const pos = [...tr.querySelectorAll('a[href],button')].indexOf(from);
    for (let i = rows.indexOf(tr) + move; i >= 0 && i < rows.length; i += move) {
      const own = items.filter(x => rows[i].contains(x));
      if (own.length) return own[Math.min(pos, own.length - 1)];
    }
    return null;
  }
  // Make one stop the table body's only tab stop: the given one, else the focused, selected, last active or first.
  rove(to) {
    const items = this.items();
    if (!items.length) return;
    const cur = items.find(x => x === document.activeElement);
    const last = this.active && items.find(x => this.keyOf(x) === this.active);
    const pick = to || cur || (this.o.onRow && this.row(this.selected)) || last || items[0];
    this.active = this.keyOf(pick);
    items.forEach(x => { x.tabIndex = x === pick ? 0 : -1; });
  }
  keyOf(x) {
    const tr = x.closest('tr');
    return x === tr ? tr.dataset.k : `${tr.dataset.k ?? tr.sectionRowIndex}|${[...tr.querySelectorAll('a[href],button')].indexOf(x)}`;
  }

  setRows(rows) { this.rows = rows; this.limit = this.o.pageSize; this.renderBody(); }
  setSelected(k, scroll = false) {
    this.selected = k;
    this.tbody.querySelectorAll('tr.sel').forEach(tr => tr.classList.remove('sel'));
    if (this.o.onRow) this.tbody.querySelectorAll('tr[aria-selected="true"]').forEach(tr => tr.setAttribute('aria-selected', 'false'));
    const tr = this.row(k);
    if (tr) {
      tr.classList.add('sel');
      if (this.o.onRow) tr.setAttribute('aria-selected', 'true');
      if (scroll) tr.scrollIntoView({ block: 'nearest' });
    }
    this.rove();
  }

  exportCsv() {
    // csvExtra: columns that only appear in the exported file (e.g. comparison type, quality state)
    // csvOrder: the file keeps one column order even when the shown order changes (e.g. with the day type)
    const order = this.o.csvOrder;
    const shown = order ? [...this.cols].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) : this.cols;
    const cols = shown.filter(c => c.csv !== false).concat(this.o.csvExtra || []);
    downloadCsv(this.o.csv, cols.map(c => c.csvLabel || c.label.replace(/<[^>]+>/g, '')), this.view.map(r => cols.map(c => {
      const v = c.csvValue ? c.csvValue(r) : this.val(c, r);
      return typeof v === 'number' ? String(v).replace('.', locale() === 'de-DE' ? ',' : '.') : v;
    })));
  }
}
