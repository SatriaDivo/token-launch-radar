(function () {
  const radar = window.__TOKEN_RADAR__;
  if (!radar) return;

  const state = {
    tab: 'pre', // 'pre' | 'sep'
    search: '',
    category: '',
    chain: '',
    tier: 'all',
    sort: 'rank',
    selectedSlug: radar.entries[0] ? radar.entries[0].slug : '',
  };

  const els = {
    subtitle: document.getElementById('subtitle'),
    kpis: document.getElementById('kpis'),
    tabPre: document.getElementById('tab-pre'),
    tabSep: document.getElementById('tab-sep'),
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
    const p = v.toFixed(1);
    return (v >= 0 ? '+' : '') + p + '%';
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
      `Snapshot ${radar.as_of} · ${radar.total_protocols} tracked protocols · Floor ${fmtUsd(radar.floor_usd)}`;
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
        sub: 'Empirically fitted from 129 traded mcap/TVL comps',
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

    list.sort((a, b) => {
      if (state.sort === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (state.sort === 'growth') return (b.change_7d ?? -9) - (a.change_7d ?? -9);
      if (state.sort === 'tenure') return b.days_live - a.days_live;
      if (state.sort === 'farm') return b.farm_score - a.farm_score;
      return a.rank - b.rank;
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

  function renderDetail(entry) {
    if (!entry) {
      els.detail.innerHTML = `<div class="psub">Select any protocol row to inspect valuation breakdown and farm steps.</div>`;
      return;
    }

    const multPct = (entry.change_7d === null ? '0.0%' : fmtPct(entry.change_7d));
    const chgClass = entry.change_7d === null ? '' : entry.change_7d >= 0 ? 'pos' : 'neg';
    const chainPreview =
      entry.chains.length > 3
        ? `${entry.chains.slice(0, 3).join(', ')} +${entry.chains.length - 3} more`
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
        <div class="steps-title">Actionable Farm Plan (${entry.farm_steps.length} Concrete Steps)</div>
        <ol class="step-list">
          ${entry.farm_steps
            .map((st, idx) => `<li class="step-item"><span class="step-num">0${idx + 1}.</span>${esc(st)}</li>`)
            .join('')}
        </ol>
      </div>
    `;
  }

  function renderTable() {
    if (state.tab === 'pre') {
      const rows = filteredPreEntries();
      els.resultCount.textContent = `${rows.length} pre-token protocols shown (of ${radar.entries.length})`;
      els.thead.innerHTML = `
        <tr>
          <th>#</th>
          <th>Protocol</th>
          <th>Category</th>
          <th>Tier</th>
          <th class="num">TVL</th>
          <th class="num">7d</th>
          <th class="num">Days</th>
          <th class="num">Implied Val</th>
          <th class="num">Farm</th>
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
              <td>
                <div class="pname">${esc(r.name)}</div>
                <div class="psub">${esc(r.chains.slice(0, 3).join(' · '))}</div>
              </td>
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
      renderDetail(active);
    } else {
      const rows = filteredSeparatedEntries();
      els.resultCount.textContent = `${rows.length} live-token & excluded derivatives separated from pre-token board`;
      els.thead.innerHTML = `
        <tr>
          <th>Protocol</th>
          <th>Category</th>
          <th>Classification</th>
          <th class="num">TVL</th>
          <th class="num">Market Cap</th>
          <th>Exclusion / Token Reason</th>
        </tr>`;

      els.tbody.innerHTML = rows
        .slice(0, 200)
        .map((s) => {
          const badge =
            s.status === 'live-token'
              ? '<span class="badge b-live">LIVE TOKEN</span>'
              : '<span class="badge b-excl">DERIVATIVE</span>';
          return `
            <tr>
              <td>
                <div class="pname">${esc(s.name)}</div>
                <div class="psub">${esc(s.chains.slice(0, 3).join(' · '))}</div>
              </td>
              <td>${esc(s.category)}</td>
              <td>${badge}</td>
              <td class="num">${fmtUsd(s.tvl_usd)}</td>
              <td class="num">${fmtUsd(s.mcap_usd)}</td>
              <td class="psub">${esc(s.reason)}</td>
            </tr>`;
        })
        .join('');
    }
  }

  function syncUiAndRender() {
    els.tabPre.classList.toggle('active', state.tab === 'pre');
    els.tabSep.classList.toggle('active', state.tab === 'sep');
    els.tierPills.querySelectorAll('.pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tier === state.tier);
    });
    renderTable();
  }

  els.tabPre.addEventListener('click', () => { state.tab = 'pre'; syncUiAndRender(); });
  els.tabSep.addEventListener('click', () => { state.tab = 'sep'; syncUiAndRender(); });
  els.search.addEventListener('input', (e) => { state.search = e.target.value; syncUiAndRender(); });
  els.cat.addEventListener('change', (e) => { state.category = e.target.value; syncUiAndRender(); });
  els.chain.addEventListener('change', (e) => { state.chain = e.target.value; syncUiAndRender(); });
  els.sort.addEventListener('change', (e) => { state.sort = e.target.value; syncUiAndRender(); });
  els.tierPills.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    state.tier = btn.dataset.tier;
    syncUiAndRender();
  });
  els.reset.addEventListener('click', () => {
    state.tab = 'pre';
    state.search = '';
    state.category = '';
    state.chain = '';
    state.tier = 'all';
    state.sort = 'rank';
    els.search.value = '';
    els.cat.value = '';
    els.chain.value = '';
    els.sort.value = 'rank';
    syncUiAndRender();
  });
  els.tbody.addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.selectedSlug = tr.dataset.slug;
    syncUiAndRender();
  });

  // Apply URL query parameters for deterministic view states
  const params = new URLSearchParams(window.location.search);
  if (params.get('tab') === 'sep') state.tab = 'sep';
  if (params.get('tier')) state.tier = params.get('tier');
  if (params.get('cat')) { state.category = params.get('cat'); els.cat.value = state.category; }
  if (params.get('chain')) { state.chain = params.get('chain'); els.chain.value = state.chain; }
  if (params.get('sort')) { state.sort = params.get('sort'); els.sort.value = state.sort; }
  if (params.get('q')) { state.search = params.get('q'); els.search.value = state.search; }
  if (params.get('detail')) state.selectedSlug = params.get('detail');

  populateSelectors();
  if (state.category) els.cat.value = state.category;
  if (state.chain) els.chain.value = state.chain;
  if (state.sort) els.sort.value = state.sort;
  renderKpis();
  syncUiAndRender();
})();
