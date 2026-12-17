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
