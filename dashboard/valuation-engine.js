/* Empirical Pre-Token Valuation & Sensitivity Engine (Zero Hardcoded Names) */
(function (global) {
  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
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
    const scaleTierMult = scaleDamp * tierAdj;

    const baseVal = tvl * catMultiple;
    const afterMom = baseVal * momentumMult;
    const afterTenure = afterMom * tenureMult;
    const afterChain = afterTenure * chainMult;
    const impliedUsd = Math.max(1, Math.round(afterChain * Number(scaleTierMult.toFixed(4))));

    // Confidence band narrows with more live category comps and longer tenure
    const uncertainty = clamp(0.42 - Math.min(0.16, compsCount * 0.015) - Math.min(0.08, daysLive / 2500), 0.18, 0.42);
    const lowUsd = Math.max(1, Math.round(impliedUsd * (1 - uncertainty)));
    const highUsd = Math.max(impliedUsd, Math.round(impliedUsd * (1 + uncertainty)));

    return {
      implied_value_usd: impliedUsd,
      low_usd: lowUsd,
      high_usd: highUsd,
      base_usd: Math.round(baseVal),
      after_mom_usd: Math.round(afterMom),
      after_tenure_usd: Math.round(afterTenure),
      after_chain_usd: Math.round(afterChain),
      cat_multiple: Number(catMultiple.toFixed(4)),
      momentum_mult: Number(momentumMult.toFixed(4)),
      tenure_mult: Number(tenureMult.toFixed(4)),
      chain_mult: Number(chainMult.toFixed(4)),
      scale_tier_mult: Number(scaleTierMult.toFixed(4)),
    };
  }

  function parseStepMeta(stepText) {
    const costMatch = stepText.match(/cost:\s*([^;)]+)/i);
    const timeMatch = stepText.match(/(?:duration|cadence|time):\s*([^;)]+)/i);
    const cleanText = stepText
      .replace(/\s*\(cost:[^)]+\)/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/\s+\./g, '.')
      .trim();
    return {
      cleanText,
      cost: costMatch ? costMatch[1].trim() : 'Gas only',
      time: timeMatch ? timeMatch[1].trim() : '30-45 days',
    };
  }

  global.EmberValuation = {
    computeProtocolValuation,
    parseStepMeta,
  };
})(window);
