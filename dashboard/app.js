(function () {
const snapshot = window.__SNAPSHOT__;
const engine = window.EmberValuation;
if (!snapshot || !engine) return;
const radar = engine.buildRadarFromSnapshot(snapshot);
const state = {
tab: 'pre',
search: '',
category: '',
chain: '',
tier: 'all',
growingOnly: false,
sort: 'rank',
sortDir: 'asc',
selectedSlug: radar.entries[0] ? radar.entries[0].slug : '',
deepMode: false,
};
const els = {
subtitle: document.getElementById('subtitle'),
kpis: document.getElementById('kpis'),
tabPre: document.getElementById('tab-pre'),
tabSep: document.getElementById('tab-sep'),
tabModel: document.getElementById('tab-model'),
controlsBar: document.getElementById('controls-bar'),
filterBanner: document.getElementById('filter-banner'),
chartStrip: document.getElementById('chart-strip'),
mainWorkspace: document.getElementById('main-workspace'),
deepView: document.getElementById('deep-view'),
modelView: document.getElementById('model-view'),
search: document.getElementById('search-input'),
cat: document.getElementById('cat-select'),
chain: document.getElementById('chain-select'),
tierPills: document.getElementById('tier-pills'),
growingBtn: document.getElementById('growing-btn'),
sort: document.getElementById('sort-select'),
reset: document.getElementById('reset-btn'),
resultCount: document.getElementById('result-count'),
thead: document.getElementById('table-head'),
tbody: document.getElementById('table-body'),
tableFoot: document.getElementById('table-foot'),
detail: document.getElementById('detail-panel'),
};
function fmtUsd(n) {
if (n === null || n === undefined) return '—';
const abs = Math.abs(n);
const sign = n < 0 ? '-' : '';
if (abs >= 1e9) return sign + '$' + (abs / 1e9).toFixed(2) + 'B';
if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(2) + 'M';
if (abs >= 1e3) return sign + '$' + (abs / 1e3).toFixed(1) + 'K';
return sign + '$' + Math.round(abs);
}
function fmtDelta(n) {
return (n > 0 ? '+' : '') + fmtUsd(n);
}
function fmtPct(v) {
if (v === null || v === undefined) return '—';
return (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
}
function esc(str) {
return String(str)
.replace(/&/g, '&amp;')
.replace(/</g, '&lt;')
.replace(/>/g, '&gt;')
.replace(/"/g, '&quot;');
}
function populateSelectors() {
const cats = new Set();
const chains = new Set();
for (const e of radar.entries) {
cats.add(e.category);
for (const c of e.chains) chains.add(c);
}
for (const c of [...cats].sort()) {
const opt = document.createElement('option');
opt.value = c;
opt.textContent = c;
els.cat.appendChild(opt);
}
for (const ch of [...chains].sort()) {
const opt = document.createElement('option');
opt.value = ch;
opt.textContent = ch;
els.chain.appendChild(opt);
}
}
function renderKpis(compact) {
const totalImplied = radar.entries.reduce((acc, e) => acc + e.implied_value_usd, 0);
els.subtitle.textContent =
`Snapshot ${radar.as_of} · ${radar.total_protocols}/${radar.total_protocols} DefiLlama protocols classified · Watchlist floor ${fmtUsd(radar.floor_usd)}`;
els.tabPre.textContent = `Pre-Token Radar (${radar.entries.length})`;
els.tabSep.textContent = `Live & Excluded (${radar.separated.length})`;
if (compact) {
els.kpis.className = 'kpis compact';
els.kpis.innerHTML =
`<span><strong>Global Context:</strong> ${radar.entries.length} pre-token (${radar.watchlist_count} Watchlist / ${radar.early_count} Extended) · ${radar.separated.length} separated</span>` +
`<span>Aggregate Implied Mcap: <strong style="color:var(--amber)">${fmtUsd(totalImplied)}</strong> · Prior: <strong>${radar.global_multiple.toFixed(2)}x</strong> (${radar.live_comps_count} comps)</span>`;
return;
}
els.kpis.className = 'kpis';
const cards = [
{
label: 'Pre-Token Ranked (Global)',
val: `${radar.entries.length}`,
sub: `<strong>${radar.watchlist_count}/${snapshot.watchlist.length}</strong> Watchlist · ${radar.early_count} Extended`,
},
{
label: 'Separated Live / Derivatives',
val: `${radar.separated.length}`,
sub: `${radar.live_count} Live Tokens · ${radar.excluded_count} Wrapped/CEX/Bridges`,
},
{
label: 'Aggregate Implied Mcap',
val: fmtUsd(totalImplied),
sub: `Top #1: ${radar.entries[0] ? esc(radar.entries[0].name) : '—'} (${fmtUsd(radar.entries[0]?.implied_value_usd)})`,
},
{
label: 'Calibrated Base Multiple',
val: `${radar.global_multiple.toFixed(2)}x`,
sub: `Median MCap/TVL across ${radar.live_comps_count} live comps`,
},
];
els.kpis.innerHTML = cards
.map(
(c) =>
`<div class="kpi-card"><div class="kpi-label">${esc(c.label)}</div>` +
`<div class="kpi-val">${esc(c.val)}</div><div class="kpi-sub">${c.sub}</div></div>`,
)
.join('');
}
function filteredPreEntries() {
const q = state.search.trim().toLowerCase();
const list = radar.entries.filter((e) => {
if (state.tier === 'watchlist' && !e.watchlist) return false;
if (state.tier === 'early' && e.watchlist) return false;
if (state.growingOnly && (e.change_7d === null || e.change_7d < 5)) return false;
if (state.category && e.category !== state.category) return false;
if (state.chain && !e.chains.includes(state.chain)) return false;
if (q) {
const hay = `${e.name} ${e.slug} ${e.category} ${e.chains.join(' ')}`.toLowerCase();
if (!hay.includes(q)) return false;
}
return true;
});
const dir = state.sortDir === 'asc' ? 1 : -1;
list.sort((a, b) => {
if (state.sort === 'tvl') return dir * (a.tvl_usd - b.tvl_usd);
if (state.sort === 'growth') return dir * ((a.change_7d ?? -999) - (b.change_7d ?? -999));
if (state.sort === 'tenure') return dir * (a.days_live - b.days_live);
if (state.sort === 'farm') return dir * (a.farm_score - b.farm_score);
return dir * (a.rank - b.rank);
});
return list;
}
function filteredSeparatedEntries() {
const q = state.search.trim().toLowerCase();
return radar.separated.filter((s) => {
if (state.category && s.category !== state.category) return false;
if (state.chain && !s.chains.includes(state.chain)) return false;
if (q) {
const hay = `${s.name} ${s.slug} ${s.reason} ${s.chains.join(' ')}`.toLowerCase();
if (!hay.includes(q)) return false;
}
return true;
});
}
function renderFilterBanner(rows) {
const isFiltered = state.tier !== 'all' || state.growingOnly || state.category || state.chain || state.search.trim() || state.sort !== 'rank';
if (state.tab !== 'pre' || !isFiltered) {
els.filterBanner.classList.add('hidden');
return;
}
const subsetVal = rows.reduce((s, r) => s + r.implied_value_usd, 0);
const parts = [];
if (state.tier !== 'all') parts.push(`Tier: ${state.tier === 'watchlist' ? 'Watchlist ($50M+)' : 'Extended'}`);
if (state.growingOnly) parts.push('Momentum: +5% 7d');
if (state.category) parts.push(`Category: ${state.category}`);
if (state.chain) parts.push(`Chain: ${state.chain}`);
if (state.search.trim()) parts.push(`"${state.search.trim()}"`);
if (state.sort !== 'rank') parts.push(`Sort: ${state.sort} ${state.sortDir}`);
els.filterBanner.classList.remove('hidden');
els.filterBanner.innerHTML =
`<span><strong>Filtered Subset:</strong> ${esc(parts.join(' · '))}</span>` +
`<span><strong>${rows.length}</strong> of ${radar.entries.length} protocols · Subset Implied Mcap: <strong>${fmtUsd(subsetVal)}</strong></span>`;
}
function renderCategoryStrip(rows) {
if (state.tab !== 'pre' || state.deepMode) {
els.chartStrip.classList.add('hidden');
return;
}
els.chartStrip.classList.remove('hidden');
const byCat = new Map();
for (const r of rows) {
byCat.set(r.category, (byCat.get(r.category) || 0) + r.implied_value_usd);
}
const sortedCats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
const topCats = sortedCats.slice(0, 6);
const maxVal = topCats[0] ? Math.sqrt(topCats[0][1]) : 1;
const cards = topCats
.map(([cat, val], idx) => {
const pct = Math.max(8, Math.round((Math.sqrt(val) / maxVal) * 100));
const info = radar.category_multiples[cat];
const mult = info ? info.shrunk : radar.global_multiple;
const nTxt = info ? `n=${info.count}` : 'prior';
const fill = idx === 0 ? '#f59e0b' : '#38bdf8';
return `<div class="cat-item">` +
`<div class="cat-top"><span class="cat-name" title="${esc(cat)}">${esc(cat)}</span>` +
`<span class="cat-val">${fmtUsd(val)} · ${mult.toFixed(2)}x (${nTxt})</span></div>` +
`<svg viewBox="0 0 180 5" width="100%" height="5" xmlns="http://www.w3.org/2000/svg">` +
`<rect x="0" y="0" width="180" height="5" rx="2.5" fill="#121923" stroke="#223044"/>` +
`<rect x="0" y="0" width="${Math.round(pct * 1.8)}" height="5" rx="2.5" fill="${fill}"/>` +
`</svg></div>`;
})
.join('');
// Calibrated log-scale scatter with real ticks, gridlines & prior line
const xMin = Math.log10(4e6), xMax = Math.log10(5e9);
const yMin = Math.log10(8e5), yMax = Math.log10(2.8e9);
const xL = 36, xR = 450, yT = 8, yB = 72;
const mapX = (v) => xL + ((Math.log10(Math.max(4e6, v)) - xMin) / (xMax - xMin)) * (xR - xL);
const mapY = (v) => yB - ((Math.log10(Math.max(8e5, v)) - yMin) / (yMax - yMin)) * (yB - yT);
const xTicks = [[5e6, '$5M'], [25e6, '$25M'], [1e8, '$100M'], [5e8, '$500M'], [2.5e9, '$2.5B']];
const yTicks = [[1e6, '$1M'], [1e7, '$10M'], [1e8, '$100M'], [1e9, '$1B']];
const grid =
xTicks.map(([v, lbl]) => {
const x = mapX(v).toFixed(1);
return `<line x1="${x}" y1="${yT}" x2="${x}" y2="${yB}" stroke="#1a2433" stroke-width="1"/>` +
`<text x="${x}" y="83" text-anchor="middle" fill="#64748b" font-size="8">${lbl}</text>`;
}).join('') +
yTicks.map(([v, lbl]) => {
const y = mapY(v).toFixed(1);
return `<line x1="${xL}" y1="${y}" x2="${xR}" y2="${y}" stroke="#1a2433" stroke-width="1"/>` +
`<text x="${xL - 4}" y="${Number(y) + 3}" text-anchor="end" fill="#64748b" font-size="8">${lbl}</text>`;
}).join('');
const p1x = mapX(5e6), p1y = mapY(5e6 * radar.global_multiple);
const p2x = mapX(3.5e9), p2y = mapY(3.5e9 * radar.global_multiple);
const pMidX = mapX(2.8e7), pMidY = mapY(2.8e7 * radar.global_multiple) - 5;
const dots = rows
.slice(0, 140)
.slice()
.sort((a, b) => (a.slug === state.selectedSlug ? 1 : b.slug === state.selectedSlug ? -1 : 0))
.map((r) => {
const cx = mapX(r.tvl_usd), cy = mapY(r.implied_value_usd);
const isSel = r.slug === state.selectedSlug;
const col = isSel ? '#f59e0b' : r.watchlist ? '#10b981' : '#38bdf8';
const rad = isSel ? 4.5 : r.rank <= 8 ? 2.8 : 2.0;
const ring = isSel ? ' stroke="#fff" stroke-width="1"' : '';
return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad}" fill="${col}" fill-opacity="${isSel ? 1 : 0.78}"${ring}/>`;
}).join('');
const placed = [];
const calloutRows = [rows.find((r) => r.slug === state.selectedSlug), ...rows.slice(0, 8)].filter(Boolean);
const seenCallout = new Set();
const labels = calloutRows.map((r) => {
if (seenCallout.has(r.slug)) return '';
seenCallout.add(r.slug);
const cx = mapX(r.tvl_usd), cy = mapY(r.implied_value_usd);
const lx = cx > 345 ? cx - 6 : cx + 6;
const anchor = cx > 345 ? 'end' : 'start';
const ly = Math.min(yB - 3, Math.max(yT + 8, cy < 20 ? cy + 10 : cy - 4));
if (placed.some((q) => Math.abs(q.x - lx) < 68 && Math.abs(q.y - ly) < 12)) return '';
if (placed.length >= 3) return '';
placed.push({ x: lx, y: ly });
const col = r.slug === state.selectedSlug ? '#fbbf24' : '#cbd5e1';
return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="${col}" font-size="8.5" font-weight="600">${esc(r.name.split(' ')[0])}</text>`;
}).join('');
const extraCats = sortedCats.length > 6 ? ` · Top 6 of ${sortedCats.length} categories` : '';
els.chartStrip.innerHTML =
`<div class="chart-strip-head"><strong>Top Categories &amp; Log Valuation Map (${rows.length} protocols${extraCats})</strong>` +
`<span>Model: TVL × Bayesian Cat Multiple × 7d Momentum × Tenure × Chains × Scale</span></div>` +
`<div class="strip-split">` +
`<div class="cat-grid">${cards}</div>` +
`<div class="scatter-card">` +
`<div class="scatter-head"><span>Log TVL (X) vs Implied Mcap (Y)</span><span><span style="color:#10b981">● Watchlist</span> · <span style="color:#38bdf8">● Extended</span> · <span style="color:#f59e0b">● Selected</span></span></div>` +
`<svg viewBox="0 0 460 88" width="100%" height="88" xmlns="http://www.w3.org/2000/svg">` +
`${grid}` +
`<line x1="${xL}" y1="${yB}" x2="${xR}" y2="${yB}" stroke="#2b3a52" stroke-width="1"/>` +
`<line x1="${xL}" y1="${yT}" x2="${xL}" y2="${yB}" stroke="#2b3a52" stroke-width="1"/>` +
`<line x1="${p1x.toFixed(1)}" y1="${p1y.toFixed(1)}" x2="${p2x.toFixed(1)}" y2="${p2y.toFixed(1)}" stroke="#475569" stroke-dasharray="3 3" stroke-width="1"/>` +
`<text x="${pMidX.toFixed(1)}" y="${pMidY.toFixed(1)}" text-anchor="start" fill="#64748b" font-size="8">${radar.global_multiple.toFixed(2)}x prior</text>` +
`${dots}${labels}</svg></div></div>`;
}
function stepCardHtml(st, idx) {
const meta = engine.parseStepMeta(st);
return `<li class="step-item">` +
`<div><span class="step-num">0${idx + 1}.</span>${esc(meta.cleanText)}</div>` +
`<div class="step-tags"><span class="stag cost">Cost: ${esc(meta.cost)}</span><span class="stag time">Duration: ${esc(meta.time)}</span></div>` +
`</li>`;
}
function renderDetailPanel(entry) {
if (!entry) {
els.detail.innerHTML = `<div class="psub">Select any protocol row to inspect valuation breakdown and farm steps.</div>`;
return;
}
const multPct = entry.change_7d === null ? '0.0%' : fmtPct(entry.change_7d);
const chgClass = entry.change_7d === null ? '' : entry.change_7d >= 0 ? 'pos' : 'neg';
const chainPreview = entry.chains.length > 2
? `${entry.chains.slice(0, 2).join(', ')} +${entry.chains.length - 2}`
: entry.chains.join(', ');
const compWord = entry.comps_count === 1 ? 'comp' : 'comps';
const chainWord = entry.chains.length === 1 ? 'chain' : 'chains';
els.detail.innerHTML = `
<div class="detail-head">
<div>
<span class="badge ${entry.watchlist ? 'b-watch' : 'b-early'}" title="${esc(entry.tier_reason)}">
${entry.watchlist ? 'WATCHLIST ($50M+)' : 'EXTENDED RADAR'} · RANK #${entry.rank}
</span>
<h2>${esc(entry.name)}</h2>
<div class="psub">${esc(entry.category)} · ${esc(chainPreview)}</div>
<div class="psub">${esc(entry.tier_reason)}</div>
</div>
<div class="detail-val">
<div class="lbl">Implied Launch Mcap</div>
<div class="big">${fmtUsd(entry.implied_value_usd)}</div>
<div class="psub">Band: ${fmtUsd(entry.low_usd)} – ${fmtUsd(entry.high_usd)}</div>
</div>
</div>
<div class="metric-grid">
<div class="m-box"><div class="k">Protocol TVL</div><div class="v">${fmtUsd(entry.tvl_usd)}</div></div>
<div class="m-box"><div class="k">7d TVL Change</div><div class="v ${chgClass}">${multPct}</div></div>
<div class="m-box"><div class="k">Tokenless Tenure</div><div class="v">${entry.days_live} days</div></div>
<div class="m-box"><div class="k">Est. Gas &amp; Ticket</div><div class="v">${esc(entry.est_cost_usd)}</div></div>
<div class="m-box"><div class="k">Target Horizon</div><div class="v">${esc(entry.est_duration)}</div></div>
<div class="m-box"><div class="k">Farm Conviction</div><div class="v">${entry.farm_score}/100</div></div>
</div>
<div class="formula-box">
<div class="formula-row"><span>Category Base (${entry.comps_count} ${compWord}, shrunk k=6)</span><strong>${entry.cat_multiple.toFixed(3)}x TVL</strong></div>
<div class="formula-row"><span>7-Day Momentum Factor</span><strong>${entry.momentum_mult.toFixed(3)}x</strong></div>
<div class="formula-row"><span>Tokenless Maturity Factor</span><strong>${entry.tenure_mult.toFixed(3)}x</strong></div>
<div class="formula-row"><span>Multi-Chain Footprint (${entry.chains.length} ${chainWord})</span><strong>${entry.chain_mult.toFixed(3)}x</strong></div>
<div class="formula-row"><span>Scale &amp; Tier Adj.</span><strong>${entry.scale_tier_mult.toFixed(3)}x</strong></div>
</div>
<div>
<div class="steps-title">
<span>Actionable Farm Plan (${entry.farm_steps.length} Steps)</span>
<button id="open-deep-btn" class="action-btn" type="button">Deep Dive &amp; Comps ↗</button>
</div>
<ol class="step-list">${entry.farm_steps.map(stepCardHtml).join('')}</ol>
</div>
`;
const deepBtn = document.getElementById('open-deep-btn');
if (deepBtn) {
deepBtn.addEventListener('click', () => {
state.deepMode = true;
renderAll();
});
}
}
function renderDeepView(entry) {
if (!entry) return;
const sim = engine.computeProtocolValuation({
tvl_usd: entry.tvl_usd,
change_7d: entry.change_7d,
days_live: entry.days_live,
chains_count: entry.chains.length,
cat_multiple: entry.cat_multiple,
comps_count: entry.comps_count,
watchlist: entry.watchlist,
});
const comps = (radar.category_comps && radar.category_comps[entry.category]) || [];
const maxStepUsd = Math.max(sim.base_usd, sim.after_mom_usd, sim.after_tenure_usd, sim.after_chain_usd, sim.implied_value_usd, 1);
const compWord = entry.comps_count === 1 ? 'comp' : 'comps';
const chainWord = entry.chains.length === 1 ? 'chain' : 'chains';
// True waterfall steps: [label, startUsd, endUsd, mult, isFinal]
const wfRows = [
['1. Base (TVL × Cat)', 0, sim.base_usd, entry.cat_multiple.toFixed(3) + 'x', 'base'],
['2. 7d Momentum', sim.base_usd, sim.after_mom_usd, entry.momentum_mult.toFixed(3) + 'x', 'delta'],
['3. Tenure (' + entry.days_live + 'd)', sim.after_mom_usd, sim.after_tenure_usd, entry.tenure_mult.toFixed(3) + 'x', 'delta'],
['4. Multi-Chain', sim.after_tenure_usd, sim.after_chain_usd, entry.chain_mult.toFixed(3) + 'x', 'delta'],
['5. Scale & Tier', sim.after_chain_usd, sim.implied_value_usd, entry.scale_tier_mult.toFixed(3) + 'x', 'delta'],
['6. Implied Mcap', 0, sim.implied_value_usd, 'Final', 'final'],
];
const bx = 135, bw = 265;
const wfSvg = wfRows
.map(([lbl, v0, v1, multTxt, kind], i) => {
const y = i * 26 + 4;
const delta = v1 - v0;
const lo = Math.min(v0, v1), hi = Math.max(v0, v1);
const x1 = bx + Math.round((lo / maxStepUsd) * bw);
const w = Math.max(kind === 'delta' && Math.abs(delta) < 1000 ? 3 : 6, Math.round(((hi - lo) / maxStepUsd) * bw));
const xDraw = delta < 0 && kind === 'delta' ? bx + Math.round((hi / maxStepUsd) * bw) - w : x1;
let col = '#38bdf8';
if (kind === 'final') col = '#f59e0b';
else if (kind === 'delta') col = delta > 1000 ? '#10b981' : delta < -1000 ? '#f43f5e' : '#64748b';
const valStr = kind === 'delta'
? `${fmtDelta(delta)} (${multTxt}) → ${fmtUsd(v1)}`
: `${fmtUsd(v1)} (${multTxt})`;
return `<text x="0" y="${y + 13}" fill="#94a3b8" font-size="10.5">${esc(lbl)}</text>` +
`<rect x="${bx}" y="${y + 3}" width="${bw}" height="12" rx="3" fill="#0b1017" stroke="#1e293b"/>` +
`<rect x="${xDraw}" y="${y + 3}" width="${w}" height="12" rx="3" fill="${col}"/>` +
`<text x="${bx + bw + 8}" y="${y + 13}" fill="${kind === 'final' ? '#fbbf24' : '#e2e8f0'}" font-size="10.5" font-weight="600">${esc(valStr)}</text>`;
})
.join('');
const compsHtml = comps.length
? comps
.map((c) => {
const rCls = c.ratio > 5 ? 'warn' : 'pos';
const capTag = c.ratio > 1.45 ? ' <span class="psub">(cap 1.45x)</span>' : '';
return `<tr><td class="pname">${esc(c.name)}</td><td class="num">${fmtUsd(c.tvl_usd)}</td>` +
`<td class="num">${fmtUsd(c.mcap_usd)}</td><td class="num ${rCls}">${c.ratio.toFixed(2)}x${capTag}</td></tr>`;
})
.join('')
: `<tr><td colspan="4" class="psub">No direct category comps; using global Bayesian prior (${radar.global_multiple.toFixed(2)}x).</td></tr>`;
const maxDays = Math.max(2200, entry.days_live + 300);
const shrinkNote = entry.comps_count < 3
? `Low sample (n=${entry.comps_count}) · outlier-capped [0.04x–1.45x] & shrunk toward ${radar.global_multiple.toFixed(2)}x prior`
: `n=${entry.comps_count} comps · Bayesian shrunk k=6 toward ${radar.global_multiple.toFixed(2)}x`;
els.deepView.innerHTML = `
<div class="deep-card">
<div class="deep-bar">
<div>
<span class="badge ${entry.watchlist ? 'b-watch' : 'b-early'}">
${entry.watchlist ? 'WATCHLIST ($50M+)' : 'EXTENDED RADAR'} · RANK #${entry.rank}
</span>
<h2 style="font-size:19px;color:#f8fafc;margin-top:3px">${esc(entry.name)} — Valuation Dossier</h2>
<div class="psub">${esc(entry.slug)} · ${esc(entry.category)} · ${entry.chains.length} ${chainWord} (${esc(entry.chains.slice(0, 4).join(', '))}) · ${esc(entry.tier_reason)}</div>
</div>
<button id="back-board-btn" class="action-btn" type="button">← Back to Radar Board</button>
</div>
<div class="metric-grid">
<div class="m-box"><div class="k">Protocol TVL</div><div class="v">${fmtUsd(entry.tvl_usd)}</div></div>
<div class="m-box"><div class="k">7d TVL Growth</div><div class="v ${entry.change_7d >= 0 ? 'pos' : 'neg'}">${fmtPct(entry.change_7d)}</div></div>
<div class="m-box"><div class="k">Implied Launch Mcap</div><div class="v" id="sim-implied-val" style="color:var(--amber)">${fmtUsd(sim.implied_value_usd)}</div></div>
</div>
<div>
<div class="steps-title"><span>Valuation Waterfall (Signed Factor Deltas)</span><span class="psub">Green = lift · Rose = drag</span></div>
<svg viewBox="0 0 600 162" width="100%" height="162" xmlns="http://www.w3.org/2000/svg">${wfSvg}</svg>
</div>
<div>
<div class="steps-title">
<span>Live Valuation Sensitivity Engine</span>
<button id="sim-reset-btn" class="reset-btn" type="button" style="padding:2px 8px;font-size:10px">Reset Sim</button>
</div>
<div class="slider-grid">
<div class="slider-box">
<label><span>TVL Scale</span><strong id="sim-tvl-lbl">${fmtUsd(entry.tvl_usd)}</strong></label>
<input id="sim-tvl" type="range" min="50" max="200" value="100" />
<div class="slider-ticks"><span>0.5x</span><span>1.0x</span><span>2.0x</span></div>
</div>
<div class="slider-box">
<label><span>7d Growth</span><strong id="sim-chg-lbl">${fmtPct(entry.change_7d ?? 0)}</strong></label>
<input id="sim-chg" type="range" min="-40" max="60" value="${Math.round(clampVal(entry.change_7d ?? 0, -40, 60))}" />
<div class="slider-ticks"><span>-40%</span><span>0%</span><span>+60%</span></div>
</div>
<div class="slider-box">
<label><span>Tenure Days</span><strong id="sim-days-lbl">${entry.days_live}d</strong></label>
<input id="sim-days" type="range" min="30" max="${maxDays}" value="${entry.days_live}" />
<div class="slider-ticks"><span>30d</span><span>${Math.round((30 + maxDays) / 2)}d</span><span>${maxDays}d</span></div>
</div>
</div>
<div class="sim-bar">
<span>Baseline: <strong>${fmtUsd(entry.implied_value_usd)}</strong></span>
<span id="sim-delta-lbl">Simulated Delta: <strong>$0 (0.0%)</strong></span>
</div>
</div>
<div>
<div class="steps-title"><span>Live Peer Comps (${esc(entry.category)} → ${entry.cat_multiple.toFixed(3)}x)</span><span class="psub">${esc(shrinkNote)}</span></div>
<table class="comps-table">
<thead><tr><th>Live Token Protocol</th><th class="num">TVL</th><th class="num">Market Cap</th><th class="num">MCap / TVL</th></tr></thead>
<tbody>${compsHtml}</tbody>
</table>
</div>
</div>
<div class="deep-card">
<div class="detail-head">
<div>
<span class="badge b-watch">FARM CONVICTION ${entry.farm_score}/100</span>
<h2>Executable Farm Plan</h2>
<div class="psub">Budget: ${esc(entry.est_cost_usd)} · Horizon: ${esc(entry.est_duration)}</div>
</div>
<div class="detail-val">
<div class="lbl">Confidence Band (±1σ Comp/Tenure)</div>
<div class="big">${fmtUsd(sim.low_usd)} – ${fmtUsd(sim.high_usd)}</div>
</div>
</div>
<ol class="step-list">${entry.farm_steps.map(stepCardHtml).join('')}</ol>
<div class="readiness-grid">
<div class="r-pill"><span class="rl">Tenure (&ge; 1 yr)</span><span class="rv ${entry.days_live >= 365 ? '' : 'warn'}">${entry.days_live >= 365 ? 'PASS · ' + entry.days_live + 'd' : 'EARLY · ' + entry.days_live + 'd'}</span></div>
<div class="r-pill"><span class="rl">TVL (&ge; $50M)</span><span class="rv ${entry.tvl_usd >= 5e7 ? '' : 'warn'}">${entry.tvl_usd >= 5e7 ? 'PASS · ' + fmtUsd(entry.tvl_usd) : 'BELOW · ' + fmtUsd(entry.tvl_usd)}</span></div>
<div class="r-pill"><span class="rl">Chains (&ge; 2)</span><span class="rv ${entry.chains.length >= 2 ? '' : 'warn'}">${entry.chains.length >= 2 ? 'PASS · ' + entry.chains.length : 'SINGLE · 1'}</span></div>
<div class="r-pill"><span class="rl">7d Flow (&gt; 0%)</span><span class="rv ${(entry.change_7d || 0) >= 0 ? '' : 'fail'}">${(entry.change_7d || 0) >= 0 ? 'PASS · ' : 'OUTFLOW · '}${fmtPct(entry.change_7d)}</span></div>
</div>
<div class="formula-box">
<div class="formula-row"><span>1. Category Base (${entry.comps_count} ${compWord}, k=6 shrunk)</span><strong>${entry.cat_multiple.toFixed(3)}x TVL</strong></div>
<div class="formula-row"><span>2. 7-Day Momentum Factor</span><strong>${entry.momentum_mult.toFixed(3)}x</strong></div>
<div class="formula-row"><span>3. Tokenless Maturity (${entry.days_live}d live)</span><strong>${entry.tenure_mult.toFixed(3)}x</strong></div>
<div class="formula-row"><span>4. Multi-Chain Footprint (${entry.chains.length} ${chainWord})</span><strong>${entry.chain_mult.toFixed(3)}x</strong></div>
<div class="formula-row"><span>5. Scale &amp; Tier Adj. (${entry.watchlist ? 'Watchlist 1.08x' : 'Extended 0.96x'})</span><strong>${entry.scale_tier_mult.toFixed(3)}x</strong></div>
</div>
</div>
`;
document.getElementById('back-board-btn').addEventListener('click', () => {
state.deepMode = false;
renderAll();
});
const sTvl = document.getElementById('sim-tvl');
const sChg = document.getElementById('sim-chg');
const sDays = document.getElementById('sim-days');
function updateSim() {
const scaledTvl = entry.tvl_usd * (Number(sTvl.value) / 100);
const chg = Number(sChg.value);
const days = Number(sDays.value);
document.getElementById('sim-tvl-lbl').textContent = fmtUsd(scaledTvl);
document.getElementById('sim-chg-lbl').textContent = fmtPct(chg);
document.getElementById('sim-days-lbl').textContent = `${days}d`;
const out = engine.computeProtocolValuation({
tvl_usd: scaledTvl,
change_7d: chg,
days_live: days,
chains_count: entry.chains.length,
cat_multiple: entry.cat_multiple,
comps_count: entry.comps_count,
watchlist: entry.watchlist,
});
document.getElementById('sim-implied-val').textContent = fmtUsd(out.implied_value_usd);
const diff = out.implied_value_usd - entry.implied_value_usd;
const diffPct = ((diff / Math.max(1, entry.implied_value_usd)) * 100).toFixed(1);
const cls = diff > 0 ? 'pos' : diff < 0 ? 'neg' : '';
document.getElementById('sim-delta-lbl').innerHTML =
`Simulated Delta: <strong class="${cls}">${fmtDelta(diff)} (${diff >= 0 ? '+' : ''}${diffPct}%)</strong>`;
}
sTvl.addEventListener('input', updateSim);
sChg.addEventListener('input', updateSim);
sDays.addEventListener('input', updateSim);
document.getElementById('sim-reset-btn').addEventListener('click', () => {
sTvl.value = '100';
sChg.value = String(Math.round(clampVal(entry.change_7d ?? 0, -40, 60)));
sDays.value = String(entry.days_live);
updateSim();
});
}
function clampVal(v, lo, hi) {
return Math.min(hi, Math.max(lo, v));
}
function renderModelView() {
const cats = Object.entries(radar.category_multiples).sort((a, b) => b[1].shrunk - a[1].shrunk);
els.modelView.innerHTML = `
<div class="model-card">
<h3>Empirical Valuation Formula (Zero Hardcoded Names)</h3>
<div class="eq-box">Implied Mcap = TVL × Category_Multiple × Momentum_7d × Tenure × Chain_Footprint × Scale_Tier</div>
<div class="formula-box">
<div class="formula-row"><span>1. Category Multiple</span><strong>Median(mcap/TVL) shrunk toward ${radar.global_multiple.toFixed(2)}x (k=6)</strong></div>
<div class="formula-row"><span>2. 7-Day Momentum</span><strong>clamp(1 + 0.65 × chg_7d, 0.72x, 1.48x)</strong></div>
<div class="formula-row"><span>3. Tokenless Tenure</span><strong>1 + min(0.42, 0.21 × √(days_live / 365))</strong></div>
<div class="formula-row"><span>4. Multi-Chain Footprint</span><strong>1 + min(0.28, 0.05 × (chains - 1))</strong></div>
<div class="formula-row"><span>5. Scale &amp; Tier Adj.</span><strong>(250M / TVL)^0.16 above $250M · 1.08x Watchlist</strong></div>
</div>
</div>
<div class="model-card">
<h3>Calibrated Category Multiples (From ${radar.live_comps_count} Live Token Comps)</h3>
<div class="table-wrap" style="max-height:440px">
<table class="comps-table">
<thead><tr><th>Category</th><th class="num">Comps</th><th class="num">Raw Median</th><th class="num">Shrunk Multiple</th></tr></thead>
<tbody>
${cats.map(([c, m]) => `<tr><td class="pname">${esc(c)}</td><td class="num">${m.count}</td><td class="num">${m.median.toFixed(3)}x</td><td class="num pos">${m.shrunk.toFixed(3)}x</td></tr>`).join('')}
</tbody>
</table>
</div>
</div>
`;
}
function sortIcon(col) {
if (state.sort !== col) return ' ↕';
return state.sortDir === 'asc' ? ' ▲' : ' ▼';
}
function renderTable() {
if (state.tab === 'pre') {
const rows = filteredPreEntries();
renderFilterBanner(rows);
renderCategoryStrip(rows);
els.resultCount.textContent = `${rows.length} pre-token protocols shown (of ${radar.entries.length})`;
els.tableFoot.innerHTML = `<span>Showing ${rows.length} ranked pre-token rows (Mcap Basis)</span><span>Scroll table · Click row for Farm Plan &amp; Deep Dive</span>`;
const valArrow = state.sort === 'rank' ? (state.sortDir === 'asc' ? ' ▼' : ' ▲') : ' ↕';
els.thead.innerHTML = `
<tr>
<th class="num">#</th>
<th>Protocol</th>
<th>Category</th>
<th>Tier</th>
<th class="num sortable ${state.sort === 'tvl' ? 'sorted' : ''}" data-sort="tvl">TVL${sortIcon('tvl')}</th>
<th class="num sortable ${state.sort === 'growth' ? 'sorted' : ''}" data-sort="growth">7d${sortIcon('growth')}</th>
<th class="num sortable ${state.sort === 'tenure' ? 'sorted' : ''}" data-sort="tenure">Days${sortIcon('tenure')}</th>
<th class="num sortable ${state.sort === 'rank' ? 'sorted' : ''}" data-sort="rank">Implied Mcap${valArrow}</th>
<th class="num sortable ${state.sort === 'farm' ? 'sorted' : ''}" data-sort="farm">Farm${sortIcon('farm')}</th>
</tr>`;
if (!rows.some((r) => r.slug === state.selectedSlug) && rows.length > 0) {
state.selectedSlug = rows[0].slug;
}
els.tbody.innerHTML = rows
.map((r) => {
const sel = r.slug === state.selectedSlug ? 'selected' : '';
const chgCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
const badge = r.watchlist
? '<span class="badge b-watch">WATCH</span>'
: '<span class="badge b-early">EXT</span>';
const chains = r.chains.length > 3 ? `${r.chains.slice(0, 2).join(' · ')} +${r.chains.length - 2}` : r.chains.join(' · ');
return `
<tr class="${sel}" data-slug="${esc(r.slug)}">
<td class="num">${r.rank}</td>
<td><div class="pname">${esc(r.name)}</div><div class="psub">${esc(chains)}</div></td>
<td class="cat-cell" title="${esc(r.category)}">${esc(r.category)}</td>
<td>${badge}</td>
<td class="num">${fmtUsd(r.tvl_usd)}</td>
<td class="num ${chgCls}">${fmtPct(r.change_7d)}</td>
<td class="num">${r.days_live}d</td>
<td class="num"><strong>${fmtUsd(r.implied_value_usd)}</strong></td>
<td class="num"><span class="farm-cell">${r.farm_score}<span class="farm-bar"><i style="width:${r.farm_score}%"></i></span></span></td>
</tr>`;
})
.join('');
const active = radar.entries.find((e) => e.slug === state.selectedSlug) || rows[0];
renderDetailPanel(active);
} else if (state.tab === 'sep') {
renderFilterBanner([]);
els.chartStrip.classList.add('hidden');
const rows = filteredSeparatedEntries();
els.resultCount.textContent = `${rows.length} live-token & excluded derivatives separated from pre-token board`;
els.tableFoot.innerHTML = `<span>Showing top ${Math.min(200, rows.length)} of ${rows.length} separated protocols</span><span>Excluded from pre-token ranking</span>`;
els.thead.innerHTML = `
<tr>
<th>Protocol</th><th>Category</th><th>Classification</th>
<th class="num">TVL</th><th class="num">Market Cap</th><th>Exclusion / Token Reason</th>
</tr>`;
els.tbody.innerHTML = rows
.slice(0, 200)
.map((s) => {
const badge = s.status === 'live-token'
? '<span class="badge b-live">LIVE TOKEN</span>'
: '<span class="badge b-excl">DERIVATIVE</span>';
return `<tr><td><div class="pname">${esc(s.name)}</div><div class="psub">${esc(s.chains.slice(0, 3).join(' · '))}</div></td>` +
`<td class="cat-cell">${esc(s.category)}</td><td>${badge}</td><td class="num">${fmtUsd(s.tvl_usd)}</td>` +
`<td class="num">${fmtUsd(s.mcap_usd)}</td><td class="psub">${esc(s.reason)}</td></tr>`;
})
.join('');
}
}
function renderAll() {
els.tabPre.classList.toggle('active', state.tab === 'pre');
els.tabSep.classList.toggle('active', state.tab === 'sep');
els.tabModel.classList.toggle('active', state.tab === 'model');
els.tierPills.querySelectorAll('.pill').forEach((b) => b.classList.toggle('active', b.dataset.tier === state.tier));
els.growingBtn.classList.toggle('active', state.growingOnly);
const showDeep = state.tab === 'pre' && state.deepMode;
const showModel = state.tab === 'model';
renderKpis(showDeep);
els.controlsBar.classList.toggle('hidden', showModel || showDeep);
els.mainWorkspace.classList.toggle('hidden', showModel || showDeep);
els.deepView.classList.toggle('hidden', !showDeep);
els.modelView.classList.toggle('hidden', !showModel);
if (showModel) {
els.filterBanner.classList.add('hidden');
els.chartStrip.classList.add('hidden');
renderModelView();
} else if (showDeep) {
els.filterBanner.classList.add('hidden');
els.chartStrip.classList.add('hidden');
const active = radar.entries.find((e) => e.slug === state.selectedSlug) || radar.entries[0];
renderDeepView(active);
} else {
renderTable();
}
}
els.tabPre.addEventListener('click', () => { state.tab = 'pre'; state.deepMode = false; renderAll(); });
els.tabSep.addEventListener('click', () => { state.tab = 'sep'; state.deepMode = false; renderAll(); });
els.tabModel.addEventListener('click', () => { state.tab = 'model'; state.deepMode = false; renderAll(); });
els.search.addEventListener('input', (e) => { state.search = e.target.value; renderAll(); });
els.cat.addEventListener('change', (e) => { state.category = e.target.value; renderAll(); });
els.chain.addEventListener('change', (e) => { state.chain = e.target.value; renderAll(); });
els.sort.addEventListener('change', (e) => {
state.sort = e.target.value;
state.sortDir = state.sort === 'rank' ? 'asc' : 'desc';
renderAll();
});
els.tierPills.addEventListener('click', (e) => {
const btn = e.target.closest('.pill');
if (btn) { state.tier = btn.dataset.tier; renderAll(); }
});
els.growingBtn.addEventListener('click', () => {
state.growingOnly = !state.growingOnly;
renderAll();
});
els.reset.addEventListener('click', () => {
state.tab = 'pre'; state.deepMode = false; state.search = ''; state.category = '';
state.chain = ''; state.tier = 'all'; state.growingOnly = false; state.sort = 'rank'; state.sortDir = 'asc';
els.search.value = ''; els.cat.value = ''; els.chain.value = ''; els.sort.value = 'rank';
renderAll();
});
els.thead.addEventListener('click', (e) => {
const th = e.target.closest('th[data-sort]');
if (!th) return;
const col = th.dataset.sort;
if (state.sort === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
else { state.sort = col; state.sortDir = col === 'rank' ? 'asc' : 'desc'; }
els.sort.value = state.sort;
renderAll();
});
els.tbody.addEventListener('click', (e) => {
const tr = e.target.closest('tr[data-slug]');
if (!tr) return;
state.selectedSlug = tr.dataset.slug;
renderAll();
});
const params = new URLSearchParams(window.location.search);
if (params.get('tab') === 'sep') state.tab = 'sep';
if (params.get('tab') === 'model') state.tab = 'model';
if (params.get('tier') === 'growing') state.growingOnly = true;
else if (params.get('tier')) state.tier = params.get('tier');
if (params.get('growing') === '1') state.growingOnly = true;
if (params.get('cat')) state.category = params.get('cat');
if (params.get('chain')) state.chain = params.get('chain');
if (params.get('sort')) {
state.sort = params.get('sort');
state.sortDir = state.sort === 'rank' ? 'asc' : 'desc';
}
if (params.get('q')) { state.search = params.get('q'); els.search.value = state.search; }
if (params.get('detail')) state.selectedSlug = params.get('detail');
if (params.get('view') === 'deep') state.deepMode = true;
populateSelectors();
if (state.category) els.cat.value = state.category;
if (state.chain) els.chain.value = state.chain;
if (state.sort) els.sort.value = state.sort;
renderAll();
})();
