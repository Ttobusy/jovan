// Parts shared by the vendor and admin dashboards: dates, totals, number cards,
// the line chart and ranked bars. All colours come from the visitor's palette.
import { escapeHtml } from './ui.js';
import { formatNaira } from './money.js';

const lagos = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayKey = (d) => lagos.format(new Date(d));
export const count = (n) => Number(n || 0).toLocaleString('en-NG');
export const naira = (n) => formatNaira(Math.round(n || 0));
const shortNaira = (kobo) => {
  const n = kobo / 100;
  return `₦${n >= 1e6 ? `${+(n / 1e6).toFixed(1)}m` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : Math.round(n)}`;
};
const prettyDay = (key, long) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-NG', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });

/** The chosen days and the same number of days before them, oldest first. */
export function periods(days) {
  const noon = new Date(`${dayKey(Date.now())}T12:00:00Z`).getTime();
  const at = (back) => new Date(noon - back * 864e5).toISOString().slice(0, 10);
  return { now: Array.from({ length: days }, (_, i) => at(days - 1 - i)), before: Array.from({ length: days }, (_, i) => at(2 * days - 1 - i)) };
}
/** Midnight in Lagos at the start of a day, for database filters. */
export const startOf = (key) => new Date(`${key}T00:00:00+01:00`).toISOString();

/** Adds value(row) into the day it happened. */
export function perDay(keys, rows, when, value) {
  const m = new Map(keys.map((k) => [k, 0]));
  for (const r of rows) { const k = dayKey(when(r)); if (m.has(k)) m.set(k, m.get(k) + value(r)); }
  return keys.map((k) => m.get(k));
}
export const total = (list) => list.reduce((n, x) => n + x, 0);

/** Reads every row, a thousand at a time. query() must return a fresh query. */
export async function readAll(query, max = 20000) {
  const rows = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  return rows;
}

export function ago(when) {
  const s = Math.max(0, (Date.now() - new Date(when)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  const d = Math.floor(s / 86400);
  return d < 30 ? `${d} day${d === 1 ? '' : 's'} ago` : prettyDay(dayKey(when));
}

function spark(values) {
  if (!values || values.length < 2 || !values.some(Boolean)) return '';
  const max = Math.max(...values), step = 100 / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(26 - (v / max) * 22).toFixed(1)}`).join(' ');
  return `<svg class="kpi-spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,28 ${pts} 100,28"/><polyline points="${pts}"/></svg>`;
}
/** A number card. before is the previous period's number, or null when there is none to compare. */
export function kpi({ label, value, now = null, before = null, line, note, href, days }) {
  let change = '';
  if (now !== null && before) {
    const pct = Math.round(((now - before) / before) * 100);
    change = `<em class="kpi-change ${pct > 0 ? 'is-up' : pct < 0 ? 'is-down' : ''}">${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${Math.abs(pct)}%<span class="sr-only"> ${pct >= 0 ? 'up' : 'down'}</span></em> <small>vs the ${days === 1 ? 'day' : `${days} days`} before</small>`;
  } else if (note) change = `<small>${escapeHtml(note)}</small>`;
  const tag = href ? 'a' : 'div';
  return `<${tag} class="kpi"${href ? ` href="${href}"` : ''}><span>${escapeHtml(label)}</span><strong>${value}</strong><div class="kpi-foot">${change || '<small>&nbsp;</small>'}</div>${spark(line)}</${tag}>`;
}

export const rangePicker = (days) => `<div class="seg" role="group" aria-label="Period">${[7, 30, 90].map((d) => `<button type="button" data-days="${d}" aria-pressed="${d === days}">${d} days</button>`).join('')}</div>`;

/** Ranked bars: [{name, n, href?}] */
export function bars(list, { format = count, empty = 'Nothing yet.', share = false } = {}) {
  if (!list?.length) return `<p class="small muted mb-0">${escapeHtml(empty)}</p>`;
  const max = Math.max(...list.map((x) => x.n), 1), all = total(list.map((x) => x.n)) || 1;
  return `<ul class="rank">${list.map((x) => `<li><span class="rank-name">${x.href ? `<a href="${x.href}">${escapeHtml(x.name)}</a>` : escapeHtml(x.name)}</span><span class="rank-n">${format(x.n)}${share ? ` <small>${Math.round((x.n / all) * 100)}%</small>` : ''}</span><i style="--w:${Math.max(1, (x.n / max) * 100).toFixed(1)}%"></i></li>`).join('')}</ul>`;
}

/** A list of jobs waiting: [{n, text or [one, many], href, urgent?}] */
export const todo = (list, done) => {
  const open = list.filter((x) => x.n);
  if (!open.length) return `<p class="todo-clear"><b aria-hidden="true">✓</b>${escapeHtml(done)}</p>`;
  return `<ul class="todo">${open.map((x) => `<li><a href="${x.href}"${x.urgent ? ' class="is-urgent"' : ''}><b>${x.n === true ? '!' : count(x.n)}</b><span>${escapeHtml(Array.isArray(x.text) ? x.text[x.n === 1 ? 0 : 1] : x.text)}</span></a></li>`).join('')}</ul>`;
};

/** One measure over time against the period before it. */
export function lineChart(box, { days, before, values, previous, money = false, label }) {
  const show = money ? naira : count, axis = money ? shortNaira : count;
  const draw = () => {
    const W = Math.max(280, box.clientWidth), H = W < 520 ? 200 : W < 680 ? 260 : 330, L = money ? 52 : 38, R = 10, T = 12, B = 26;
    const top = Math.max(...values, ...(previous || []), 0);
    const unit = money ? 100 : 1, rough = Math.max(top / unit, 4) / 4, p = 10 ** Math.floor(Math.log10(rough));
    const step = Math.max(money ? 1 : 1, [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= rough && (money || Number.isInteger(k)))) * unit;
    const max = step * 4;
    const x = (i) => L + (i / Math.max(1, values.length - 1)) * (W - L - R), y = (v) => T + (1 - v / max) * (H - T - B);
    const path = (vs) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const every = Math.ceil(values.length / (W < 520 ? 4 : 7));
    box.innerHTML = `
      <div class="chart-key"><span><i></i>This period <b>${show(total(values))}</b></span>${previous ? `<span class="was"><i></i>Period before <b>${show(total(previous))}</b></span>` : ''}</div>
      <div class="chart-plot" tabindex="0" role="img" aria-label="${escapeHtml(label)} per day. Total ${show(total(values))}. Use the arrow keys to read each day.">
        <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
          ${[0, 1, 2, 3, 4].map((k) => `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y(step * k)}" y2="${y(step * k)}"/><text x="${L - 8}" y="${y(step * k) + 4}" text-anchor="end">${axis(step * k)}</text>`).join('')}
          ${days.map((d, i) => ((values.length - 1 - i) % every === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === values.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}">${prettyDay(d)}</text>` : '')).join('')}
          ${previous ? `<path class="line-was" d="${path(previous)}"/>` : ''}
          <path class="line-area" d="${path(values)}L${x(values.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z"/><path class="line-now" d="${path(values)}"/>
          <g class="chart-mark" hidden><line y1="${T}" y2="${H - B}"/><circle r="5"/></g>
        </svg><div class="chart-tip" hidden></div>
      </div>
      <details class="chart-table"><summary>See the numbers</summary><div class="table-wrap"><table class="data"><thead><tr><th>Day</th><th class="num">${escapeHtml(label)}</th>${previous ? '<th class="num">Period before</th>' : ''}</tr></thead><tbody>${days.map((d, i) => `<tr><td>${prettyDay(d, true)}</td><td class="num">${show(values[i])}</td>${previous ? `<td class="num">${show(previous[i])}</td>` : ''}</tr>`).reverse().join('')}</tbody></table></div></details>`;
    const plot = box.querySelector('.chart-plot'), tip = box.querySelector('.chart-tip'), mark = box.querySelector('.chart-mark');
    let at = values.length - 1;
    const point = (i) => {
      at = Math.min(values.length - 1, Math.max(0, i));
      mark.removeAttribute('hidden'); tip.hidden = false;
      mark.setAttribute('transform', `translate(${x(at)} 0)`); mark.querySelector('circle').setAttribute('cy', y(values[at]));
      tip.innerHTML = `<span>${prettyDay(days[at], true)}</span><strong>${show(values[at])}</strong>${previous ? `<small>${show(previous[at])} on ${prettyDay(before[at])}</small>` : ''}`;
      tip.style.left = `${Math.min(W - tip.offsetWidth - 4, Math.max(4, x(at) + (x(at) > W / 2 ? -tip.offsetWidth - 12 : 12)))}px`;
      plot.setAttribute('aria-label', `${prettyDay(days[at], true)}: ${show(values[at])}`);
    };
    const hide = () => { mark.setAttribute('hidden', ''); tip.hidden = true; };
    plot.addEventListener('pointermove', (e) => point(Math.round(((e.clientX - plot.getBoundingClientRect().left - L) / (W - L - R)) * (values.length - 1))));
    plot.addEventListener('pointerleave', hide); plot.addEventListener('blur', hide);
    plot.addEventListener('focus', () => { if (plot.matches(':focus-visible')) point(at); });
    plot.addEventListener('keydown', (e) => { const go = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (go) { e.preventDefault(); point(at + go); } });
  };
  box._watch?.disconnect();
  let width = 0;
  box._watch = new ResizeObserver(() => { if (Math.abs(box.clientWidth - width) > 4) { width = box.clientWidth; draw(); } });
  box._watch.observe(box); width = box.clientWidth; draw();
}

/** Chart with a row of measures to switch between. */
export function chartCard(card, measures, base) {
  const pick = card.dataset.pick && measures.some((m) => m.id === card.dataset.pick) ? card.dataset.pick : measures[0].id;
  card.innerHTML = `<div class="biz-head"><h2>Over time</h2><div class="seg" role="group" aria-label="Show">${measures.map((m) => `<button type="button" data-measure="${m.id}" aria-pressed="${m.id === pick}">${escapeHtml(m.label)}</button>`).join('')}</div></div><div class="chart-box"></div>`;
  const show = (id) => { card.dataset.pick = id; card.querySelectorAll('[data-measure]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.measure === id))); lineChart(card.querySelector('.chart-box'), { ...base, ...measures.find((m) => m.id === id) }); };
  card.querySelectorAll('[data-measure]').forEach((b) => b.addEventListener('click', () => show(b.dataset.measure)));
  show(pick);
}

const SOURCE = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', x: 'X', google: 'Google', link: 'Your shared link', jovan: 'JOVAN pages', website: 'Other websites', direct: 'Opened directly' };
const DEVICE = { phone: 'Phone', tablet: 'Tablet', computer: 'Computer' };
export const sourceName = (s) => SOURCE[s] || 'Other';
export const deviceName = (d) => DEVICE[d] || 'Other';
export const named = (list, name) => (list || []).map((x) => ({ ...x, name: name(x.name) }));

/** Visits per day for both periods, or null while the counter is not switched on. */
export function visits(traffic, p) {
  if (!traffic) return null;
  const by = new Map((traffic.days || []).map((x) => [x.d, x]));
  const read = (keys, f) => keys.map((k) => Number(by.get(k)?.[f] || 0));
  // Compare only when the counter was already running for the whole period before.
  const whole = traffic.since && dayKey(traffic.since) <= p.before[0];
  return { now: read(p.now, 'visitors'), before: whole ? read(p.before, 'visitors') : null, views: read(p.now, 'views') };
}
