/**
 * EmberPulse Pre-Token Valuation & Farm-Plan Engine (Browser Pipeline)
 * Computes 100% of category multiples, live-token separation, implied token values,
 * confidence bands, and category-tailored farm steps directly from window.__SNAPSHOT__.
 * Zero hardcoded protocol names or pre-baked scores.
 */
(function (global) {
  const EXCLUDED_CATEGORIES = new Set([
    'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
  ]);
  const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
  const LOW_FEE_CHAINS = new Set([
    'Solana', 'Base', 'Arbitrum', 'Optimism', 'Sui', 'Aptos', 'Hyperliquid',
    'Berachain', 'BSC', 'Polygon', 'Sonic', 'Monad', 'TON',
  ]);

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function medianOf(values) {
    if (!values.length) return 0;
    const s = values.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function daysBetween(asOfIso, listedIso) {
    if (!listedIso) return 180;
    const t1 = Date.parse(asOfIso + 'T00:00:00Z');
    const t2 = Date.parse(listedIso + 'T00:00:00Z');
    if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 180;
    return Math.max(1, Math.round((t1 - t2) / 86400000));
  }

  function exclusionReason(p, watchlistSet) {
    if (p.gecko_id !== null || p.symbol !== null) {
      return p.mcap_usd ? 'Live token (' + (p.symbol || p.gecko_id) + ')' : 'Token recorded (' + (p.symbol || p.gecko_id) + ')';
    }
    if (watchlistSet.has(p.slug)) return null;
    const cat = p.category || '';
    if (EXCLUDED_CATEGORIES.has(cat)) return 'Excluded category (' + cat + ')';
    if (/\s+(?:v\d+(?:\.\d+)?|\d+\.\d+)$/i.test(p.name)) return 'Versioned derivative of existing protocol';
    if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'Wrapped or staked asset derivative';
    if (EXCHANGE_PREFIXES.some((ex) => p.name.startsWith(ex))) return 'Centralized exchange wrapper (' + p.name.split(' ')[0] + ')';
    return null;
  }

  function deriveCategoryMultiples(protocols) {
    const allRatios = [];
    const byCat = new Map();
    const compsByCat = new Map();

    for (const p of protocols) {
      if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
        const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.04, 1.45);
        allRatios.push(ratio);
        const cat = p.category || 'Uncategorized';
        const arr = byCat.get(cat) || [];
        arr.push(ratio);
        byCat.set(cat, arr);

        const cArr = compsByCat.get(cat) || [];
        cArr.push({
          slug: p.slug, name: p.name, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd,
          ratio: Number((p.mcap_usd / p.tvl_usd).toFixed(3)),
        });
        compsByCat.set(cat, cArr);
      }
    }

    const globalMedian = allRatios.length ? medianOf(allRatios) : 0.25;
    const multiples = {};
    const categoryComps = {};
    for (const [cat, arr] of byCat.entries()) {
      const med = medianOf(arr);
      const shrunk = (arr.length * med + 6 * globalMedian) / (arr.length + 6);
      multiples[cat] = { median: Number(med.toFixed(4)), shrunk: Number(shrunk.toFixed(4)), count: arr.length };
      categoryComps[cat] = (compsByCat.get(cat) || []).sort((a, b) => b.tvl_usd - a.tvl_usd).slice(0, 4);
    }
    return { globalMedian: Number(globalMedian.toFixed(4)), multiples, categoryComps };
  }

  function computeProtocolValuation(params) {
    const tvl = Math.max(0, Number(params.tvl_usd) || 0);
    const chg7dPct = params.change_7d === null || params.change_7d === undefined ? 0 : Number(params.change_7d);
    const daysLive = Math.max(1, Number(params.days_live) || 1);
    const chainCount = Math.max(1, Number(params.chains_count) || 1);
    const catMultiple = Math.max(0.04, Number(params.cat_multiple) || 0.25);
    const compsCount = Math.max(0, Number(params.comps_count) || 0);
    const isWatchlist = Boolean(params.watchlist);

    const chgDecimal = clamp(chg7dPct / 100, -0.5, 1.0);
    const momentumMult = clamp(1 + chgDecimal * 0.65, 0.72, 1.48);
    const tenureMult = 1 + Math.min(0.42, Math.sqrt(daysLive / 365) * 0.21);
    const chainMult = 1 + Math.min(0.28, Math.max(0, chainCount - 1) * 0.05);
    const tierAdj = isWatchlist ? 1.08 : 0.96;
    const scaleDamp = tvl > 250000000 ? Math.pow(250000000 / tvl, 0.16) : 1;
    const scaleTierMult = Number((scaleDamp * tierAdj).toFixed(4));

    const baseVal = tvl * catMultiple;
    const afterMom = baseVal * Number(momentumMult.toFixed(4));
    const afterTenure = afterMom * Number(tenureMult.toFixed(4));
    const afterChain = afterTenure * Number(chainMult.toFixed(4));
    const impliedUsd = Math.max(1, Math.round(afterChain * scaleTierMult));

    const uncertainty = clamp(0.42 - Math.min(0.16, compsCount * 0.015) - Math.min(0.08, daysLive / 2500), 0.18, 0.42);
    return {
      implied_value_usd: impliedUsd,
      low_usd: Math.max(1, Math.round(impliedUsd * (1 - uncertainty))),
      high_usd: Math.max(impliedUsd, Math.round(impliedUsd * (1 + uncertainty))),
      base_usd: Math.round(baseVal),
      after_mom_usd: Math.round(afterMom),
      after_tenure_usd: Math.round(afterTenure),
      after_chain_usd: Math.round(afterChain),
      cat_multiple: Number(catMultiple.toFixed(4)),
      momentum_mult: Number(momentumMult.toFixed(4)),
      tenure_mult: Number(tenureMult.toFixed(4)),
      chain_mult: Number(chainMult.toFixed(4)),
      scale_tier_mult: scaleTierMult,
    };
  }

  function buildFarmPlan(p, daysLive, isWatchlist) {
    const cat = p.category || 'DeFi';
    const chain = p.chains.find((c) => LOW_FEE_CHAINS.has(c)) || p.chains[0] || 'Ethereum';
    const isLowFee = LOW_FEE_CHAINS.has(chain);
    const gasUnit = isLowFee ? '$0.05-$0.60' : '$4-$14';
    const gasText = gasUnit + '/tx';
    const tvlM = p.tvl_usd / 1e6;
    const ticket = tvlM >= 150 ? '$1,000-$3,000' : tvlM >= 50 ? '$500-$1,500' : '$200-$750';
    const shortTicket = tvlM >= 150 ? '$1k-$3k' : tvlM >= 50 ? '$500-$1.5k' : '$200-$750';
    const duration = daysLive >= 365 ? '30-45 days' : '45-60 days';
    const estCost = (isLowFee ? '$5-$25 gas · ' : '$25-$70 gas · ') + shortTicket + ' capital';
    const momPct = p.change_7d || 0;

    let s1 = 'Deploy ' + ticket + ' into ' + p.name + '\'s primary ' + cat + ' pools on ' + chain + ' (cost: ' + ticket + ' capital + ' + gasText + ' gas; duration: ' + duration + ').';
    let s2 = 'Execute 2-3 weekly rebalance or claim transactions on ' + chain + ' (cost: ' + gasText + '/tx; cadence: 10 min/week for ' + duration + ') to record multi-epoch wallet history.';

    if (cat === 'Prediction Market') {
      s1 = 'Fund a ' + ticket + ' USDC account on ' + p.name + ' (' + chain + ') and place limit orders across 5+ liquid markets (cost: ' + gasText + ' gas + 1-2% spread; duration: ' + duration + ').';
      s2 = 'Provide resting orderbook bids/asks near mid-price to build $5,000+ resolved volume (cost: ~$5-$15 net spread; cadence: 20 min/week over ' + duration + ').';
    } else if (cat === 'Dexs' || cat === 'Derivatives') {
      s1 = 'Provide ' + ticket + ' in concentrated liquidity or vault margin on ' + p.name + ' via ' + chain + ' (cost: ' + gasText + ' tx gas; duration: ' + duration + ' continuous hold).';
      s2 = 'Route $2,500-$10,000 cumulative swap or perpetual volume in 4-6 weekly trades (cost: ~$3-$12 fees + ' + gasText + ' gas; duration: ' + duration + ').';
    } else if (cat === 'Lending' || cat === 'CDP') {
      s1 = 'Supply ' + ticket + ' as blue-chip collateral on ' + p.name + ' (' + chain + ') and borrow 30%-45% LTV conservatively (cost: ' + gasText + ' gas + ~2% APR net spread; duration: ' + duration + ').';
      s2 = 'Maintain >1.8x health factor and trigger weekly repay/top-up interactions on ' + chain + ' (cost: ' + gasText + '/tx; cadence: 10 min/week over ' + duration + ').';
    } else if (cat === 'Yield' || cat === 'Yield Aggregator' || cat === 'Basis Trading' || cat === 'Risk Curators' || cat === 'Onchain Capital Allocator') {
      s1 = 'Allocate ' + ticket + ' into ' + p.name + '\'s highest-TVL curated vault on ' + chain + ' (cost: ' + gasText + ' deposit gas; duration: ' + duration + ' unbroken stake).';
      s2 = 'Claim or roll epoch yield receipts every 14 days on ' + chain + ' (cost: ' + gasUnit + '/roll; cadence: biweekly for ' + duration + ') to capture time-weighted points.';
    } else if (cat === 'RWA') {
      s1 = 'Mint or hold ' + ticket + ' of ' + p.name + '\'s yield-bearing RWA wrapper on ' + chain + ' (cost: ' + gasText + ' gas + 0.1% mint fee; duration: ' + duration + ').';
      s2 = 'Complete optional verification and pledge RWA receipts into a partner money market on ' + chain + ' (cost: ' + gasText + '; time: 15 min/month for ' + duration + ').';
    } else if (cat === 'Chain' || cat === 'Bridge' || cat === 'Cross Chain') {
      s1 = 'Bridge ' + ticket + ' onto ' + p.name + ' via its canonical route on ' + chain + ' (cost: ~$2-$12 bridge + gas; duration: ' + duration + ' active wallet tenure).';
      s2 = 'Complete 4+ weekly native dApp transactions across swaps, mints, and staking on ' + p.name + ' (cost: ' + gasText + '/tx; cadence: 15 min/week for ' + duration + ').';
    }

    const s3 = momPct >= 5
      ? 'Front-run +' + momPct.toFixed(1) + '% 7-day inflow momentum by deploying within 72 hours (cost: $1-$3 priority gas; time: 15 min setup) before points dilution rises.'
      : 'Monitor 7-day TVL velocity (' + (momPct >= 0 ? '+' : '') + momPct.toFixed(1) + '%) weekly (cost: $0; time: 5 min/week) and scale allocation once net inflows turn >+5%.';
    const s4 = 'Keep a ' + gasText + ' gas buffer on ' + chain + ' and unwind principal only after ' + duration + ' or snapshot announcement (cost: ' + gasText + ' exit gas; time: 10 min exit).';

    const farmScore = Math.round(clamp(48 + (isWatchlist ? 14 : 6) + (isLowFee ? 12 : 4) + clamp(momPct * 0.8, -10, 14) + clamp(daysLive / 60, 2, 12), 35, 98));
    return { steps: [s1, s2, s3, s4], estCost, estDuration: duration, farmScore };
  }

  function buildRadarFromSnapshot(snapshot) {
    const watchlistSet = new Set(snapshot.watchlist || []);
    const { globalMedian, multiples, categoryComps } = deriveCategoryMultiples(snapshot.protocols);
    const entries = [];
    const separated = [];
    let liveCount = 0;
    let excludedCount = 0;

    for (const p of snapshot.protocols) {
      const cat = p.category || 'Uncategorized';
      const reason = exclusionReason(p, watchlistSet);
      if (reason) {
        const isLive = p.gecko_id !== null || p.symbol !== null;
        if (isLive) liveCount++;
        else excludedCount++;
        separated.push({
          slug: p.slug, name: p.name, category: cat, chains: p.chains,
          tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, symbol: p.symbol,
          status: isLive ? 'live-token' : 'excluded-derivative', reason,
        });
        continue;
      }

      const daysLive = daysBetween(snapshot.as_of, p.listed_at);
      const isWatchlist = watchlistSet.has(p.slug);
      const compInfo = multiples[cat];
      const val = computeProtocolValuation({
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        days_live: daysLive,
        chains_count: p.chains.length,
        cat_multiple: compInfo ? compInfo.shrunk : globalMedian,
        comps_count: compInfo ? compInfo.count : 0,
        watchlist: isWatchlist,
      });
      const plan = buildFarmPlan(p, daysLive, isWatchlist);
      entries.push(Object.assign({}, val, {
        slug: p.slug, name: p.name, rank: 0, farm_steps: plan.steps,
        category: cat, chains: p.chains, tvl_usd: p.tvl_usd,
        change_7d: p.change_7d, listed_at: p.listed_at, days_live: daysLive,
        watchlist: isWatchlist, tier: isWatchlist ? 'watchlist' : 'early',
        comps_count: compInfo ? compInfo.count : 0,
        farm_score: plan.farmScore, est_cost_usd: plan.estCost, est_duration: plan.estDuration,
      }));
    }

    entries.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
    entries.forEach((e, i) => { e.rank = i + 1; });
    separated.sort((a, b) => b.tvl_usd - a.tvl_usd);

    return {
      as_of: snapshot.as_of,
      floor_usd: snapshot.floor_usd,
      total_protocols: snapshot.protocols.length,
      watchlist_count: entries.filter((e) => e.watchlist).length,
      early_count: entries.filter((e) => !e.watchlist).length,
      live_count: liveCount,
      excluded_count: excludedCount,
      global_multiple: globalMedian,
      category_multiples: multiples,
      category_comps: categoryComps,
      entries,
      separated,
    };
  }

  function parseStepMeta(stepText) {
    const costMatch = stepText.match(/cost:\s*([^;)]+)/i);
    const timeMatch = stepText.match(/(?:duration|cadence|time):\s*([^;)]+)/i);
    const cleanText = stepText.replace(/\s*\(cost:[^)]+\)/gi, '').replace(/\s+/g, ' ').replace(/\s+\./g, '.').trim();
    return {
      cleanText,
      cost: costMatch ? costMatch[1].trim() : 'Gas only',
      time: timeMatch ? timeMatch[1].trim() : '30-45 days',
    };
  }

  global.EmberValuation = {
    buildRadarFromSnapshot,
    computeProtocolValuation,
    parseStepMeta,
  };
})(window);
