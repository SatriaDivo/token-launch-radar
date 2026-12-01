// Empirical pre-token valuation model and quantitative farm-plan engine

export interface RawProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: RawProtocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarEntry extends BoardRow {
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  days_live: number;
  watchlist: boolean;
  tier: 'watchlist' | 'early';
  tier_reason: string;
  cat_multiple: number;
  momentum_mult: number;
  tenure_mult: number;
  chain_mult: number;
  scale_tier_mult: number;
  farm_score: number;
  est_cost_usd: string;
  est_duration: string;
  comps_count: number;
}

export interface LiveOrExcludedEntry {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  symbol: string | null;
  gecko_id: string | null;
  status: 'live-token' | 'excluded-derivative';
  reason: string;
}

export interface CategoryComp {
  slug: string;
  name: string;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

export interface RadarOutput {
  board: BoardRow[];
  radar: {
    as_of: string;
    floor_usd: number;
    global_multiple: number;
    total_protocols: number;
    watchlist_count: number;
    early_count: number;
    live_count: number;
    excluded_count: number;
    category_multiples: Record<string, { median: number; shrunk: number; count: number }>;
    category_comps: Record<string, CategoryComp[]>;
    entries: RadarEntry[];
    separated: LiveOrExcludedEntry[];
  };
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX_RE = /\s+(?:v\d+(?:\.\d+)?|\d+\.\d+)$/i;
const WRAPPED_WORD_RE = /\b(?:wrapped|staked|staking)\b/i;

export function parseSnapshot(rawJson: string): Snapshot {
  const parsed = JSON.parse(rawJson) as Snapshot;
  if (!parsed || !Array.isArray(parsed.protocols) || !Array.isArray(parsed.watchlist)) {
    throw new Error('Invalid snapshot structure');
  }
  return parsed;
}

function medianOf(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function daysBetween(asOfIso: string, listedIso: string | null): number {
  if (!listedIso) return 180;
  const t1 = Date.parse(`${asOfIso}T00:00:00Z`);
  const t2 = Date.parse(`${listedIso}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 180;
  return Math.max(1, Math.round((t1 - t2) / 86_400_000));
}

export function deriveCategoryMultiples(protocols: RawProtocol[]) {
  const allRatios: number[] = [];
  const byCategory = new Map<string, number[]>();
  const compsByCategory = new Map<string, CategoryComp[]>();

  for (const p of protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = clamp(p.mcap_usd / p.tvl_usd, 0.04, 1.45);
      allRatios.push(ratio);
      const cat = p.category ?? 'Uncategorized';
      const arr = byCategory.get(cat) ?? [];
      arr.push(ratio);
      byCategory.set(cat, arr);

      const compArr = compsByCategory.get(cat) ?? [];
      compArr.push({
        slug: p.slug,
        name: p.name,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        ratio: Number((p.mcap_usd / p.tvl_usd).toFixed(3)),
      });
      compsByCategory.set(cat, compArr);
    }
  }

  const globalMedian = allRatios.length > 0 ? medianOf(allRatios) : 0.25;
  const multiples: Record<string, { median: number; shrunk: number; count: number }> = {};
  const categoryComps: Record<string, CategoryComp[]> = {};

  for (const [cat, arr] of byCategory.entries()) {
    const med = medianOf(arr);
    // Bayesian shrinkage toward global traded median when sample count is small
    const shrunk = (arr.length * med + 6 * globalMedian) / (arr.length + 6);
    multiples[cat] = {
      median: Number(med.toFixed(4)),
      shrunk: Number(shrunk.toFixed(4)),
      count: arr.length,
    };
    categoryComps[cat] = (compsByCategory.get(cat) ?? [])
      .sort((a, b) => b.tvl_usd - a.tvl_usd)
      .slice(0, 4);
  }

  return {
    globalMedian: Number(globalMedian.toFixed(4)),
    multiples,
    categoryComps,
  };
}

function estimateGasTag(chains: string[]): { chain: string; gasText: string; gasUnit: string; isLowFee: boolean } {
  const lowFeeChains = ['Solana', 'Base', 'Arbitrum', 'Optimism', 'Sui', 'Aptos', 'Hyperliquid', 'Berachain', 'BSC', 'Polygon', 'Sonic', 'Monad', 'TON'];
  const preferred = chains.find((c) => lowFeeChains.includes(c)) ?? chains[0] ?? 'Ethereum';
  const isLowFee = lowFeeChains.includes(preferred);
  const gasUnit = isLowFee ? '$0.05-$0.60' : '$4-$14';
  const gasText = `${gasUnit}/tx`;
  return { chain: preferred, gasText, gasUnit, isLowFee };
}

export function buildFarmPlan(p: RawProtocol, daysLive: number, isWatchlist: boolean): {
  steps: string[];
  estCost: string;
  estDuration: string;
  farmScore: number;
} {
  const cat = p.category ?? 'DeFi';
  const { chain, gasText, gasUnit, isLowFee } = estimateGasTag(p.chains);
  const tvlM = p.tvl_usd / 1_000_000;
  const ticket = !isLowFee ? (tvlM >= 150 ? '$2,000-$5,000' : '$1,250-$3,000') : (tvlM >= 150 ? '$1,000-$3,000' : tvlM >= 50 ? '$500-$1,500' : '$200-$750');
  const shortTicket = !isLowFee ? (tvlM >= 150 ? '$2k-$5k' : '$1.25k-$3k') : (tvlM >= 150 ? '$1k-$3k' : tvlM >= 50 ? '$500-$1.5k' : '$200-$750');
  const duration = daysLive >= 365 ? '30-45 days' : '45-60 days';
  const gasBuffer = isLowFee ? '$2-$5' : '$15-$30';
  const ticketUnit = cat === 'Prediction Market' ? 'USDC' : 'LP';
  const estCost = (isLowFee ? '$1-$5 gas · ' : '$20-$55 gas · ') + shortTicket + ' ' + ticketUnit;
  const momPct = p.change_7d ?? 0;

  let coreAction = `Deploy ${ticket} into ${p.name}'s primary ${cat} pools on ${chain} (cost: ${ticket} capital + ${gasText} gas; duration: ${duration}).`;
  let secondaryAction = `Execute 2-3 weekly rebalance or claim transactions on ${chain} (cost: ${gasText}/tx; cadence: 10 min/week for ${duration}) to record multi-epoch wallet history.`;

  if (cat === 'Prediction Market') {
    coreAction = `Fund a ${ticket} USDC account on ${p.name} (${chain}) and place limit orders across 5+ liquid markets (cost: ${gasText} gas + 1-2% spread; duration: ${duration}).`;
    secondaryAction = `Provide resting orderbook bids/asks near mid-price to build $5,000+ resolved volume (cost: ~$5-$15 net spread; cadence: 20 min/week over ${duration}).`;
  } else if (cat === 'Dexs' || cat === 'Derivatives') {
    coreAction = `Provide ${ticket} in concentrated liquidity or vault margin on ${p.name} via ${chain} (cost: ${gasText} tx gas; duration: ${duration} continuous hold).`;
    secondaryAction = `Route $2,500-$10,000 cumulative swap or perpetual volume in 4-6 weekly trades (cost: ~$3-$12 fees + ${gasText} gas; duration: ${duration}).`;
  } else if (cat === 'Lending' || cat === 'CDP') {
    coreAction = `Supply ${ticket} as blue-chip collateral on ${p.name} (${chain}) and borrow 30%-45% LTV conservatively (cost: ${gasText} gas + ~2% APR net spread; duration: ${duration}).`;
    secondaryAction = `Maintain >1.8x health factor and trigger weekly repay/top-up interactions on ${chain} (cost: ${gasText}/tx; cadence: 10 min/week over ${duration}).`;
  } else if (cat === 'Yield' || cat === 'Yield Aggregator' || cat === 'Basis Trading' || cat === 'Risk Curators' || cat === 'Onchain Capital Allocator') {
    coreAction = `Allocate ${ticket} into ${p.name}'s highest-TVL curated vault on ${chain} (cost: ${gasText} deposit gas; duration: ${duration} unbroken stake).`;
    secondaryAction = `Claim or roll epoch yield receipts every 14 days on ${chain} (cost: ${gasUnit}/roll; cadence: biweekly for ${duration}) to capture time-weighted points.`;
  } else if (cat === 'RWA') {
    coreAction = `Mint or hold ${ticket} of ${p.name}'s yield-bearing RWA wrapper on ${chain} (cost: ${gasText} gas + 0.1% mint fee; duration: ${duration}).`;
    secondaryAction = `Complete any optional KYC/allowlist verification and pledge RWA receipts into a partner money market on ${chain} (cost: ${gasText}; time: 15 min/month for ${duration}).`;
  } else if (cat === 'Chain' || cat === 'Bridge' || cat === 'Cross Chain') {
    coreAction = `Bridge ${ticket} onto ${p.name} via its canonical route on ${chain} (cost: ~$2-$12 bridge + gas; duration: ${duration} active wallet tenure).`;
    secondaryAction = `Complete 4+ weekly native dApp transactions across swaps, mints, and staking on ${p.name} (cost: ${gasText}/tx; cadence: 15 min/week for ${duration}).`;
  }

  const momentumStep =
    cat === 'Prediction Market'
      ? `Track weekly resolved volume and open-interest depth across ${p.name} markets (cost: $0; time: 5 min/week) and concentrate bids in top-10 liquid markets.`
      : momPct >= 100
        ? `Audit +${momPct.toFixed(1)}% 7-day TVL spike for single-whale or mercenary inflows before committing full capital (cost: $0; time: 15 min wallet check).`
        : momPct >= 5
          ? `Capture +${momPct.toFixed(1)}% 7-day inflow momentum by deploying early before points dilution rises (cost: ${gasText} setup; time: 15 min setup).`
          : `Monitor 7-day TVL velocity (${momPct >= 0 ? '+' : ''}${momPct.toFixed(1)}%) weekly (cost: $0; time: 5 min/week) and scale allocation once net inflows turn >+5%.`;

  const finishStep = `Keep a ${gasBuffer} gas buffer on ${chain} and unwind principal only after ${duration} or snapshot announcement (cost: ${gasText} exit gas; time: 10 min exit).`;

  const farmScore = Math.round(
    clamp(
      48 +
        (isWatchlist ? 14 : 6) +
        (isLowFee ? 12 : 4) +
        clamp(momPct * 0.8, -10, 14) +
        clamp(daysLive / 60, 2, 12),
      35,
      98,
    ),
  );

  return {
    steps: [coreAction, secondaryAction, momentumStep, finishStep],
    estCost,
    estDuration: duration,
    farmScore,
  };
}

function classifyExclusion(p: RawProtocol, watchlistSet: Set<string>): string | null {
  if (p.gecko_id !== null || p.symbol !== null) {
    return `Live token recorded (${p.symbol ?? p.gecko_id})`;
  }
  if (watchlistSet.has(p.slug)) return null;
  const cat = p.category ?? '';
  if (EXCLUDED_CATEGORIES.has(cat)) return `Excluded category (${cat})`;
  if (VERSION_SUFFIX_RE.test(p.name)) return 'Versioned derivative (V2/2.0 suffix)';
  if (WRAPPED_WORD_RE.test(p.name)) return 'Wrapped or staked derivative';
  if (EXCHANGE_PREFIXES.some((ex) => p.name.startsWith(ex))) return 'Exchange-prefixed product';
  return null;
}

export function buildRadar(snapshot: Snapshot): RadarOutput {
  const watchlistSet = new Set(snapshot.watchlist);
  const { globalMedian, multiples, categoryComps } = deriveCategoryMultiples(snapshot.protocols);

  const preTokenEntries: RadarEntry[] = [];
  const separated: LiveOrExcludedEntry[] = [];

  for (const p of snapshot.protocols) {
    const exclReason = classifyExclusion(p, watchlistSet);
    if (exclReason !== null) {
      separated.push({
        slug: p.slug,
        name: p.name,
        category: p.category ?? 'Uncategorized',
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd,
        symbol: p.symbol,
        gecko_id: p.gecko_id,
        status: p.gecko_id !== null || p.symbol !== null ? 'live-token' : 'excluded-derivative',
        reason: exclReason,
      });
      continue;
    }

    const cat = p.category ?? 'Uncategorized';
    const catInfo = multiples[cat];
    const catMultiple = catInfo ? catInfo.shrunk : globalMedian;
    const compsCount = catInfo ? catInfo.count : 0;

    const daysLive = daysBetween(snapshot.as_of, p.listed_at);
    const chgDecimal = clamp((p.change_7d ?? 0) / 100, -0.5, 1.0);
    const momentumMult = Number(clamp(1 + chgDecimal * 0.65, 0.72, 1.48).toFixed(4));
    const tenureMult = Number((1 + Math.min(0.42, Math.sqrt(daysLive / 365) * 0.21)).toFixed(4));
    const chainMult = Number((1 + Math.min(0.28, Math.max(0, p.chains.length - 1) * 0.05)).toFixed(4));
    const isWatchlist = watchlistSet.has(p.slug);
    const tierAdj = isWatchlist ? 1.08 : 0.96;
    const scaleDamp = p.tvl_usd > 250_000_000 ? Math.pow(250_000_000 / p.tvl_usd, 0.16) : 1;
    const scaleTierMult = Number((scaleDamp * tierAdj).toFixed(4));

    const impliedValueUsd = Math.max(
      1,
      Math.round(p.tvl_usd * catMultiple * momentumMult * tenureMult * chainMult * scaleTierMult),
    );

    const plan = buildFarmPlan(p, daysLive, isWatchlist);

    preTokenEntries.push({
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: impliedValueUsd,
      farm_steps: plan.steps,
      category: cat,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      days_live: daysLive,
      watchlist: isWatchlist,
      tier: isWatchlist ? 'watchlist' : 'early',
      tier_reason: isWatchlist
        ? 'House Watchlist ($50M+ standalone pre-token)'
        : p.tvl_usd >= snapshot.floor_usd
          ? 'Above $50M floor · sub-protocol / off house watchlist'
          : 'Below $50M floor (early pre-token radar)',
      cat_multiple: catMultiple,
      momentum_mult: momentumMult,
      tenure_mult: tenureMult,
      chain_mult: chainMult,
      scale_tier_mult: scaleTierMult,
      farm_score: plan.farmScore,
      est_cost_usd: plan.estCost,
      est_duration: plan.estDuration,
      comps_count: compsCount,
    });
  }

  preTokenEntries.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) return b.implied_value_usd - a.implied_value_usd;
    if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });

  preTokenEntries.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  separated.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));

  const board: BoardRow[] = preTokenEntries.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
  }));

  const watchlistCount = preTokenEntries.filter((e) => e.watchlist).length;
  const earlyCount = preTokenEntries.length - watchlistCount;
  const liveCount = separated.filter((s) => s.status === 'live-token').length;
  const excludedCount = separated.length - liveCount;

  return {
    board,
    radar: {
      as_of: snapshot.as_of,
      floor_usd: snapshot.floor_usd,
      global_multiple: globalMedian,
      total_protocols: snapshot.protocols.length,
      watchlist_count: watchlistCount,
      early_count: earlyCount,
      live_count: liveCount,
      excluded_count: excludedCount,
      category_multiples: multiples,
      category_comps: categoryComps,
      entries: preTokenEntries,
      separated,
    },
  };
}

export function validateBoard(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `row count ${board.length} out of range 100..4000`;
  const validSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prevVal = Infinity;

  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (!validSlugs.has(r.slug)) return `unknown slug ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate slug ${r.slug}`;
    seen.add(r.slug);
    if (r.rank !== i + 1) return `rank ${r.rank} expected ${i + 1}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `invalid value on ${r.slug}`;
    if (r.implied_value_usd > prevVal) return `value rose at rank ${r.rank}`;
    prevVal = r.implied_value_usd;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `farm_steps count invalid on ${r.slug}`;
    for (const st of r.farm_steps) {
      const len = st.trim().length;
      if (len < 20 || len > 600) return `farm step length ${len} invalid on ${r.slug}`;
    }
  }
  for (const w of snapshot.watchlist) {
    if (!seen.has(w)) return `missing watchlist slug ${w}`;
  }
  return null;
}
