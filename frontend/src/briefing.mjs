export const MARKET_VOLUME_FLOOR = 25_000;

function number(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeBtcTicker(ticker) {
  const data = number(ticker?.lastPrice);
  const timestamp = new Date(ticker?.closeTime);
  if (!(data > 0) || !Number.isFinite(timestamp.getTime()) || timestamp.getTime() <= 0) return null;
  const volume = number(ticker?.quoteVolume);
  return {
    data, asOf: timestamp.toISOString(), source: 'Binance spot',
    change24hPct: number(ticker.priceChangePercent),
    quoteVolume24h: volume != null && volume >= 0 ? volume : null,
  };
}

export function rankMarketActivity(rows) {
  const volume = [...rows].filter(row => Number.isFinite(row.volume24h) && row.volume24h > 0)
    .sort((a, b) => b.volume24h - a.volume24h);
  const movers = volume.filter(row => row.volume24h >= MARKET_VOLUME_FLOOR &&
    Number.isFinite(row.change24h) && Math.abs(row.change24h) >= .01)
    .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h) || b.volume24h - a.volume24h);
  return { volume: volume.slice(0, 3), movers: movers.slice(0, 3) };
}

export function eligibleTrend(context, now) {
  const t = context?.trend;
  const at = now / 1000;
  if (context?.version !== 1 || t?.symbol !== 'BTCUSDT' || !['Binance.US', 'Binance'].includes(t.provider) ||
      t.barClose !== Math.floor(at / 14400) * 14400 || !Number.isFinite(t.observedAt) ||
      t.observedAt < t.barClose || t.observedAt > at || at - t.observedAt > 3600 ||
      ![t.close, t.ema20, t.ema50].every(x => Number.isFinite(x) && x > 0)) return null;
  const valid = Number.isFinite(t.fundingAt) && Number.isFinite(t.fundingRate) &&
    Math.abs(t.fundingRate) < 1 && t.fundingAt <= at && at - t.fundingAt <= 3600;
  return { ...t, fundingRate: valid ? t.fundingRate : null };
}

function cachedDvol(context, now) {
  const rows = context?.dvolHourly;
  if (context?.version !== 1 || !Array.isArray(rows) || !rows.length || rows.length > 49 ||
      !rows.every((r, i) => Array.isArray(r) && r.length === 2 && Number.isSafeInteger(r[0]) &&
        r[0] % 3600000 === 0 && now - r[0] <= 49 * 3600000 && r[0] <= now &&
        (!i || r[0] > rows[i-1][0]) && Number.isFinite(r[1]) && r[1] > 0) ||
      now - rows.at(-1)[0] > 3 * 3600000) return null;
  const data = rows.map(([timestamp, close]) => ({
    timestamp, hour: new Date(timestamp).getUTCHours(), close,
  }));
  return { data, asOf: new Date(data.at(-1).timestamp).toISOString(), source: 'Deribit via AlphaFeed' };
}

// A refresh owns its promise. A later refresh never inherits a prior failure.
export function marketFeeds(requested, fetchBriefing, fetchDvol, clock = Date.now) {
  let pending;
  const briefing = () => (pending ??= fetchBriefing());
  async function dvol() {
    if (requested.includes('briefing')) {
      const result = await briefing().catch(() => null);
      const shared = cachedDvol(result?.data?.marketContext, clock());
      if (shared) return shared;
    }
    return fetchDvol();
  }
  return { briefing, dvol };
}
