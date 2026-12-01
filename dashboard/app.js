(function () {
  const snapshot = window.__SNAPSHOT__;
  const engine = window.EmberValuation;
  if (!snapshot || !engine) return;

  // Build full pre-token board, live-token separation, category multiples, and farm plans live from snapshot
  const radar = engine.buildRadarFromSnapshot(snapshot);

  const state = {
    tab: 'pre', // 'pre' | 'sep' | 'model'
    search: '',
    category: '',
    chain: '',
    tier: 'all',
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
    sort: document.getElementById('sort-select'),
    reset: document.getElementById('reset-btn'),
    resultCount: document.getElementById('result-count'),
    thead: document.getElementById('table-head'),
    tbody: document.getElementById('table-body'),
    detail: document.getElementById('detail-panel'),
  };

  function fmtUsd(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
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

  function renderKpis() {
    const totalImplied = radar.entries.reduce((acc, e) => acc + e.implied_value_usd, 0);
    els.subtitle.textContent =
      `Snapshot ${radar.as_of} · ${radar.total_protocols}/${radar.total_protocols} DefiLlama protocols classified · Watchlist floor ${fmtUsd(radar.floor_usd)}`;
    els.tabPre.textContent = `Pre-Token Radar (${radar.entries.length})`;
    els.tabSep.textContent = `Live & Excluded (${radar.separated.length})`;

    const cards = [
      {
        label: 'Pre-Token Ranked',
        val: `${radar.entries.length}`,
        sub: `${radar.watchlist_count}/40 Watchlist · ${radar.early_count} Extended Radar`,
      },
      {
        label: 'Separated Live / Derivatives',
        val: `${radar.separated.length}`,
        sub: `${radar.live_count} Live Tokens · ${radar.excluded_count} Wrapped/CEX/Bridges`,
      },
      {
        label: 'Aggregate Implied Value',
        val: fmtUsd(totalImplied),
        sub: `Top #1: ${radar.entries[0] ? radar.entries[0].name : '—'} (${fmtUsd(radar.entries[0]?.implied_value_usd)})`,
      },
      {
        label: 'Calibrated Base Multiple',
        val: `${radar.global_multiple.toFixed(2)}x`,
        sub: 'Empirically fitted from 129 live mcap/TVL comps',
      },
    ];

    els.kpis.innerHTML = cards
      .map(
        (c) =>
          `<div class="kpi-card"><div class="kpi-label">${esc(c.label)}</div>` +
          `<div class="kpi-val">${esc(c.val)}</div><div class="kpi-sub">${esc(c.sub)}</div></div>`,
      )
      .join('');
  }

  function filteredPreEntries() {
    const q = state.search.trim().toLowerCase();
    const list = radar.entries.filter((e) => {
      if (state.tier === 'watchlist' && !e.watchlist) return false;
      if (state.tier === 'early' && e.watchlist) return false;
      if (state.tier === 'growing' && (e.change_7d === null || e.change_7d < 5)) return false;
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
    const active = [];
    if (state.tier === 'growing') active.push('Filter: GROWING (+5% 7d)');
    else if (state.tier !== 'all') active.push(`Tier: ${state.tier.toUpperCase()}`);
    if (state.category) active.push(`Category: ${state.category}`);
    if (state.chain) active.push(`Chain: ${state.chain}`);
    if (state.search.trim()) active.push(`Query: "${state.search.trim()}"`);
    if (state.sort !== 'rank') active.push(`Sorted by: ${state.sort.toUpperCase()} (${state.sortDir})`);

    if (state.tab !== 'pre' || active.length === 0) {
      els.filterBanner.classList.add('hidden');
      return;
    }
    const subsetVal = rows.reduce((s, r) => s + r.implied_value_usd, 0);
    els.filterBanner.classList.remove('hidden');
    els.filterBanner.innerHTML =
      `<span><strong>ACTIVE FILTER VIEW:</strong> ${esc(active.join(' · '))}</span>` +
      `<span><strong>${rows.length}</strong> matched · Subset Implied Value: <strong>${fmtUsd(subsetVal)}</strong></span>`;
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
    const topCats = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxVal = topCats[0] ? Math.sqrt(topCats[0][1]) : 1;

    const cards = topCats
      .map(([cat, val], idx) => {
        const pct = Math.max(8, Math.round((Math.sqrt(val) / maxVal) * 100));
        const mult = radar.category_multiples[cat] ? radar.category_multiples[cat].shrunk : radar.global_multiple;
        const fill = idx === 0 ? '#f59e0b' : '#10b981';
        return `<div class="cat-item">` +
          `<div class="cat-top"><span class="cat-name" title="${esc(cat)}">${esc(cat)}</span>` +
          `<span class="cat-val">${fmtUsd(val)} (${mult.toFixed(2)}x)</span></div>` +
          `<svg viewBox="0 0 180 6" width="100%" height="6" xmlns="http://www.w3.org/2000/svg">` +
          `<rect x="0" y="0" width="180" height="6" rx="3" fill="#121923" stroke="#233044"/>` +
          `<rect x="0" y="0" width="${Math.round(pct * 1.8)}" height="6" rx="3" fill="${fill}"/>` +
          `</svg></div>`;
      })
      .join('');

    // Build log-scale TVL vs Implied Value SVG scatter plot with collision-free labels
    const minTvlLog = Math.log10(4e6);
    const maxTvlLog = Math.log10(4e9);
    const minValLog = Math.log10(8e5);
    const maxValLog = Math.log10(2e9);
    const pt = (r) => ({
      x: 16 + ((Math.log10(Math.max(4e6, r.tvl_usd)) - minTvlLog) / (maxTvlLog - minTvlLog)) * 426,
      y: 58 - ((Math.log10(Math.max(8e5, r.implied_value_usd)) - minValLog) / (maxValLog - minValLog)) * 48,
    });
    const dots = rows
      .slice(0, 120)
      .slice()
      .sort((a, b) => (a.slug === state.selectedSlug ? 1 : b.slug === state.selectedSlug ? -1 : 0))
      .map((r) => {
        const p = pt(r);
        const isSel = r.slug === state.selectedSlug;
        const col = isSel ? '#f59e0b' : r.watchlist ? '#10b981' : '#38bdf8';
        const rad = isSel ? 4.8 : r.rank <= 8 ? 3.0 : 2.0;
        const op = isSel ? 1 : 0.78;
        const ring = isSel ? ' stroke="#fff" stroke-width="1"' : '';
        return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rad}" fill="${col}" fill-opacity="${op}"${ring}/>`;
      }).join('');
    const placed = [];
    const labels = rows.slice(0, 12).map((r) => {
      const p = pt(r);
      const lx = p.x > 340 ? p.x - 6 : p.x + 6;
      const anchor = p.x > 340 ? 'end' : 'start';
      const rawY = p.y < 18 ? p.y + 10 : p.y - 5;
      const ly = Math.min(56, Math.max(11, rawY));
      if (placed.some((q) => Math.abs(q.x - lx) < 72 && Math.abs(q.y - ly) < 13)) return '';
      placed.push({ x: lx, y: ly });
      if (placed.length > 3) return '';
      return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="#cbd5e1" font-size="8.5">${esc(r.name.split(' ')[0])}</text>`;
    }).join('');

    els.chartStrip.innerHTML =
      `<div class="chart-strip-head"><strong>Top Categories &amp; Log Valuation Map (${rows.length} protocols)</strong>` +
      `<span>Model: TVL × Bayesian Cat Multiple × 7d Momentum × Tenure × Chains × Scale</span></div>` +
      `<div class="strip-split">` +
      `<div class="cat-grid">${cards}</div>` +
      `<div class="scatter-card">` +
      `<div class="scatter-head"><span>Log TVL (X) vs Implied Value (Y)</span><span><span style="color:#10b981">● Watchlist</span> · <span style="color:#38bdf8">● Extended</span> · <span style="color:#f59e0b">● Selected</span></span></div>` +
      `<svg viewBox="0 0 460 64" width="100%" height="64" xmlns="http://www.w3.org/2000/svg">` +
      `<line x1="12" y1="58" x2="450" y2="58" stroke="#233044" stroke-width="1"/>` +
      `<line x1="12" y1="6" x2="12" y2="58" stroke="#233044" stroke-width="1"/>` +
      `<line x1="14" y1="54" x2="444" y2="10" stroke="#334155" stroke-dasharray="3 3" stroke-width="1"/>` +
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
          <span class="badge ${entry.watchlist ? 'b-watch' : 'b-early'}">
            ${entry.watchlist ? 'WATCHLIST ($50M+)' : 'EXTENDED RADAR'} · RANK #${entry.rank}
          </span>
          <h2>${esc(entry.name)}</h2>
          <div class="psub">${esc(entry.slug)} · ${esc(entry.category)} · ${esc(chainPreview)}</div>
        </div>
        <div class="detail-val">
          <div class="lbl">Implied Token Value</div>
          <div class="big">${fmtUsd(entry.implied_value_usd)}</div>
          <div class="psub">Range: ${fmtUsd(entry.low_usd)} – ${fmtUsd(entry.high_usd)}</div>
        </div>
      </div>

      <div class="metric-grid">
        <div class="m-box"><div class="k">Protocol TVL</div><div class="v">${fmtUsd(entry.tvl_usd)}</div></div>
        <div class="m-box"><div class="k">7d TVL Change</div><div class="v ${chgClass}">${multPct}</div></div>
        <div class="m-box"><div class="k">Tokenless Tenure</div><div class="v">${entry.days_live} days</div></div>
        <div class="m-box"><div class="k">Est. Cost &amp; LP</div><div class="v">${esc(entry.est_cost_usd)}</div></div>
        <div class="m-box"><div class="k">Target Horizon</div><div class="v">${esc(entry.est_duration)}</div></div>
        <div class="m-box"><div class="k">Farm Conviction</div><div class="v">${entry.farm_score}/100</div></div>
      </div>

      <div class="formula-box">
        <div class="formula-row"><span>Category Base Multiple (${entry.comps_count} ${compWord})</span><strong>${entry.cat_multiple.toFixed(3)}x TVL</strong></div>
        <div class="formula-row"><span>7-Day Momentum Factor</span><strong>${entry.momentum_mult.toFixed(3)}x</strong></div>
        <div class="formula-row"><span>Tokenless Maturity Factor</span><strong>${entry.tenure_mult.toFixed(3)}x</strong></div>
        <div class="formula-row"><span>Multi-Chain Footprint (${entry.chains.length} ${chainWord})</span><strong>${entry.chain_mult.toFixed(3)}x</strong></div>
        <div class="formula-row"><span>Scale &amp; Watchlist Tier Adj.</span><strong>${entry.scale_tier_mult.toFixed(3)}x</strong></div>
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

    const wfSteps = [
      ['Base (TVL × Cat)', sim.base_usd, '#38bdf8'],
      ['+ 7d Momentum', sim.after_mom_usd, '#10b981'],
      ['+ Tenure Bonus', sim.after_tenure_usd, '#10b981'],
      ['+ Multi-Chain', sim.after_chain_usd, '#10b981'],
      ['Scale & Tier Adj.', sim.implied_value_usd, '#f59e0b'],
    ];

    const wfSvg = wfSteps
      .map(([lbl, val, col], i) => {
        const y = i * 32 + 6;
        const w = Math.max(14, Math.round((val / maxStepUsd) * 340));
        return `<text x="0" y="${y + 14}" fill="#8ea0b5" font-size="11">${esc(lbl)}</text>` +
          `<rect x="145" y="${y + 3}" width="340" height="14" rx="4" fill="#0b1017" stroke="#233044"/>` +
          `<rect x="145" y="${y + 3}" width="${w}" height="14" rx="4" fill="${col}"/>` +
          `<text x="495" y="${y + 14}" fill="#f8fafc" font-size="11.5" font-weight="700">${fmtUsd(val)}</text>`;
      })
      .join('');

    const compsHtml = comps.length
      ? comps
          .map(
            (c) => `<tr><td class="pname">${esc(c.name)}</td><td class="num">${fmtUsd(c.tvl_usd)}</td>` +
              `<td class="num">${fmtUsd(c.mcap_usd)}</td><td class="num pos">${c.ratio.toFixed(2)}x</td></tr>`,
          )
          .join('')
      : `<tr><td colspan="4" class="psub">No direct category comps; using global Bayesian prior (${radar.global_multiple.toFixed(2)}x).</td></tr>`;

    const maxDays = Math.max(2200, entry.days_live + 300);

    els.deepView.innerHTML = `
      <div class="deep-card">
        <div class="deep-bar">
          <div>
            <span class="badge ${entry.watchlist ? 'b-watch' : 'b-early'}">
              ${entry.watchlist ? 'WATCHLIST ($50M+)' : 'EXTENDED RADAR'} · RANK #${entry.rank}
            </span>
            <h2 style="font-size:20px;color:#f8fafc;margin-top:4px">${esc(entry.name)} — Valuation Dossier</h2>
            <div class="psub">${esc(entry.slug)} · ${esc(entry.category)} · ${entry.chains.length} ${chainWord} (${esc(entry.chains.slice(0, 5).join(', '))})</div>
          </div>
          <button id="back-board-btn" class="action-btn" type="button">← Back to Radar Board</button>
        </div>

        <div class="metric-grid">
          <div class="m-box"><div class="k">Protocol TVL</div><div class="v">${fmtUsd(entry.tvl_usd)}</div></div>
          <div class="m-box"><div class="k">7d TVL Growth</div><div class="v ${entry.change_7d >= 0 ? 'pos' : 'neg'}">${fmtPct(entry.change_7d)}</div></div>
          <div class="m-box"><div class="k">Implied Token Value</div><div class="v" id="sim-implied-val" style="color:var(--amber)">${fmtUsd(sim.implied_value_usd)}</div></div>
        </div>

        <div>
          <div class="steps-title">Valuation Bridge (Snapshot-Derived Multipliers)</div>
          <svg viewBox="0 0 580 165" width="100%" height="165" xmlns="http://www.w3.org/2000/svg">${wfSvg}</svg>
        </div>

        <div>
          <div class="steps-title">Interactive Sensitivity Simulator (Live EmberValuation Engine)</div>
          <div class="slider-grid">
            <div class="slider-box">
              <label><span>TVL Scale</span><strong id="sim-tvl-lbl">${fmtUsd(entry.tvl_usd)}</strong></label>
              <input id="sim-tvl" type="range" min="50" max="200" value="100" />
            </div>
            <div class="slider-box">
              <label><span>7d Growth</span><strong id="sim-chg-lbl">${fmtPct(entry.change_7d ?? 0)}</strong></label>
              <input id="sim-chg" type="range" min="-40" max="60" value="${Math.round(entry.change_7d ?? 0)}" />
            </div>
            <div class="slider-box">
              <label><span>Tenure Days</span><strong id="sim-days-lbl">${entry.days_live}d</strong></label>
              <input id="sim-days" type="range" min="30" max="${maxDays}" value="${entry.days_live}" />
            </div>
          </div>
        </div>

        <div>
          <div class="steps-title">Live Peer Comps (${esc(entry.category)} · Shrunk to ${entry.cat_multiple.toFixed(3)}x)</div>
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
            <div class="lbl">Confidence Band</div>
            <div class="big">${fmtUsd(sim.low_usd)} – ${fmtUsd(sim.high_usd)}</div>
          </div>
        </div>

        <ol class="step-list">${entry.farm_steps.map(stepCardHtml).join('')}</ol>

        <div class="readiness-grid">
          <div class="r-pill"><span class="rl">Tenure (&ge; 1 yr)</span><span class="rv ${entry.days_live >= 365 ? '' : 'warn'}">${entry.days_live >= 365 ? 'PASS (' + entry.days_live + 'd)' : entry.days_live + 'd'}</span></div>
          <div class="r-pill"><span class="rl">TVL (&ge; $50M)</span><span class="rv ${entry.tvl_usd >= 5e7 ? '' : 'warn'}">${entry.tvl_usd >= 5e7 ? 'PASS (' + fmtUsd(entry.tvl_usd) + ')' : fmtUsd(entry.tvl_usd)}</span></div>
          <div class="r-pill"><span class="rl">Chains (&ge; 2)</span><span class="rv ${entry.chains.length >= 2 ? '' : 'warn'}">${entry.chains.length >= 2 ? 'PASS (' + entry.chains.length + ')' : '1 chain'}</span></div>
          <div class="r-pill"><span class="rl">7d Flow (&gt; 0%)</span><span class="rv ${(entry.change_7d || 0) >= 0 ? '' : 'warn'}">${fmtPct(entry.change_7d)}</span></div>
        </div>

        <div class="formula-box">
          <div class="formula-row"><span>1. Category Base Multiple (${entry.comps_count} ${compWord})</span><strong>${entry.cat_multiple.toFixed(3)}x TVL</strong></div>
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
        watchlist: entry.watchlist,
      });
      document.getElementById('sim-implied-val').textContent = fmtUsd(out.implied_value_usd);
    }
    sTvl.addEventListener('input', updateSim);
    sChg.addEventListener('input', updateSim);
    sDays.addEventListener('input', updateSim);
  }

  function renderModelView() {
    const cats = Object.entries(radar.category_multiples).sort((a, b) => b[1].shrunk - a[1].shrunk);
    els.modelView.innerHTML = `
      <div class="model-card">
        <h3>Empirical Valuation Formula (Zero Hardcoded Names)</h3>
        <div class="eq-box">Implied Value = TVL × Category_Multiple × Momentum_7d × Tenure × Chain_Footprint × Scale_Tier</div>
        <div class="formula-box">
          <div class="formula-row"><span>1. Category Multiple</span><strong>Median(mcap/TVL) shrunk toward ${radar.global_multiple.toFixed(2)}x (k=6)</strong></div>
          <div class="formula-row"><span>2. 7-Day Momentum</span><strong>clamp(1 + 0.65 × chg_7d, 0.72x, 1.48x)</strong></div>
          <div class="formula-row"><span>3. Tokenless Tenure</span><strong>1 + min(0.42, 0.21 × √(days_live / 365))</strong></div>
          <div class="formula-row"><span>4. Multi-Chain Footprint</span><strong>1 + min(0.28, 0.05 × (chains - 1))</strong></div>
          <div class="formula-row"><span>5. Scale &amp; Tier Adj.</span><strong>(250M / TVL)^0.16 above $250M · 1.08x Watchlist</strong></div>
        </div>
      </div>
      <div class="model-card">
        <h3>Calibrated Category Multiples (From 129 Live Token Comps)</h3>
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

      const valArrow = state.sort === 'rank' ? (state.sortDir === 'asc' ? ' ▼' : ' ▲') : ' ↕';
      els.thead.innerHTML = `
        <tr>
          <th>#</th>
          <th>Protocol</th>
          <th>Category</th>
          <th>Tier</th>
          <th class="num sortable ${state.sort === 'tvl' ? 'sorted' : ''}" data-sort="tvl">TVL${sortIcon('tvl')}</th>
          <th class="num sortable ${state.sort === 'growth' ? 'sorted' : ''}" data-sort="growth">7d${sortIcon('growth')}</th>
          <th class="num sortable ${state.sort === 'tenure' ? 'sorted' : ''}" data-sort="tenure">Days${sortIcon('tenure')}</th>
          <th class="num sortable ${state.sort === 'rank' ? 'sorted' : ''}" data-sort="rank">Implied Val${valArrow}</th>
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
          return `
            <tr class="${sel}" data-slug="${esc(r.slug)}">
              <td>${r.rank}</td>
              <td><div class="pname">${esc(r.name)}</div><div class="psub">${esc(r.chains.slice(0, 3).join(' · '))}</div></td>
              <td>${esc(r.category)}</td>
              <td>${badge}</td>
              <td class="num">${fmtUsd(r.tvl_usd)}</td>
              <td class="num ${chgCls}">${fmtPct(r.change_7d)}</td>
              <td class="num">${r.days_live}d</td>
              <td class="num"><strong>${fmtUsd(r.implied_value_usd)}</strong></td>
              <td class="num">${r.farm_score}</td>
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
            `<td>${esc(s.category)}</td><td>${badge}</td><td class="num">${fmtUsd(s.tvl_usd)}</td>` +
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

    const showDeep = state.tab === 'pre' && state.deepMode;
    const showModel = state.tab === 'model';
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
  els.reset.addEventListener('click', () => {
    state.tab = 'pre'; state.deepMode = false; state.search = ''; state.category = '';
    state.chain = ''; state.tier = 'all'; state.sort = 'rank'; state.sortDir = 'asc';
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
  if (params.get('tier')) state.tier = params.get('tier');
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
  renderKpis();
  renderAll();
})();
